import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, finalResults, guests, outboundEmails, people } from "@/db/schema";
import { allocate, type Party } from "@/domain/allocate";
import { buildFinalText, countDietary, totalHeadcount, type FinalLine } from "@/domain/finalText";
import * as T from "@/domain/templates";
import { EVENT_STATUS, type FinalStatus } from "@/domain/types";
import { now } from "@/lib/clock";
import { UNCLEAR_REPORTED_AS } from "@/lib/config";
import { audit } from "./audit";
import { cancelQueued, queueEmail } from "./outbox";

type Ev = typeof events.$inferSelect;

/**
 * Window-close pipeline (brief section 8). Idempotent: every step can be re-run safely, so a crashed tick resumes.
 * Order: (1) allocate seats, (2) email waitlisted guests, (3) one ESCALATION per silent VIP,
 * (4) the single "Final headcount" email, (5) caterer DRAFT (stored only), (6) status.
 */
export async function finalizeEvent(ev: Ev): Promise<{ ok: boolean; reason?: string }> {
  const db = getDb();
  // nothing guest-facing may leave after the window closes except waitlist/late notes
  await cancelQueued(ev.id, ["invite", "reminder", "clarification"]);

  const gs = await db.select().from(guests).where(eq(guests.eventRun, ev.id));
  gs.sort((a, b) => a.position - b.position);
  const capacity = ev.capacity ?? 0;

  // (1) allocate (pure code, no LLM)
  const parties: Party[] = gs.filter((g) => g.state === "ATTENDING").map((g) => ({
    guestId: g.guestId, isVip: g.isVip, replyOrder: g.replyOrder ?? Number.MAX_SAFE_INTEGER, seats: 1 + g.plusOnes,
  }));
  const { attending, waitlisted } = allocate(capacity, parties);
  const seated = attending.reduce((s, p) => s + p.seats, 0);
  if (seated > capacity) { // R18 final assertion
    await db.update(events).set({ flagged: "capacity_assertion_failed" }).where(eq(events.id, ev.id));
    await audit(ev.id, "system", "capacity_assertion_failed", { seated, capacity });
    return { ok: false, reason: "capacity assertion failed" };
  }
  const attSet = new Map(attending.map((p) => [p.guestId, p.seats]));
  const waitSet = new Set(waitlisted.map((p) => p.guestId));

  const lines: FinalLine[] = gs.map((g) => {
    let status: FinalStatus;
    let seats = 0;
    if (attSet.has(g.guestId)) { status = "ATTENDING"; seats = attSet.get(g.guestId)!; }
    else if (waitSet.has(g.guestId)) status = "WAITLISTED";
    else if (g.state === "INVITED") status = "NO_REPLY";
    else status = UNCLEAR_REPORTED_AS; // DECLINED, OPTED_OUT, UNCLEAR_FINAL, CLARIFYING at close
    return { guestId: g.guestId, status, seats };
  });
  for (const l of lines) {
    await db.update(guests).set({ finalStatus: l.status, seats: l.seats }).where(and(eq(guests.eventRun, ev.id), eq(guests.guestId, l.guestId)));
  }

  const ctx = { eventId: ev.eventId, eventName: ev.name, deadline: ev.windowClosesAt };
  // (2) waitlist notices
  for (const g of gs.filter((x) => waitSet.has(x.guestId))) {
    await queueEmail({ eventRun: ev.id, eventId: ev.eventId, guestId: g.guestId, type: "waitlist", to: g.email, rendered: T.waitlist(ctx, g.name), key: `${ev.id}:${g.guestId}:waitlist:1` });
  }
  // (3) escalation for every VIP who never replied (R7, R11)
  for (const g of gs.filter((x) => x.isVip && x.state === "INVITED")) {
    if (!ev.hostEmail) break;
    await queueEmail({ eventRun: ev.id, eventId: ev.eventId, guestId: g.guestId, type: "escalation", to: ev.hostEmail, rendered: T.hostEscalation(ev.eventId, g.guestId, g.name, g.email), key: `${ev.id}:${g.guestId}:escalation:1` });
  }
  // (4) dietary counts for seated people only, then the one final email
  const seatedIds = [...attSet.keys()];
  const ppl = seatedIds.length ? await db.select().from(people).where(and(eq(people.eventRun, ev.id), inArray(people.guestId, seatedIds))) : [];
  const dietary = countDietary(ppl);
  const block = buildFinalText(lines, dietary);
  if (ev.hostEmail) {
    await queueEmail({ eventRun: ev.id, eventId: ev.eventId, guestId: null, type: "final", to: ev.hostEmail, rendered: T.hostFinal(ev.eventId, block), key: `${ev.id}:host:final:1` });
  }
  // (5) caterer DRAFT: stored for the dashboard only. No address exists anywhere for it.
  const draft = T.catererDraft(ev.name, ev.eventId, block);
  await db.insert(finalResults).values({ eventRun: ev.id, lines, total: totalHeadcount(lines), dietary, catererDraft: draft })
    .onConflictDoUpdate({ target: finalResults.eventRun, set: { lines, total: totalHeadcount(lines), dietary, catererDraft: draft } });
  await db.update(events).set({ finalizedAt: ev.finalizedAt ?? now() }).where(eq(events.id, ev.id));
  await audit(ev.id, "system", "finalised", { total: totalHeadcount(lines), attending: attending.length, waitlisted: waitlisted.length });
  return { ok: true };
}

/** Event is ready once its final/escalation/waitlist mails are all sent. */
export async function markReadyIfSent(ev: Ev): Promise<boolean> {
  const db = getDb();
  const rows = await db.select({ type: outboundEmails.type, status: outboundEmails.status }).from(outboundEmails)
    .where(and(eq(outboundEmails.eventRun, ev.id), inArray(outboundEmails.type, ["final", "escalation", "waitlist"])));
  if (!rows.some((r) => r.type === "final")) return false;
  if (rows.every((r) => r.status === "sent" || r.status === "cancelled")) {
    await db.update(events).set({ status: EVENT_STATUS.READY }).where(and(eq(events.id, ev.id), eq(events.status, EVENT_STATUS.FINALISED)));
    return true;
  }
  return false;
}
