import { and, asc, eq, inArray, lt, or, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, guests, outboundEmails } from "@/db/schema";
import { EVENT_STATUS } from "@/domain/types";
import { now } from "@/lib/clock";
import { sleep } from "@/lib/util";
import { audit } from "./audit";
import { getMailer, mailFrom, PermanentMailError } from "./mailer";
import type { Rendered } from "@/domain/templates";

export type QueueInput = {
  eventRun: string | null;
  /** display event id, used to enforce the [event_id] subject prefix (R12 / K9) */
  eventId: string;
  guestId: string | null; // null => host
  type: "invite" | "reminder" | "clarification" | "waitlist" | "late_note" | "validation" | "escalation" | "final";
  to: string;
  replyTo?: string | null;
  rendered: Rendered;
  key: string;
};

/** Insert into the outbox (idempotent). Returns true if newly queued. */
export async function queueEmail(q: QueueInput): Promise<boolean> {
  if (!q.rendered.subject.startsWith(`[${q.eventId}]`)) {
    throw new Error(`Subject must start with [${q.eventId}] (R12)`);
  }
  const r = await getDb()
    .insert(outboundEmails)
    .values({
      idempotencyKey: q.key, eventRun: q.eventRun, guestId: q.guestId, type: q.type, toAddr: q.to,
      replyTo: q.replyTo ?? null, subject: q.rendered.subject, bodyText: q.rendered.text, bodyHtml: q.rendered.html,
    })
    .onConflictDoNothing({ target: outboundEmails.idempotencyKey })
    .returning({ id: outboundEmails.id });
  return r.length > 0;
}

const GUEST_FACING = new Set(["invite", "reminder", "clarification", "waitlist", "late_note"]);
const MAX_ATTEMPTS = 5;

type Row = typeof outboundEmails.$inferSelect;

/**
 * Mailer-boundary guard (R15, R16): a message may only go to an address in that event's roster or its host_email,
 * guest mail only after validation passed, and never to someone who has since declined/opted out.
 * Returns null if OK, else a reason.
 */
async function guard(row: Row, ctx: { ev: Map<string, typeof events.$inferSelect>; gs: Map<string, typeof guests.$inferSelect> }): Promise<string | null> {
  if (!row.eventRun) {
    return row.type === "validation" ? null : "no event for non-validation email";
  }
  const ev = ctx.ev.get(row.eventRun);
  if (!ev) return "unknown event";
  if (ev.archived) return "event archived/superseded";
  const to = row.toAddr.toLowerCase();
  if (row.guestId && GUEST_FACING.has(row.type)) {
    if (ev.status === EVENT_STATUS.RECEIVED || ev.status === EVENT_STATUS.MISSING) return "validation not passed (R16)";
    const g = ctx.gs.get(`${row.eventRun}|${row.guestId}`);
    if (!g || g.email.toLowerCase() !== to) return "recipient not in roster (R15)";
    if (["invite", "reminder"].includes(row.type) && g.state !== "INVITED") return `guest state ${g.state}`;
    if (row.type === "clarification" && g.state !== "CLARIFYING") return `guest state ${g.state}`;
    if (["reminder", "invite"].includes(row.type) && ev.windowClosesAt && now() >= ev.windowClosesAt) return "window closed";
    if (g.state === "OPTED_OUT" || (g.state === "DECLINED" && row.type !== "late_note")) return `guest state ${g.state}`;
    return null;
  }
  if (row.type === "validation" && [ev.hostEmail, ev.uploaderEmail].some((a) => a && a.toLowerCase() === to)) return null;
  if (!ev.hostEmail || ev.hostEmail.toLowerCase() !== to) return "recipient is not the host (R15)";
  return null;
}

export type SendSummary = { sent: number; failed: number; blocked: number; deferred: number; noProvider: boolean };

/** Claim and send queued emails. Throttled (~1.7/s) and time-boxed. */
export async function sendPending(opts: { max?: number; budgetMs?: number; throttleMs?: number; runIds?: string[] } = {}): Promise<SendSummary> {
  const { max = 60, budgetMs = 40_000, throttleMs = process.env.MAIL_PROVIDER === "capture" ? 0 : 600 } = opts;
  const db = getDb();
  const sum: SendSummary = { sent: 0, failed: 0, blocked: 0, deferred: 0, noProvider: false };
  const started = Date.now();

  // recover rows stuck in 'sending' (crashed worker)
  await db.update(outboundEmails).set({ status: "queued" })
    .where(and(eq(outboundEmails.status, "sending"), lt(outboundEmails.claimedAt, new Date(Date.now() - 120_000))));

  const mailer = await getMailer();
  if (!mailer) { sum.noProvider = true; return sum; }

  const retryCutoff = sql`(${outboundEmails.claimedAt} is null or ${outboundEmails.claimedAt} < now() - (${outboundEmails.attempts} * interval '20 seconds'))`;
  const where = opts.runIds?.length
    ? and(eq(outboundEmails.status, "queued"), retryCutoff, inArray(outboundEmails.eventRun, opts.runIds))
    : and(eq(outboundEmails.status, "queued"), retryCutoff);
  const rows = await db.select().from(outboundEmails).where(where).orderBy(asc(outboundEmails.id)).limit(max);
  if (!rows.length) return sum;

  const runIds = [...new Set(rows.map((r) => r.eventRun).filter((x): x is string => !!x))];
  const evRows = runIds.length ? await db.select().from(events).where(inArray(events.id, runIds)) : [];
  const gRows = runIds.length ? await db.select().from(guests).where(inArray(guests.eventRun, runIds)) : [];
  const ctx = {
    ev: new Map(evRows.map((e) => [e.id, e])),
    gs: new Map(gRows.map((g) => [`${g.eventRun}|${g.guestId}`, g])),
  };

  let first = true;
  for (const row of rows) {
    if (Date.now() - started > budgetMs) { sum.deferred++; continue; }
    const claimed = await db.update(outboundEmails)
      .set({ status: "sending", claimedAt: new Date(), attempts: sql`${outboundEmails.attempts} + 1` })
      .where(and(eq(outboundEmails.id, row.id), eq(outboundEmails.status, "queued")))
      .returning({ id: outboundEmails.id, attempts: outboundEmails.attempts });
    if (!claimed.length) continue; // another worker has it
    const attempts = claimed[0].attempts;

    const reason = await guard(row, ctx);
    if (reason) {
      const cancel = /guest state|window closed|archived/.test(reason);
      await db.update(outboundEmails).set({ status: cancel ? "cancelled" : "blocked", error: reason }).where(eq(outboundEmails.id, row.id));
      if (!cancel) await audit(row.eventRun, "mailer", "recipient_blocked", { type: row.type, reason, emailId: row.id });
      sum.blocked++;
      continue;
    }

    if (!first && throttleMs) await sleep(throttleMs);
    first = false;
    try {
      const res = await mailer.send({ from: mailFrom(), to: row.toAddr, subject: row.subject, text: row.bodyText, html: row.bodyHtml, replyTo: row.replyTo });
      await db.update(outboundEmails).set({ status: "sent", providerId: res.providerId, sentAt: new Date(), error: null }).where(eq(outboundEmails.id, row.id));
      sum.sent++;
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      const final = e instanceof PermanentMailError || attempts >= MAX_ATTEMPTS;
      await db.update(outboundEmails).set({ status: final ? "failed" : "queued", error: msg }).where(eq(outboundEmails.id, row.id));
      await audit(row.eventRun, "mailer", final ? "send_failed" : "send_retry", { type: row.type, error: msg, attempts });
      if (final) sum.failed++; else sum.deferred++;
    }
  }
  return sum;
}

export async function cancelQueued(runId: string, types?: string[]) {
  const cond = types
    ? and(eq(outboundEmails.eventRun, runId), or(eq(outboundEmails.status, "queued"), eq(outboundEmails.status, "sending")), inArray(outboundEmails.type, types))
    : and(eq(outboundEmails.eventRun, runId), or(eq(outboundEmails.status, "queued"), eq(outboundEmails.status, "sending")));
  await getDb().update(outboundEmails).set({ status: "cancelled", error: "cancelled" }).where(cond);
}

export const _unused = [isNull];
