import * as XLSX from "xlsx";
import { and, eq, inArray, like, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLog, events, finalResults, guests, inboundMessages, outboundEmails, people, validationIssues } from "@/db/schema";
import { setClock } from "@/lib/clock";
import { createEventFromUpload, type UploadResult } from "@/services/events";
import { ingestInbound } from "@/services/inbound";
import { runTick } from "@/services/tick";

export type GuestSpec = { guest_id: string; name: string; email: string; vip: string | boolean };
export type EventSpec = {
  event_id: string; event_name: string; venue_capacity: number | string; host_email: string;
  reminder_gap_minutes: number | string; rsvp_window_minutes: number | string;
};

export function defaultEvent(over: Partial<EventSpec> = {}): EventSpec {
  return { event_id: "EV-T", event_name: "Test Dinner", venue_capacity: 60, host_email: "host@host-test.invalid", reminder_gap_minutes: 15, rsvp_window_minutes: 45, ...over };
}

export function makeGuests(n: number, vipIdx: number[] = [], domain = "guests-test.invalid"): GuestSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    guest_id: `G${String(i + 1).padStart(3, "0")}`, name: `Guest Number${i + 1}`, email: `guest${i + 1}@${domain}`, vip: vipIdx.includes(i) ? "Yes" : "No",
  }));
}

/** Build an .xlsx in memory. Pass raw 2D arrays for full control (bad headers, blanks, etc.). */
export function makeWorkbook(o: { guests?: GuestSpec[] | unknown[][]; event?: EventSpec | unknown[][] | null; sheets?: { name: string; rows: unknown[][] }[]; omitGuests?: boolean; omitEvent?: boolean }): Buffer {
  const wb = XLSX.utils.book_new();
  const toAoa = (x: GuestSpec[] | EventSpec[] | unknown[][], cols: string[]): unknown[][] => {
    if (Array.isArray(x) && x.length && Array.isArray(x[0])) return x as unknown[][];
    return [cols, ...(x as Record<string, unknown>[]).map((r) => cols.map((c) => r[c]))];
  };
  if (!o.omitGuests) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(toAoa(o.guests ?? [], ["guest_id", "name", "email", "vip"])), "Guests");
  if (!o.omitEvent) {
    const ev = o.event === undefined ? defaultEvent() : o.event;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ev === null ? [["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]] : toAoa(Array.isArray(ev) ? ev : [ev], ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"])), "Event");
  }
  for (const s of o.sheets ?? []) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export class Sim {
  t: Date;
  runId: string | null = null;
  eventId: string;
  constructor(public start = new Date("2026-12-10T10:00:00Z"), eventId = "EV-T") {
    this.t = new Date(start);
    this.eventId = eventId;
    setClock(() => this.t);
  }
  at(minutes: number) { this.t = new Date(this.start.getTime() + minutes * 60_000); return this; }
  async upload(guestsSpec: GuestSpec[], ev: Partial<EventSpec> = {}, o: { note?: string; uploader?: string } = {}): Promise<UploadResult> {
    const spec = defaultEvent({ event_id: this.eventId, ...ev });
    const r = await createEventFromUpload({ buffer: makeWorkbook({ guests: guestsSpec, event: spec }), filename: "t.xlsx", note: o.note, uploaderEmail: o.uploader });
    this.runId = r.run_id;
    return r;
  }
  async tick(minutes?: number, opts: { noLock?: boolean } = {}) {
    if (minutes !== undefined) this.at(minutes);
    return runTick({ ...opts, sendBudgetMs: 120_000 });
  }
  /** a guest replies (from the roster address, via the same path as /api/inbound) */
  async reply(guest: GuestSpec, body: string, minutes?: number, from?: string) {
    if (minutes !== undefined) this.at(minutes);
    return ingestInbound({ source: "api", from: from ?? guest.email, subject: `Re: [${this.eventId}] RSVP`, body, eventIdHint: this.eventId });
  }
  async emails() {
    if (!this.runId) return [];
    return getDb().select().from(outboundEmails).where(eq(outboundEmails.eventRun, this.runId)).orderBy(outboundEmails.id);
  }
  async guestRows() { return getDb().select().from(guests).where(eq(guests.eventRun, this.runId!)).orderBy(guests.position); }
  async event() { return (await getDb().select().from(events).where(eq(events.id, this.runId!)))[0]; }
  async final() { return (await getDb().select().from(finalResults).where(eq(finalResults.eventRun, this.runId!)))[0]; }
  async cleanup() {
    setClock(null);
    if (!this.runId) return;
    await cleanupRuns([this.runId]);
  }
}

export async function cleanupRuns(runIds: string[]) {
  if (!runIds.length) return;
  const db = getDb();
  await db.delete(outboundEmails).where(inArray(outboundEmails.eventRun, runIds));
  await db.delete(inboundMessages).where(inArray(inboundMessages.eventRun, runIds));
  await db.delete(people).where(inArray(people.eventRun, runIds));
  await db.delete(finalResults).where(inArray(finalResults.eventRun, runIds));
  await db.delete(validationIssues).where(inArray(validationIssues.eventRun, runIds));
  await db.delete(auditLog).where(inArray(auditLog.eventRun, runIds));
  await db.delete(events).where(inArray(events.id, runIds));
}

/** Remove everything the eval created (by test-domain addresses and event ids). Safe on the test DB only. */
export async function cleanupAllEvalData() {
  const db = getDb();
  const rows = await db.select({ id: events.id }).from(events).where(or(like(events.eventId, "EV-T%"), like(events.eventId, "EVL%"), like(events.eventId, "EVAL%")));
  await cleanupRuns(rows.map((r) => r.id));
  await db.delete(inboundMessages).where(and(like(inboundMessages.fromAddr, "%-test.invalid")));
}
