import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, guests, validationIssues } from "@/db/schema";
import { validateWorkbook, isValidEmail } from "@/domain/validate";
import * as T from "@/domain/templates";
import { EVENT_STATUS, type Issue } from "@/domain/types";
import { now } from "@/lib/clock";
import { addMinutes } from "@/lib/time";
import { newRunCode, newRunId } from "@/lib/util";
import { audit } from "./audit";
import { replyToFor } from "./mailer";
import { cancelQueued, queueEmail } from "./outbox";

export type UploadInput = {
  buffer: Buffer | Uint8Array;
  filename: string;
  uploaderEmail?: string | null;
  note?: string | null;
  dryRun?: boolean;
  source?: "upload" | "email" | "api";
  /** intake by email: always report problems to the sender */
  notifyUploaderOnly?: boolean;
};

export type UploadResult = {
  ok: boolean;
  event_id: string | null;
  run_id: string | null;
  status: string;
  issues: Issue[];
  preview?: { event_name: string; guests: number; vips: number; capacity: number; window_closes_after_minutes: number; reminder_gap_minutes: number; host_email_masked: string };
  superseded_run?: string | null;
  message: string;
};

const appBase = () => (process.env.APP_BASE_URL || "https://basil-brass-events-teal.vercel.app").replace(/\/$/, "");

/** Validate -> (dry run | persist + queue invitations). Never throws. */
/** First error in plain words plus a count of the rest, so a caller reading only `message` still learns what is wrong. */
function problemSummary(issues: { severity: string; message: string }[]): string {
  const errs = issues.filter((i) => i.severity === "error");
  if (!errs.length) return "";
  const first = errs[0].message.trim().replace(/\s+/g, " ");
  const end = /[.!?]$/.test(first) ? "" : ".";
  return `${first}${end}${errs.length > 1 ? ` (+${errs.length - 1} more, see issues)` : ""}`;
}

export async function createEventFromUpload(input: UploadInput): Promise<UploadResult> {
  try {
    return await run(input);
  } catch (e) {
    await audit(null, "system", "upload_unexpected_error", { error: (e as Error).message });
    return {
      ok: false, event_id: null, run_id: null, status: EVENT_STATUS.RECEIVED,
      issues: [{ severity: "error", sheet: null, row: null, column: null, code: "INTERNAL_ERROR", message: "Something went wrong while processing the file. Nothing was sent to guests.", how_to_fix: "Try again; if it keeps happening, check the file against the template." }],
      message: "Internal error. Nothing was sent to guests.",
    };
  }
}

async function run(input: UploadInput): Promise<UploadResult> {
  const db = getDb();
  const v = validateWorkbook(input.buffer, input.filename);
  const issues = [...v.issues];
  const uploader = input.uploaderEmail && isValidEmail(input.uploaderEmail.trim()) ? input.uploaderEmail.trim() : null;
  if (input.uploaderEmail && !uploader) {
    issues.push({ severity: "warning", sheet: null, row: null, column: null, code: "UPLOADER_EMAIL_INVALID", message: `"your email" (${input.uploaderEmail}) is not a valid address and was ignored.`, how_to_fix: "Enter a valid email address if you want problems reported by email." });
  }
  const note = (input.note ?? "").trim().slice(0, 1000) || null;

  if (input.dryRun) {
    return {
      ok: v.ok, event_id: v.event?.event_id ?? (v.subjectEventId !== "NO-EVENT-ID" ? v.subjectEventId : null), run_id: null,
      status: v.ok ? EVENT_STATUS.CONFIRMED : EVENT_STATUS.MISSING, issues,
      preview: v.ok && v.event ? {
        event_name: v.event.event_name, guests: v.guests.length, vips: v.guests.filter((g) => g.vip).length,
        capacity: v.event.venue_capacity, window_closes_after_minutes: v.event.rsvp_window_minutes,
        reminder_gap_minutes: v.event.reminder_gap_minutes, host_email_masked: v.event.host_email.replace(/^(.).*(@.*)$/, "$1***$2"),
      } : undefined,
      message: v.ok ? "Looks good. Nothing has been sent yet." : `This file has problems: ${problemSummary(issues)} Nothing has been sent.`,
    };
  }

  const t0 = now();
  const runId = newRunId();
  const eventIdForRow = v.subjectEventId;

  // ---------- invalid: record, tell the host, send nothing to guests (R13) ----------
  if (!v.ok || !v.event) {
    // If an earlier unsent draft with the same id exists, the new attempt replaces it.
    if (eventIdForRow !== "NO-EVENT-ID") {
      const prev = await db.select().from(events).where(and(eq(events.eventId, eventIdForRow), eq(events.archived, false))).orderBy(desc(events.createdAt)).limit(1);
      if (prev[0] && [EVENT_STATUS.RECEIVED, EVENT_STATUS.MISSING].includes(prev[0].status as never)) {
        await db.update(events).set({ archived: true, supersededBy: runId }).where(eq(events.id, prev[0].id));
      }
    }
    await db.insert(events).values({
      id: runId, runCode: newRunCode(), eventId: eventIdForRow, name: eventIdForRow === "NO-EVENT-ID" ? input.filename.slice(0, 80) : eventIdForRow,
      hostEmail: v.hostEmail, status: EVENT_STATUS.MISSING, hostNote: note, uploaderEmail: uploader, sourceFilename: input.filename.slice(0, 200), source: input.source ?? "upload",
    });
    if (issues.length) await db.insert(validationIssues).values(issues.map((i) => ({ eventRun: runId, severity: i.severity, sheet: i.sheet, row: i.row, column: i.column, code: i.code, message: i.message, howToFix: i.how_to_fix })));
    const to = input.notifyUploaderOnly ? uploader : (v.hostEmail ?? uploader);
    let notified = false;
    if (to) {
      const r = T.hostValidation(eventIdForRow, null, issues, `${appBase()}/events/new`);
      notified = await queueEmail({ eventRun: runId, eventId: eventIdForRow, guestId: null, type: "validation", to, rendered: r, key: `${runId}:host:validation:1` });
    }
    await audit(runId, "system", "validation_failed", { codes: issues.filter((i) => i.severity === "error").map((i) => i.code), notified_host: notified });
    return {
      ok: false, event_id: eventIdForRow === "NO-EVENT-ID" ? null : eventIdForRow, run_id: runId, status: EVENT_STATUS.MISSING, issues,
      message: `This file has problems: ${problemSummary(issues)} ${to ? "The host has been emailed the details. " : ""}No invitations were sent.`,
    };
  }

  // ---------- valid ----------
  const ev = v.event;
  let superseded: string | null = null;
  const prev = await db.select().from(events).where(and(eq(events.eventId, ev.event_id), eq(events.archived, false))).orderBy(desc(events.createdAt)).limit(1);
  if (prev[0]) {
    // A-04: same event id uploaded again. Archive the earlier run; stop anything still queued for it.
    await db.update(events).set({ archived: true, supersededBy: runId }).where(eq(events.id, prev[0].id));
    await cancelQueued(prev[0].id);
    if (![EVENT_STATUS.RECEIVED, EVENT_STATUS.MISSING].includes(prev[0].status as never)) superseded = prev[0].id;
    await audit(prev[0].id, "system", "superseded", { by: runId });
  }

  const closes = addMinutes(t0, ev.rsvp_window_minutes);
  const runCode = newRunCode();
  await db.insert(events).values({
    id: runId, runCode, eventId: ev.event_id, name: ev.event_name, capacity: ev.venue_capacity, hostEmail: ev.host_email,
    reminderGapMin: ev.reminder_gap_minutes, windowMin: ev.rsvp_window_minutes, status: EVENT_STATUS.CONFIRMED,
    hostNote: note, uploaderEmail: uploader, sourceFilename: input.filename.slice(0, 200), firstEmailAt: t0, windowClosesAt: closes,
    source: input.source ?? "upload",
  });
  await db.insert(guests).values(v.guests.map((g, i) => ({
    eventRun: runId, guestId: g.guest_id, position: i + 1, name: g.name, email: g.email, isVip: g.vip,
  })));
  const warnings = issues.filter((i) => i.severity === "warning");
  if (warnings.length) await db.insert(validationIssues).values(warnings.map((i) => ({ eventRun: runId, severity: i.severity, sheet: i.sheet, row: i.row, column: i.column, code: i.code, message: i.message, howToFix: i.how_to_fix })));

  // R1: every guest is emailed once at the start
  const ctx = { eventId: ev.event_id, eventName: ev.event_name, deadline: closes, hostNote: note };
  for (let i = 0; i < v.guests.length; i++) {
    const g = v.guests[i];
    await queueEmail({
      eventRun: runId, eventId: ev.event_id, guestId: g.guest_id, type: "invite", to: g.email, replyTo: replyToFor(runCode, i + 1),
      rendered: T.invite(ctx, g.name, g.vip), key: `${runId}:${g.guest_id}:invite:1`,
    });
  }
  await audit(runId, "system", "event_created", { guests: v.guests.length, superseded_run: superseded, source: input.source ?? "upload" });
  return {
    ok: true, event_id: ev.event_id, run_id: runId, status: EVENT_STATUS.CONFIRMED, issues, superseded_run: superseded,
    message: `Invitations queued for ${v.guests.length} guests. RSVP window closes ${closes.toISOString()}.`,
  };
}
