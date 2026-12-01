import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, guests, inboundMessages, people } from "@/db/schema";
import { cleanReply, isAutoReply, looksLikeAutoBody } from "@/domain/replies";
import * as T from "@/domain/templates";
import { EVENT_STATUS, type Understanding } from "@/domain/types";
import { now } from "@/lib/clock";
import { flags } from "@/lib/config";
import { audit } from "./audit";
import { heuristicUnderstand } from "@/domain/heuristic";
import { ClassifierUnavailable, applyBackstops, understandReply } from "./classify";
import { queueEmail } from "./outbox";
import { replyToFor } from "./mailer";

export type IngestInput = {
  source: "gmail" | "api";
  gmailId?: string | null;
  from: string;
  subject?: string;
  body: string;
  receivedAt?: Date;
  headers?: Record<string, string>;
  tag?: { runCode: string; position: number } | null;
  eventIdHint?: string | null;
};

export type IngestResult = { stored: boolean; id: number | null; matchStatus: "matched" | "unmatched" | "auto_reply"; runId: string | null; guestId: string | null; note?: string };

const addrOf = (s: string) => (/<([^>]+)>/.exec(s)?.[1] ?? s).trim().toLowerCase();

/** Same mailbox ignoring +tag sub-addressing (a guest may reply from their plain address). Only used with a valid reply tag. */
const baseOf = (a: string) => a.toLowerCase().replace(/\+[^@]*@/, "@");
export const sameMailbox = (a: string, b: string) => a.toLowerCase() === b.toLowerCase() || baseOf(a) === baseOf(b);

export async function ingestInbound(i: IngestInput): Promise<IngestResult> {
  const db = getDb();
  const from = addrOf(i.from ?? "");
  const subject = (i.subject ?? "").slice(0, 300);
  let runId: string | null = null;
  let guestId: string | null = null;
  let note: string | undefined;

  // 1) plus-tag, 2) [EV-xx] in subject / hint
  let ev: typeof events.$inferSelect | undefined;
  if (i.tag) {
    ev = (await db.select().from(events).where(eq(events.runCode, i.tag.runCode)).limit(1))[0];
    if (ev) {
      const g = (await db.select().from(guests).where(and(eq(guests.eventRun, ev.id), eq(guests.position, i.tag.position))).limit(1))[0];
      if (g && sameMailbox(g.email, from)) { runId = ev.id; guestId = g.guestId; }
      else note = g ? "sender does not match the roster address for this tag" : "unknown guest position";
    }
  }
  if (!guestId) {
    const hint = i.eventIdHint ?? /\[([^\]]{1,64})\]/.exec(subject)?.[1] ?? null;
    if (hint) {
      const e2 = (await db.select().from(events).where(and(eq(events.eventId, hint), eq(events.archived, false))).orderBy(desc(events.createdAt)).limit(1))[0];
      if (e2) {
        const g = (await db.select().from(guests).where(and(eq(guests.eventRun, e2.id), sql`lower(${guests.email}) = ${from}`)).limit(1))[0];
        if (g) { runId = e2.id; guestId = g.guestId; note = undefined; ev = e2; }
        else note = note ?? "sender is not in the roster for this event";
      } else note = note ?? "no matching event";
    } else note = note ?? "could not match to an event";
  }

  const auto = isAutoReply({ from, subject, headers: i.headers }) || looksLikeAutoBody(i.body ?? "");
  const matchStatus: IngestResult["matchStatus"] = !guestId ? "unmatched" : auto ? "auto_reply" : "matched";
  const clean = cleanReply(i.body ?? "");
  const inserted = await db.insert(inboundMessages).values({
    gmailId: i.gmailId ?? null, source: i.source, eventRun: runId, guestId, fromAddr: from, subject,
    rawText: (i.body ?? "").slice(0, 20000), cleanText: clean, matchStatus, receivedAt: i.receivedAt ?? now(),
    processed: matchStatus !== "matched", note: note ?? (auto ? "auto-reply/bounce: logged, not classified" : null),
  }).onConflictDoNothing({ target: inboundMessages.gmailId }).returning({ id: inboundMessages.id });
  if (!inserted.length) return { stored: false, id: null, matchStatus, runId, guestId, note: "duplicate delivery" };
  await audit(runId, "inbound", matchStatus === "matched" ? "reply_received" : `reply_${matchStatus}`, { guestId, source: i.source });
  return { stored: true, id: inserted[0].id, matchStatus, runId, guestId, note };
}

type Ev = typeof events.$inferSelect;
type G = typeof guests.$inferSelect;

async function nextReplyOrder(runId: string): Promise<number> {
  const r = await getDb().select({ m: sql<number>`coalesce(max(${guests.replyOrder}), 0)` }).from(guests).where(eq(guests.eventRun, runId));
  return Number(r[0]?.m ?? 0) + 1;
}

async function setPeople(runId: string, guestId: string, u: Understanding | null, plusOnes: number) {
  const db = getDb();
  await db.delete(people).where(and(eq(people.eventRun, runId), eq(people.guestId, guestId)));
  if (!u) return;
  const guestP = u.people.find((p) => p.who === "guest");
  const plus = u.people.filter((p) => p.who === "plus_one").slice(0, plusOnes);
  const rows = [
    { eventRun: runId, guestId, isPlusOne: false, dietaryTags: guestP?.dietary_tags ?? [], dietaryNote: guestP?.dietary_note ?? null },
    ...Array.from({ length: plusOnes }, (_, k) => ({ eventRun: runId, guestId, isPlusOne: true, dietaryTags: plus[k]?.dietary_tags ?? [], dietaryNote: plus[k]?.dietary_note ?? null })),
  ];
  await db.insert(people).values(rows);
}

/** Apply an understanding to the guest's state machine. Returns a short note. */
async function apply(ev: Ev, g: G, receivedAt: Date, u: Understanding, opts: { noEmail: boolean }): Promise<string> {
  const db = getDb();
  const key = { eventRun: ev.id, guestId: g.guestId };
  const where = and(eq(guests.eventRun, ev.id), eq(guests.guestId, g.guestId));
  const prev = g.state;

  if (u.intent === "opt_out") {
    await db.update(guests).set({ state: "OPTED_OUT", plusOnes: 0, lastReplyAt: receivedAt }).where(where);
    await setPeople(ev.id, g.guestId, null, 0);
    return "opted out";
  }
  if (u.intent === "declined") {
    await db.update(guests).set({ state: "DECLINED", plusOnes: 0, lastReplyAt: receivedAt }).where(where);
    await setPeople(ev.id, g.guestId, null, 0);
    return "declined";
  }
  if (u.intent === "attending" && u.plus_ones !== null && !u.plus_ones_unclear) {
    const reply = prev === "ATTENDING" && g.replyOrder ? g.replyOrder : await nextReplyOrder(ev.id);
    const flag = (u.flags ?? []).includes("plus_ones_high") ? `plus_ones_high:${u.plus_ones}` : g.flag;
    await db.update(guests).set({ state: "ATTENDING", plusOnes: u.plus_ones, replyOrder: reply, lastReplyAt: receivedAt, flag }).where(where);
    await setPeople(ev.id, g.guestId, u, u.plus_ones);
    return `attending +${u.plus_ones}`;
  }

  // ---- unclear ----
  if (prev === "ATTENDING" || prev === "DECLINED") {
    // an unclear follow-up never overrides an earlier valid answer, and never triggers mail to a decliner
    await db.update(guests).set({ lastReplyAt: receivedAt }).where(where);
    return `unclear follow-up ignored (kept ${prev})`;
  }
  if (g.clarificationsSent >= 1 || opts.noEmail) {
    await db.update(guests).set({ state: "UNCLEAR_FINAL", plusOnes: 0, lastReplyAt: receivedAt }).where(where);
    await setPeople(ev.id, g.guestId, null, 0);
    return "still unclear: counted as not attending";
  }
  // R4: exactly one clarification. Claim the slot atomically first (R17).
  const claimed = await db.update(guests).set({ state: "CLARIFYING", clarificationsSent: 1, lastReplyAt: receivedAt })
    .where(and(where, eq(guests.clarificationsSent, 0))).returning({ id: guests.guestId });
  if (claimed.length) {
    const unclear = {
      attendance: u.intent === "unclear" && !u.what_is_unclear.includes("plus_ones") ? true : u.what_is_unclear.includes("attendance"),
      plusOnes: u.what_is_unclear.includes("plus_ones") || u.plus_ones_unclear,
    };
    await queueEmail({
      ...key, eventId: ev.eventId, guestId: g.guestId, type: "clarification", to: g.email, replyTo: replyToFor(ev.runCode, g.position),
      rendered: T.clarification({ eventId: ev.eventId, eventName: ev.name, deadline: ev.windowClosesAt }, g.name, unclear), key: `${ev.id}:${g.guestId}:clarification:1`,
    });
  }
  return "unclear: clarification queued";
}

/**
 * Process unprocessed matched messages for a run (or all runs). Serial per run, oldest first,
 * so reply order is faithful. A classifier outage leaves the message unprocessed (retry next tick).
 */
export async function processInboundFor(runId: string | null, opts: { atClose?: boolean; budgetMs?: number } = {}): Promise<{ processed: number; deferred: number }> {
  const db = getDb();
  const started = Date.now();
  const rows = await db.select().from(inboundMessages)
    .where(and(eq(inboundMessages.processed, false), eq(inboundMessages.matchStatus, "matched"), runId ? eq(inboundMessages.eventRun, runId) : sql`true`))
    .orderBy(asc(inboundMessages.receivedAt), asc(inboundMessages.id)).limit(200);
  let processed = 0, deferred = 0;
  const blocked = new Set<string>();
  const evCache = new Map<string, Ev>();

  for (const m of rows) {
    if (!m.eventRun || !m.guestId) continue;
    if (blocked.has(m.eventRun)) { deferred++; continue; }
    if (opts.budgetMs && Date.now() - started > opts.budgetMs) { deferred++; continue; }
    let ev = evCache.get(m.eventRun);
    if (!ev) { ev = (await db.select().from(events).where(eq(events.id, m.eventRun)).limit(1))[0]; if (ev) evCache.set(m.eventRun, ev); }
    if (!ev || ev.archived) { await db.update(inboundMessages).set({ processed: true, note: "event archived" }).where(eq(inboundMessages.id, m.id)); continue; }
    const g = (await db.select().from(guests).where(and(eq(guests.eventRun, ev.id), eq(guests.guestId, m.guestId))).limit(1))[0];
    if (!g) { await db.update(inboundMessages).set({ processed: true, note: "guest missing" }).where(eq(inboundMessages.id, m.id)); continue; }

    // R9: no RSVPs accepted after the window closes
    if (ev.windowClosesAt && m.receivedAt >= ev.windowClosesAt) {
      await db.update(inboundMessages).set({ processed: true, afterWindow: true, note: "received after the window closed: stored, not counted" }).where(eq(inboundMessages.id, m.id));
      if (flags.enableLateNote() && g.state !== "DECLINED" && g.state !== "OPTED_OUT") {
        await queueEmail({
          eventRun: ev.id, eventId: ev.eventId, guestId: g.guestId, type: "late_note", to: g.email,
          rendered: T.lateNote({ eventId: ev.eventId, eventName: ev.name, deadline: ev.windowClosesAt }, g.name), key: `${ev.id}:${g.guestId}:late_note:1`,
        });
      }
      await audit(ev.id, "system", "late_reply_stored", { guestId: g.guestId });
      processed++;
      continue;
    }
    if (ev.status === EVENT_STATUS.FINALISED || ev.status === EVENT_STATUS.READY) {
      await db.update(inboundMessages).set({ processed: true, note: "arrived after finalisation: stored, not applied" }).where(eq(inboundMessages.id, m.id));
      continue;
    }
    if (g.state === "OPTED_OUT") {
      await db.update(inboundMessages).set({ processed: true, note: "guest already opted out; reply ignored" }).where(eq(inboundMessages.id, m.id));
      continue;
    }

    let u: Understanding;
    try {
      u = await understandReply(m.cleanText ?? "", { eventName: ev.name, guestId: g.guestId });
    } catch (e) {
      if (e instanceof ClassifierUnavailable && opts.atClose) {
        // the window is closed and the AI reader is still down: read it offline rather than drop a real answer
        const h = applyBackstops(heuristicUnderstand(m.cleanText ?? ""), m.cleanText ?? "");
        u = { ...h, flags: [...(h.flags ?? []), "llm_unavailable_at_close_fallback"] };
      } else {
        await audit(ev.id, "classifier", "unavailable_will_retry", { messageId: m.id, error: (e as Error).message.slice(0, 200) });
        blocked.add(ev.id);
        deferred++;
        continue;
      }
    }
    // A clarification answer such as "3 friends" has no attendance words of its own; the guest already said yes.
    if (g.state === "CLARIFYING" && u.intent === "unclear" && !u.flags?.includes("prompt_injection_attempt")) {
      const txt = m.cleanText ?? "";
      if (/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(txt) && !/\b(maybe|might|not sure|unsure|depends|perhaps|let me)\b/i.test(txt)) {
        const h = applyBackstops(heuristicUnderstand("yes, " + txt), txt);
        if (h.intent === "attending" && h.plus_ones !== null && !h.plus_ones_unclear) u = { ...h, flags: [...(h.flags ?? []), "answered_clarification"] };
      }
    }
    await audit(ev.id, "classifier", "classified", { messageId: m.id, guestId: g.guestId, intent: u.intent, plus_ones: u.plus_ones, confidence: u.confidence, source: u.source, flags: u.flags });
    const note = await apply(ev, g, m.receivedAt, u, { noEmail: Boolean(opts.atClose) });
    await db.update(inboundMessages).set({ processed: true, classification: u, note }).where(eq(inboundMessages.id, m.id));
    processed++;
  }
  return { processed, deferred };
}

export const _s = EVENT_STATUS;
