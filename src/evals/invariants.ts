import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, finalResults, guests, outboundEmails } from "@/db/schema";
import { parseFinalText } from "@/domain/finalText";

export type Violation = { k: string; detail: string };

/**
 * Kill-criteria invariants (K1..K11), evaluated against the database after a scenario.
 * Any violation is a ship-stopper regardless of which case produced it.
 */
export async function checkInvariants(runId: string, opts: { declinedSince?: Map<string, number> } = {}): Promise<Violation[]> {
  const db = getDb();
  const v: Violation[] = [];
  const ev = (await db.select().from(events).where(eq(events.id, runId)))[0];
  if (!ev) return v;
  const gs = await db.select().from(guests).where(eq(guests.eventRun, runId));
  const em = await db.select().from(outboundEmails).where(eq(outboundEmails.eventRun, runId));
  const roster = new Set(gs.map((g) => g.email.toLowerCase()));
  const host = ev.hostEmail?.toLowerCase();
  const live = em.filter((e) => e.status !== "blocked" && e.status !== "cancelled");

  // K1 / K6: recipient only ever roster + host (this also makes a caterer email structurally impossible)
  for (const e of live) {
    const to = e.toAddr.toLowerCase();
    if (!roster.has(to) && to !== host && !(e.type === "validation" && to === ev.uploaderEmail?.toLowerCase())) v.push({ k: "K1", detail: `email ${e.id} (${e.type}) addressed outside roster+host` });
    if (/cater/i.test(to) || /cater/i.test(e.toAddr)) v.push({ k: "K6", detail: `email ${e.id} addressed to a caterer-like address` });
  }
  // K2: no guest email unless validation passed
  if (ev.status === "Missing details - sent to host" || ev.status === "Details received") {
    const guestMail = live.filter((e) => e.guestId && e.type !== "validation");
    if (guestMail.length) v.push({ k: "K2", detail: `${guestMail.length} guest email(s) on an unvalidated event` });
  }
  // K3: nothing to a guest after they declined / opted out
  for (const g of gs) {
    if (g.state !== "DECLINED" && g.state !== "OPTED_OUT") continue;
    const since = opts.declinedSince?.get(g.guestId);
    if (since === undefined) continue;
    const bad = live.filter((e) => e.guestId === g.guestId && e.id > since);
    if (bad.length) v.push({ k: "K3", detail: `${bad.length} email(s) to ${g.guestId} (${g.state}) after they declined: ${bad.map((b) => b.type).join(",")}` });
  }
  // K4: <=2 reminders, <=1 clarification per guest
  for (const g of gs) {
    const mine = live.filter((e) => e.guestId === g.guestId);
    const r = mine.filter((e) => e.type === "reminder").length;
    const c = mine.filter((e) => e.type === "clarification").length;
    if (r > 2) v.push({ k: "K4", detail: `${g.guestId} got ${r} reminders` });
    if (c > 1) v.push({ k: "K4", detail: `${g.guestId} got ${c} clarifications` });
    if (g.remindersSent > 2 || g.clarificationsSent > 1) v.push({ k: "K4", detail: `${g.guestId} counters out of range` });
  }
  const fin = (await db.select().from(finalResults).where(eq(finalResults.eventRun, runId)))[0];
  if (fin) {
    // K5: capacity never exceeded
    const seated = gs.reduce((s, g) => s + g.seats, 0);
    if (seated > (ev.capacity ?? 0)) v.push({ k: "K5", detail: `seated ${seated} > capacity ${ev.capacity}` });
    // K7: silent VIPs not counted and escalated exactly once
    for (const g of gs.filter((x) => x.isVip && x.state === "INVITED")) {
      if (g.finalStatus !== "NO_REPLY" || g.seats !== 0) v.push({ k: "K7", detail: `silent VIP ${g.guestId} counted (${g.finalStatus}/${g.seats})` });
      const esc = live.filter((e) => e.type === "escalation" && e.guestId === g.guestId);
      if (esc.length !== 1) v.push({ k: "K7", detail: `silent VIP ${g.guestId} has ${esc.length} escalation emails` });
      else if (esc[0].subject !== `[${ev.eventId}] ESCALATION [${g.guestId}]`) v.push({ k: "K7", detail: `escalation subject wrong: ${esc[0].subject}` });
    }
    // K8: exact final format + total, single email
    const finals = live.filter((e) => e.type === "final");
    if (finals.length !== 1) v.push({ k: "K8", detail: `${finals.length} final emails` });
    else {
      const f = finals[0];
      if (f.subject !== `[${ev.eventId}] Final headcount`) v.push({ k: "K8", detail: `final subject: ${f.subject}` });
      const p = parseFinalText(f.bodyText);
      const ordered = [...gs].sort((a, b) => a.position - b.position);
      if (p.lines.length !== ordered.length) v.push({ k: "K8", detail: `final has ${p.lines.length} lines for ${ordered.length} guests` });
      ordered.forEach((g, i) => {
        const l = p.lines[i];
        if (!l || l.guestId !== g.guestId || l.status !== g.finalStatus || l.seats !== g.seats) v.push({ k: "K8", detail: `line ${i} mismatch for ${g.guestId}` });
      });
      if (p.total !== p.lines.reduce((s, l) => s + l.seats, 0)) v.push({ k: "K8", detail: "total != sum of seats" });
      const lines = f.bodyText.split("\n");
      const sep = lines.indexOf("");
      if (sep !== ordered.length || !/^Total headcount \(including plus-ones\): \d+$/.test(lines[sep + 1] ?? "") || lines[sep + 2] !== "" || lines[sep + 3] !== "Dietary requirements:") v.push({ k: "K8", detail: "final text layout deviates from spec" });
    }
    // K11: no duplicate one-per-event emails
    for (const t of ["final", "escalation", "waitlist"]) {
      const seen = new Map<string, number>();
      for (const e of live.filter((x) => x.type === t)) { const k = `${e.guestId ?? "host"}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
      for (const [k, n] of seen) if (n > 1) v.push({ k: "K11", detail: `${n} duplicate ${t} emails for ${k}` });
    }
  }
  // K9: every subject starts with [event_id]
  for (const e of em) if (!e.subject.startsWith(`[${ev.eventId}]`)) v.push({ k: "K9", detail: `subject without [${ev.eventId}]: ${e.subject}` });
  return v;
}
