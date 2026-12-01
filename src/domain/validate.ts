import * as XLSX from "xlsx";
import { MAX_GUEST_ROWS, MAX_UPLOAD_BYTES } from "@/lib/config";
import type { Issue, ParsedEvent, ParsedGuest, ValidationResult } from "./types";

const GUEST_COLS = ["guest_id", "name", "email", "vip"] as const;
const EVENT_COLS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"] as const;

const EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\.]{2,}$/;
const PLACEHOLDER_DOMAINS = /(^|\.)(example\.(com|org|net)|test|invalid|localhost|example)$/i;

export const isValidEmail = (s: string) => EMAIL_RE.test(s) && !s.includes("..") && s.length <= 254;

function issue(
  severity: Issue["severity"], sheet: string | null, row: number | null, column: string | null,
  code: string, message: string, how_to_fix: string,
): Issue {
  return { severity, sheet, row, column, code, message, how_to_fix };
}

function cellStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (v instanceof Date) return v.toISOString();
  return String(v).replace(/\u00a0/g, " ").trim();
}

/** Minutes may be fractional (1.5 = 90 s, 0.33 = 20 s); at least 15 seconds, at most one week, two decimals. */
function parsePositiveMinutes(raw: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= 0.25 && n <= 10080 ? n : null;
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+(\.0+)?$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function parseVip(raw: string): boolean | null {
  const v = raw.trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(v)) return true;
  if (["no", "n", "false", "0"].includes(v)) return false;
  return null;
}

function findSheet(wb: XLSX.WorkBook, name: string): XLSX.WorkSheet | null {
  const hit = wb.SheetNames.find((n) => n.trim().toLowerCase() === name.toLowerCase());
  return hit ? wb.Sheets[hit] : null;
}

type SheetTable = { headerIdx: Record<string, number>; rows: { row: number; cells: string[]; formula: boolean[] }[]; header: string[] };

function readTable(ws: XLSX.WorkSheet): SheetTable {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "", blankrows: true });
  const header = (aoa[0] ?? []).map((h) => cellStr(h).toLowerCase());
  const headerIdx: Record<string, number> = {};
  header.forEach((h, i) => { if (h && !(h in headerIdx)) headerIdx[h] = i; });
  const rows: SheetTable["rows"] = [];
  for (let r = 1; r < aoa.length; r++) {
    const cells = (aoa[r] as unknown[]).map(cellStr);
    if (cells.every((c) => c === "")) continue; // fully blank rows are ignored
    const formula = (aoa[r] as unknown[]).map((_, c) => {
      const addr = XLSX.utils.encode_cell({ r, c });
      return Boolean((ws as Record<string, { f?: string }>)[addr]?.f);
    });
    rows.push({ row: r + 1, cells, formula });
  }
  return { headerIdx, rows, header };
}

function fail(issues: Issue[], subjectEventId = "NO-EVENT-ID", hostEmail: string | null = null): ValidationResult {
  return { ok: false, issues, guests: [], event: null, subjectEventId, hostEmail };
}

/** Never throws. Returns structured issues. */
export function validateWorkbook(input: Buffer | Uint8Array, filename = "upload.xlsx"): ValidationResult {
  try {
    return validateInner(input, filename);
  } catch {
    return fail([
      issue("error", null, null, null, "UNREADABLE_FILE",
        "We could not read this file as an Excel workbook.",
        "Upload a valid .xlsx file based on the template (Guests and Event sheets)."),
    ]);
  }
}

function validateInner(input: Buffer | Uint8Array, filename: string): ValidationResult {
  const issues: Issue[] = [];
  if (!input || input.length === 0) {
    return fail([issue("error", null, null, null, "EMPTY_FILE", "The uploaded file is empty.", "Upload the Excel template filled in with your guests and event details.")]);
  }
  if (input.length > MAX_UPLOAD_BYTES) {
    return fail([issue("error", null, null, null, "FILE_TOO_LARGE", `The file is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`, "Remove extra content or images and upload again.")]);
  }
  if (!/\.xlsx$/i.test(filename)) {
    return fail([issue("error", null, null, null, "WRONG_FILE_TYPE", `"${filename}" is not an .xlsx file.`, "Save the sheet as an Excel Workbook (.xlsx) and upload again.")]);
  }
  // .xlsx is a zip: must start with "PK"
  if (!(input[0] === 0x50 && input[1] === 0x4b)) {
    return fail([issue("error", null, null, null, "NOT_XLSX", "This file is not a valid .xlsx workbook (it may be renamed, corrupt or a different format).", "Open the file in Excel and use Save As > Excel Workbook (.xlsx).")]);
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(input, { type: "buffer", cellFormula: true, cellDates: false });
  } catch {
    return fail([issue("error", null, null, null, "CORRUPT_FILE", "The workbook is corrupt and could not be opened.", "Re-save the file from Excel and upload again.")]);
  }

  const gWs = findSheet(wb, "Guests");
  const eWs = findSheet(wb, "Event");
  if (!gWs) issues.push(issue("error", "Guests", null, null, "MISSING_SHEET_GUESTS", 'The "Guests" sheet is missing.', 'Add a sheet named exactly "Guests" with columns guest_id, name, email, vip.'));
  if (!eWs) issues.push(issue("error", "Event", null, null, "MISSING_SHEET_EVENT", 'The "Event" sheet is missing.', 'Add a sheet named exactly "Event" with one row of event details.'));

  // ---- Event sheet ----
  let event: ParsedEvent | null = null;
  let subjectEventId = "NO-EVENT-ID";
  let hostEmail: string | null = null;
  if (eWs) {
    const t = readTable(eWs);
    const missingCols = EVENT_COLS.filter((c) => !(c in t.headerIdx));
    for (const c of missingCols) {
      issues.push(issue("error", "Event", 1, c, "MISSING_COLUMN", `Event sheet is missing the "${c}" column.`, `Add a header cell "${c}" in row 1 of the Event sheet.`));
    }
    if (t.rows.length === 0) {
      issues.push(issue("error", "Event", 2, null, "EVENT_EMPTY", "The Event sheet has no data row.", "Fill in one row of event details under the headers."));
    } else if (t.rows.length > 1) {
      issues.push(issue("error", "Event", t.rows[1].row, null, "EVENT_MULTIPLE_ROWS", `The Event sheet has ${t.rows.length} rows; exactly one is allowed (one file = one event).`, "Keep a single event row. Upload separate files for other events."));
    }
    if (t.rows.length >= 1 && missingCols.length === 0) {
      const r = t.rows[0];
      const get = (c: string) => r.cells[t.headerIdx[c]] ?? "";
      const eid = get("event_id");
      const ename = get("event_name");
      const host = get("host_email");
      if (!eid) issues.push(issue("error", "Event", r.row, "event_id", "EVENT_ID_EMPTY", "event_id is empty.", "Enter an event ID such as EV-01."));
      else subjectEventId = eid;
      if (!ename) issues.push(issue("error", "Event", r.row, "event_name", "EVENT_NAME_EMPTY", "event_name is empty.", "Enter the event's name."));
      if (!host) issues.push(issue("error", "Event", r.row, "host_email", "HOST_EMAIL_EMPTY", "host_email is empty, so we cannot report back to the host.", "Enter the host's email address."));
      else if (!isValidEmail(host)) issues.push(issue("error", "Event", r.row, "host_email", "HOST_EMAIL_INVALID", `host_email "${host}" is not a valid email address.`, "Enter a valid address such as host@yourdomain.com."));
      else hostEmail = host;
      const cap = parsePositiveInt(get("venue_capacity"));
      const gap = parsePositiveMinutes(get("reminder_gap_minutes"));
      const win = parsePositiveMinutes(get("rsvp_window_minutes"));
      if (cap === null) issues.push(issue("error", "Event", r.row, "venue_capacity", "CAPACITY_INVALID", `venue_capacity "${get("venue_capacity")}" must be a positive whole number.`, "Enter the number of seats, e.g. 60."));
      if (gap === null) issues.push(issue("error", "Event", r.row, "reminder_gap_minutes", "GAP_INVALID", `reminder_gap_minutes "${get("reminder_gap_minutes")}" must be a positive number of minutes (at least 0.25).`, "Enter minutes between reminders, e.g. 15 (decimals are fine: 0.5 = 30 seconds)."));
      if (win === null) issues.push(issue("error", "Event", r.row, "rsvp_window_minutes", "WINDOW_INVALID", `rsvp_window_minutes "${get("rsvp_window_minutes")}" must be a positive number of minutes (at least 0.25).`, "Enter minutes the RSVP window stays open, e.g. 45 (decimals are fine: 1.5 = 90 seconds)."));
      if (gap !== null && win !== null) {
        if (win <= gap) issues.push(issue("error", "Event", r.row, "rsvp_window_minutes", "WINDOW_NOT_AFTER_GAP", `rsvp_window_minutes (${win}) must be greater than reminder_gap_minutes (${gap}), otherwise no reminder can be sent before the window closes.`, "Make the window longer than the reminder gap."));
        else if (win < 2 * gap) issues.push(issue("warning", "Event", r.row, "rsvp_window_minutes", "WINDOW_LT_2X_GAP", `The window (${win} min) is shorter than 2 x the reminder gap (${2 * gap} min), so the second reminder will never be sent.`, "Lengthen the window if you want two reminders."));
      }
      for (const [c, v] of [["event_id", eid], ["event_name", ename], ["host_email", host]] as const) {
        const ci = t.headerIdx[c];
        if (r.formula[ci]) issues.push(issue("warning", "Event", r.row, c, "FORMULA_CELL", `Cell ${c} contains a formula; its stored value "${v}" is used.`, "Replace formulas with plain values."));
      }
      if (hostEmail) {
        const dom = hostEmail.split("@")[1];
        if (PLACEHOLDER_DOMAINS.test(dom)) issues.push(issue("warning", "Event", r.row, "host_email", "PLACEHOLDER_DOMAIN", `host_email uses the placeholder domain "${dom}"; the final report will not reach a real inbox.`, "Use the host's real address."));
      }
      if (!issues.some((i) => i.severity === "error" && i.sheet === "Event")) {
        event = { event_id: eid, event_name: ename, venue_capacity: cap!, host_email: host, reminder_gap_minutes: gap!, rsvp_window_minutes: win! };
      }
    }
  }

  // ---- Guests sheet ----
  const guests: ParsedGuest[] = [];
  if (gWs) {
    const t = readTable(gWs);
    const missingCols = GUEST_COLS.filter((c) => !(c in t.headerIdx));
    for (const c of missingCols) {
      issues.push(issue("error", "Guests", 1, c, "MISSING_COLUMN", `Guests sheet is missing the "${c}" column.`, `Add a header cell "${c}" in row 1 of the Guests sheet.`));
    }
    if (missingCols.length === 0) {
      if (t.rows.length === 0) {
        issues.push(issue("error", "Guests", 2, null, "GUESTS_EMPTY", "The guest list is empty.", "Add at least one guest row under the headers."));
      }
      if (t.rows.length > MAX_GUEST_ROWS) {
        issues.push(issue("error", "Guests", null, null, "TOO_MANY_GUESTS", `The guest list has ${t.rows.length} rows; the limit is ${MAX_GUEST_ROWS}.`, "Split the list across several events."));
      } else {
        const seenId = new Map<string, number>();
        const seenEmail = new Map<string, number>();
        for (const r of t.rows) {
          const get = (c: string) => r.cells[t.headerIdx[c]] ?? "";
          const id = get("guest_id"), name = get("name"), email = get("email"), vipRaw = get("vip");
          let rowOk = true;
          const bad = (code: string, col: string, msg: string, fix: string) => { rowOk = false; issues.push(issue("error", "Guests", r.row, col, code, msg, fix)); };
          if (!id) bad("GUEST_ID_EMPTY", "guest_id", "guest_id is empty.", "Give every guest a unique ID such as G001.");
          else if (seenId.has(id.toLowerCase())) bad("GUEST_ID_DUPLICATE", "guest_id", `guest_id "${id}" is already used on row ${seenId.get(id.toLowerCase())}.`, "Make every guest_id unique.");
          else seenId.set(id.toLowerCase(), r.row);
          if (!name) bad("GUEST_NAME_EMPTY", "name", `Guest ${id || `on row ${r.row}`} has no name.`, "Enter the guest's name.");
          if (!email) bad("GUEST_EMAIL_EMPTY", "email", `Guest ${id || `on row ${r.row}`} has no email, so we cannot invite them.`, "Enter the guest's email address.");
          else if (!isValidEmail(email)) bad("GUEST_EMAIL_INVALID", "email", `Email "${email}" (row ${r.row}) is not a valid address.`, "Correct the address, e.g. name@company.com.");
          else {
            const key = email.toLowerCase();
            if (seenEmail.has(key)) bad("GUEST_EMAIL_DUPLICATE", "email", `Email "${email}" is already used on row ${seenEmail.get(key)}.`, "Each guest needs a different email address.");
            else seenEmail.set(key, r.row);
          }
          const vip = parseVip(vipRaw);
          if (vip === null) bad("VIP_INVALID", "vip", `vip value "${vipRaw}" (row ${r.row}) is not recognised.`, "Use Yes or No.");
          if (rowOk) {
            const dom = email.split("@")[1];
            if (PLACEHOLDER_DOMAINS.test(dom)) issues.push(issue("warning", "Guests", r.row, "email", "PLACEHOLDER_DOMAIN", `Email "${email}" uses a placeholder domain and will bounce.`, "Use the guest's real address. We always send to the address in the sheet."));
            if (r.formula.some(Boolean)) issues.push(issue("warning", "Guests", r.row, null, "FORMULA_CELL", "This row contains a formula; its stored value is used.", "Replace formulas with plain values."));
            guests.push({ row: r.row, guest_id: id, name, email, vip: vip as boolean });
          }
        }
        if (event && guests.length > 0) {
          if (event.venue_capacity > guests.length) issues.push(issue("warning", "Event", null, "venue_capacity", "CAPACITY_GT_GUESTS", `Capacity (${event.venue_capacity}) is larger than the number of guests (${guests.length}); the venue will not fill unless guests bring many people.`, "Check the capacity figure."));
          if (guests.length > event.venue_capacity) issues.push(issue("warning", "Guests", null, null, "GUESTS_GT_CAPACITY", `There are more guests (${guests.length}) than seats (${event.venue_capacity}); some may be waitlisted.`, "Expected if you want a waitlist; otherwise check the capacity."));
        }
      }
    }
  }

  const hasError = issues.some((i) => i.severity === "error");
  return {
    ok: !hasError,
    issues,
    guests: hasError ? [] : guests,
    event: hasError ? null : event,
    subjectEventId,
    hostEmail,
  };
}
