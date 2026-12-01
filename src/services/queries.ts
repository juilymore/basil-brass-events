import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLog, events, finalResults, guests, inboundMessages, outboundEmails, people, validationIssues } from "@/db/schema";
import { maskEmail } from "@/lib/util";
import { now } from "@/lib/clock";

type Ev = typeof events.$inferSelect;

export async function resolveEvent(idOrEventId: string): Promise<Ev | null> {
  const db = getDb();
  const byRun = await db.select().from(events).where(eq(events.id, idOrEventId)).limit(1);
  if (byRun[0]) return byRun[0];
  const byEid = await db.select().from(events).where(and(eq(events.eventId, idOrEventId), eq(events.archived, false))).orderBy(desc(events.createdAt)).limit(1);
  if (byEid[0]) return byEid[0];
  const any = await db.select().from(events).where(eq(events.eventId, idOrEventId)).orderBy(desc(events.createdAt)).limit(1);
  return any[0] ?? null;
}

function pub(ev: Ev) {
  return {
    run_id: ev.id, event_id: ev.eventId, name: ev.name, status: ev.status, capacity: ev.capacity,
    host_email: maskEmail(ev.hostEmail), reminder_gap_minutes: ev.reminderGapMin, rsvp_window_minutes: ev.windowMin,
    first_email_at: ev.firstEmailAt, window_closes_at: ev.windowClosesAt, finalized_at: ev.finalizedAt, archived: ev.archived,
    superseded_by: ev.supersededBy, flagged: ev.flagged, source: ev.source, created_at: ev.createdAt, host_note: ev.hostNote,
    filename: ev.sourceFilename,
  };
}

export async function listEvents() {
  const db = getDb();
  const evs = await db.select().from(events).where(eq(events.archived, false)).orderBy(desc(events.createdAt)).limit(200);
  if (!evs.length) return [];
  const counts = await db.select({ run: guests.eventRun, state: guests.state, vip: guests.isVip, n: sql<number>`count(*)::int` }).from(guests).groupBy(guests.eventRun, guests.state, guests.isVip);
  const unmatched = await db.select({ n: sql<number>`count(*)::int` }).from(inboundMessages).where(eq(inboundMessages.matchStatus, "unmatched"));
  const acked = await db.select({ run: guests.eventRun, n: sql<number>`count(*)::int` }).from(guests)
    .where(and(eq(guests.isVip, true), eq(guests.finalStatus, "NO_REPLY"), eq(guests.escalationAcked, false))).groupBy(guests.eventRun);
  const unacked = new Map(acked.map((a) => [a.run, a.n]));
  return evs.map((ev) => {
    const mine = counts.filter((c) => c.run === ev.id);
    const total = mine.reduce((s, c) => s + c.n, 0);
    const replied = mine.filter((c) => c.state !== "INVITED").reduce((s, c) => s + c.n, 0);
    const attention: string[] = [];
    if (ev.status === "Missing details - sent to host") attention.push("Validation failed");
    if ((unacked.get(ev.id) ?? 0) > 0) attention.push("VIP did not reply");
    if (ev.flagged) attention.push(ev.flagged);
    return { ...pub(ev), guests_total: total, guests_replied: replied, needs_attention: attention, unmatched_replies: unmatched[0]?.n ?? 0 };
  });
}

export async function getEventDetail(idOrEventId: string) {
  const ev = await resolveEvent(idOrEventId);
  if (!ev) return null;
  const db = getDb();
  const [gs, ppl, issues, fin, outs] = await Promise.all([
    db.select().from(guests).where(eq(guests.eventRun, ev.id)).orderBy(asc(guests.position)),
    db.select().from(people).where(eq(people.eventRun, ev.id)),
    db.select().from(validationIssues).where(eq(validationIssues.eventRun, ev.id)).orderBy(asc(validationIssues.id)),
    db.select().from(finalResults).where(eq(finalResults.eventRun, ev.id)).limit(1),
    db.select({ type: outboundEmails.type, status: outboundEmails.status, n: sql<number>`count(*)::int` }).from(outboundEmails).where(eq(outboundEmails.eventRun, ev.id)).groupBy(outboundEmails.type, outboundEmails.status),
  ]);
  const guestRows = gs.map((g) => {
    const mine = ppl.filter((p) => p.guestId === g.guestId);
    const diet = [...new Set(mine.flatMap((p) => [...p.dietaryTags.filter((t) => t !== "other"), ...(p.dietaryNote ? [p.dietaryNote] : [])]))];
    return {
      guest_id: g.guestId, name: g.name, email: maskEmail(g.email), vip: g.isVip, state: g.state, plus_ones: g.plusOnes, reply_order: g.replyOrder,
      reminders_sent: g.remindersSent, clarifications_sent: g.clarificationsSent, last_reply_at: g.lastReplyAt, final_status: g.finalStatus, seats: g.seats,
      dietary: diet, flag: g.flag, escalation_acked: g.escalationAcked,
    };
  });
  const by = (s: string) => gs.filter((g) => g.state === s).length;
  const counts = {
    total: gs.length, invited_no_reply: by("INVITED"), attending: by("ATTENDING"), declined: by("DECLINED"), opted_out: by("OPTED_OUT"),
    clarifying: by("CLARIFYING"), unclear_final: by("UNCLEAR_FINAL"),
    // before the close: provisional (everyone who said yes); after the close: the seats actually allocated
    provisional_seats: fin.length
      ? gs.reduce((s, g) => s + (g.seats ?? 0), 0)
      : gs.filter((g) => g.state === "ATTENDING").reduce((s, g) => s + 1 + g.plusOnes, 0),
  };
  const f = fin[0];
  const sentTypes = (t: string) => outs.filter((o) => o.type === t).reduce((s, o) => s + o.n, 0);
  return {
    event: pub(ev),
    now: now().toISOString(),
    counts,
    guests: guestRows,
    issues: issues.map((i) => ({ severity: i.severity, sheet: i.sheet, row: i.row, column: i.column, code: i.code, message: i.message, how_to_fix: i.howToFix })),
    final: f ? { lines: f.lines, total: f.total, dietary: f.dietary, caterer_draft: f.catererDraft } : null,
    emails_summary: { invites: sentTypes("invite"), reminders: sentTypes("reminder"), clarifications: sentTypes("clarification"), waitlist: sentTypes("waitlist"), escalations: sentTypes("escalation"), final: sentTypes("final"), by_status: outs },
  };
}

export async function getEventEmails(idOrEventId: string) {
  const ev = await resolveEvent(idOrEventId);
  if (!ev) return null;
  const db = getDb();
  const [out, inn] = await Promise.all([
    db.select().from(outboundEmails).where(eq(outboundEmails.eventRun, ev.id)).orderBy(asc(outboundEmails.id)),
    db.select().from(inboundMessages).where(or(eq(inboundMessages.eventRun, ev.id))).orderBy(asc(inboundMessages.receivedAt)),
  ]);
  return {
    event_id: ev.eventId,
    outbound: out.map((o) => ({ id: o.id, type: o.type, guest_id: o.guestId, to: maskEmail(o.toAddr), subject: o.subject, status: o.status, attempts: o.attempts, error: o.error, sent_at: o.sentAt, created_at: o.createdAt, body_text: o.bodyText })),
    inbound: inn.map((m) => ({ id: m.id, guest_id: m.guestId, from: maskEmail(m.fromAddr), subject: m.subject, received_at: m.receivedAt, match_status: m.matchStatus, processed: m.processed, after_window: m.afterWindow, clean_text: m.cleanText, classification: m.classification, note: m.note, source: m.source })),
  };
}

export async function getUnmatched(limit = 50) {
  const rows = await getDb().select().from(inboundMessages).where(eq(inboundMessages.matchStatus, "unmatched")).orderBy(desc(inboundMessages.receivedAt)).limit(limit);
  return rows.map((m) => ({ id: m.id, from: maskEmail(m.fromAddr), subject: m.subject, received_at: m.receivedAt, note: m.note }));
}

export async function getAudit(idOrEventId: string, limit = 300) {
  const ev = await resolveEvent(idOrEventId);
  if (!ev) return null;
  const rows = await getDb().select().from(auditLog).where(eq(auditLog.eventRun, ev.id)).orderBy(desc(auditLog.id)).limit(limit);
  return rows.map((r) => ({ id: r.id, at: r.at, actor: r.actor, action: r.action, detail: r.detail }));
}

export async function guestThread(idOrEventId: string, guestId: string) {
  const ev = await resolveEvent(idOrEventId);
  if (!ev) return null;
  const db = getDb();
  const [out, inn] = await Promise.all([
    db.select().from(outboundEmails).where(and(eq(outboundEmails.eventRun, ev.id), eq(outboundEmails.guestId, guestId))).orderBy(asc(outboundEmails.id)),
    db.select().from(inboundMessages).where(and(eq(inboundMessages.eventRun, ev.id), eq(inboundMessages.guestId, guestId))).orderBy(asc(inboundMessages.receivedAt)),
  ]);
  return {
    outbound: out.map((o) => ({ type: o.type, subject: o.subject, status: o.status, at: o.sentAt ?? o.createdAt, body_text: o.bodyText })),
    inbound: inn.map((m) => ({ at: m.receivedAt, text: m.cleanText, classification: m.classification, note: m.note, after_window: m.afterWindow, match_status: m.matchStatus })),
  };
}

export async function ackEscalation(runId: string, guestId: string, acked: boolean) {
  await getDb().update(guests).set({ escalationAcked: acked }).where(and(eq(guests.eventRun, runId), eq(guests.guestId, guestId)));
}
