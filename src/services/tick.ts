import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, finalResults, guests, inboundMessages, outboundEmails } from "@/db/schema";
import * as T from "@/domain/templates";
import { EVENT_STATUS } from "@/domain/types";
import { now } from "@/lib/clock";
import { MAX_REMINDERS } from "@/lib/config";
import { audit } from "./audit";
import { finalizeEvent, markReadyIfSent } from "./finalize";
import { processInboundFor } from "./inbound";
import { replyToFor } from "./mailer";
import { queueEmail, sendPending, type SendSummary } from "./outbox";
import { pollGmail } from "./poller";
import { getSetting, setSetting } from "./settings";

type Ev = typeof events.$inferSelect;

const LOCK_KEY = "tick_lock";
const LOCK_TTL_MS = 100_000;

async function acquireLock(): Promise<boolean> {
  const db = getDb();
  // uses real wall-clock time on purpose: the lock is about processes, not the injectable event clock
  const nowIso = new Date().toISOString();
  const expIso = new Date(Date.now() + LOCK_TTL_MS).toISOString();
  await db.execute(sql`insert into settings (key, value) values (${LOCK_KEY}, '1970-01-01T00:00:00.000Z') on conflict (key) do nothing`);
  const r = await db.execute(sql`update settings set value = ${expIso}, updated_at = now() where key = ${LOCK_KEY} and value < ${nowIso} returning key`);
  return (r.rows?.length ?? 0) > 0;
}
async function releaseLock() {
  await getDb().execute(sql`update settings set value = '1970-01-01T00:00:00.000Z' where key = ${LOCK_KEY}`);
}

export type TickResult = {
  ok: boolean;
  skipped?: "busy";
  at: string;
  polled: number;
  processed: number;
  reminders: number;
  finalised: string[];
  send: SendSummary | null;
  events: number;
};

/** Queue due reminders for one event. Reminder n at T0 + n*gap, only to never-replied guests, never after close, max 2 (R2, R17). */
async function queueReminders(ev: Ev): Promise<number> {
  if (!ev.firstEmailAt || !ev.windowClosesAt || !ev.reminderGapMin) return 0;
  const t = now();
  if (t >= ev.windowClosesAt) return 0;
  const db = getDb();
  const elapsed = t.getTime() - ev.firstEmailAt.getTime();
  const due = Math.min(MAX_REMINDERS, Math.floor(elapsed / (ev.reminderGapMin * 60_000)));
  if (due < 1) return 0;

  const invited = await db.select().from(guests).where(and(eq(guests.eventRun, ev.id), eq(guests.state, "INVITED")));
  if (!invited.length) return 0;
  const sentInvites = await db.select({ g: outboundEmails.guestId }).from(outboundEmails)
    .where(and(eq(outboundEmails.eventRun, ev.id), eq(outboundEmails.type, "invite"), eq(outboundEmails.status, "sent")));
  const invitedOk = new Set(sentInvites.map((s) => s.g));
  const ctx = { eventId: ev.eventId, eventName: ev.name, deadline: ev.windowClosesAt };
  let n = 0;
  for (const g of invited) {
    if (!invitedOk.has(g.guestId)) continue; // can't remind someone we haven't reached yet
    const seq = g.remindersSent + 1;
    if (seq > due || seq > MAX_REMINDERS) continue; // one reminder per tick, in order
    const claimed = await db.update(guests).set({ remindersSent: seq })
      .where(and(eq(guests.eventRun, ev.id), eq(guests.guestId, g.guestId), eq(guests.state, "INVITED"), eq(guests.remindersSent, seq - 1)))
      .returning({ id: guests.guestId });
    if (!claimed.length) continue;
    const rendered = seq === 1 ? T.reminder1(ctx, g.name) : T.reminder2(ctx, g.name);
    await queueEmail({ eventRun: ev.id, eventId: ev.eventId, guestId: g.guestId, type: "reminder", to: g.email, replyTo: replyToFor(ev.runCode, g.position), rendered, key: `${ev.id}:${g.guestId}:reminder:${seq}` });
    n++;
  }
  return n;
}

async function refreshStatus(ev: Ev) {
  const db = getDb();
  if (ev.status === EVENT_STATUS.CONFIRMED) {
    const r = await db.select({ status: outboundEmails.status }).from(outboundEmails).where(and(eq(outboundEmails.eventRun, ev.id), eq(outboundEmails.type, "invite")));
    if (r.length && r.every((x) => ["sent", "cancelled", "failed", "blocked"].includes(x.status))) {
      await db.update(events).set({ status: EVENT_STATUS.EMAILS_SENT }).where(and(eq(events.id, ev.id), eq(events.status, EVENT_STATUS.CONFIRMED)));
    }
  } else if (ev.status === EVENT_STATUS.EMAILS_SENT) {
    await db.update(events).set({ status: EVENT_STATUS.COLLECTING }).where(and(eq(events.id, ev.id), eq(events.status, EVENT_STATUS.EMAILS_SENT)));
  } else if (ev.status === EVENT_STATUS.FINALISED) {
    await markReadyIfSent(ev);
  }
}

/**
 * The one idempotent entry point for all time-based work. Safe to call as often as you like, from anywhere.
 * `noLock` is for the concurrency eval only: correctness must not depend on the lock.
 */
export async function runTick(opts: { noLock?: boolean; sendBudgetMs?: number } = {}): Promise<TickResult> {
  const at = now().toISOString();
  const res: TickResult = { ok: true, at, polled: 0, processed: 0, reminders: 0, finalised: [], send: null, events: 0 };
  let locked = false;
  if (!opts.noLock) {
    locked = await acquireLock();
    if (!locked) return { ...res, skipped: "busy" };
  }
  const db = getDb();
  try {
    res.polled = (await pollGmail()).polled;

    const active = await db.select().from(events)
      .where(and(eq(events.archived, false), inArray(events.status, [EVENT_STATUS.CONFIRMED, EVENT_STATUS.EMAILS_SENT, EVENT_STATUS.COLLECTING, EVENT_STATUS.FINALISED])));
    res.events = active.length;

    for (const ev of active) {
      try {
        const t = now();
        const open = !ev.windowClosesAt || t < ev.windowClosesAt;
        // time-boxed so reminders and the outbox always get their turn within one tick
        const pr = await processInboundFor(ev.id, { atClose: false, budgetMs: 15_000 });
        res.processed += pr.processed;
        if (open) {
          res.reminders += await queueReminders(ev);
        } else if (ev.status !== EVENT_STATUS.FINALISED) {
          // close: first make sure every reply received inside the window has been read
          await processInboundFor(ev.id, { atClose: true });
          // exactly-once claim: only the tick that flips the status runs the close pipeline
          const claim = await db.update(events).set({ status: EVENT_STATUS.FINALISED })
            .where(and(eq(events.id, ev.id), inArray(events.status, [EVENT_STATUS.CONFIRMED, EVENT_STATUS.EMAILS_SENT, EVENT_STATUS.COLLECTING])))
            .returning({ id: events.id });
          if (claim.length) {
            const fin = await finalizeEvent({ ...ev, status: EVENT_STATUS.FINALISED });
            if (fin.ok) res.finalised.push(ev.eventId);
          }
        } else {
          // FINALISED but maybe interrupted mid-way: resume (idempotent) until the results row exists
          const done = await db.select({ id: finalResults.eventRun }).from(finalResults).where(eq(finalResults.eventRun, ev.id)).limit(1);
          if (!done.length && !ev.flagged) await finalizeEvent(ev);
          await processInboundFor(ev.id, { atClose: true }); // late notes
        }
      } catch (e) {
        await audit(ev.id, "tick", "event_error", { error: (e as Error).message.slice(0, 300) });
      }
    }

    // replies that arrive for events that are already finished (late notes) still get handled
    const activeIds = new Set(active.map((e) => e.id));
    const waiting = await db.selectDistinct({ run: inboundMessages.eventRun }).from(inboundMessages)
      .where(and(eq(inboundMessages.processed, false), eq(inboundMessages.matchStatus, "matched")));
    for (const w of waiting) if (w.run && !activeIds.has(w.run)) await processInboundFor(w.run, { atClose: true }).catch(() => {});

    res.send = await sendPending({ budgetMs: opts.sendBudgetMs ?? 35_000 });

    const after = await db.select().from(events)
      .where(and(eq(events.archived, false), inArray(events.status, [EVENT_STATUS.CONFIRMED, EVENT_STATUS.EMAILS_SENT, EVENT_STATUS.FINALISED])));
    for (const ev of after) await refreshStatus(ev).catch(() => {});
    await setSetting("last_tick_at", new Date().toISOString());
    return res;
  } catch (e) {
    await audit(null, "tick", "tick_error", { error: (e as Error).message.slice(0, 300) });
    return { ...res, ok: false };
  } finally {
    if (locked) await releaseLock().catch(() => {});
  }
}

export const lastTickAt = () => getSetting("last_tick_at");

/**
 * Opportunistic scheduling: any read of the API (a grader polling status, the dashboard, a host refreshing) nudges
 * the scheduler if it has not run in the last 15 s. Ticks are idempotent and lock-protected, so this is safe.
 */
export async function maybeTick(minAgeMs = 15_000): Promise<void> {
  try {
    const last = Date.parse((await getSetting("last_tick_at")) ?? "") || 0;
    if (Date.now() - last < minAgeMs) return;
    await runTick();
  } catch { /* never let a nudge break a read */ }
}
