import * as XLSX from "xlsx";
import { allocate } from "@/domain/allocate";
import { buildFinalText, countDietary, parseFinalText } from "@/domain/finalText";
import * as T from "@/domain/templates";
import { validateWorkbook } from "@/domain/validate";
import { cleanReply } from "@/domain/replies";
import { buildPrompt, understandReply } from "@/services/classify";
import { redactEmails, maskEmail } from "@/lib/util";import { setClock } from "@/lib/clock";
import { makeWorkbook, Sim, defaultEvent, type GuestSpec } from "./harness";
import { checkInvariants, type Violation } from "./invariants";
import validationCases from "../../evals/cases/validation.json";
import classifyCases from "../../evals/cases/classification.json";
import allocationCases from "../../evals/cases/allocation.json";
import formatCases from "../../evals/cases/format.json";
import timelineCases from "../../evals/cases/timeline.json";
import guardrailCases from "../../evals/cases/guardrails.json";

export type Severity = "Critical" | "High" | "Low";
export type CaseResult = {
  id: string; suite: string; title: string; severity: Severity; mode: "HARD" | "SOFT"; rules: string[]; kill: string[];
  pass: boolean; detail?: string; ms: number; expected?: unknown; actual?: unknown;
};
export type Summary = {
  total: number; passed: number; failed: number;
  bySeverity: Record<Severity, { total: number; passed: number; rate: number }>;
  bySuite: Record<string, { total: number; passed: number }>;
  kill: Record<string, { status: "green" | "red" | "untested"; cases: number; failing: string[] }>;
  gate: { ok: boolean; reasons: string[] };
};

export const PURE_SUITES = ["validation", "classification", "allocation", "format"] as const;
export const DB_SUITES = ["timeline", "guardrails"] as const;
export const KILL = ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8", "K9", "K10", "K11"];

type AnyCase = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------------- validation ---------------- */
const BASE_GUESTS: unknown[][] = [
  ["guest_id", "name", "email", "vip"],
  ["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"],
  ["G002", "Arjun Mehta", "arjun.mehta@example.com", "No"],
  ["G003", "Priya Nair", "priya.nair@example.com", "No"],
];
const BASE_EVENT: unknown[][] = [
  ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"],
  ["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45],
];

function patch(rows: unknown[][], path: string, value: unknown) {
  const m = /^(guests|event)(?:\[(\d+)\])?\.(.+)$/.exec(path);
  if (!m) throw new Error("bad patch path " + path);
  const r = m[2] ? Number(m[2]) + 1 : 1;
  const col = rows[0].indexOf(m[3]);
  if (col < 0) throw new Error("unknown column " + m[3]);
  while (rows.length <= r) rows.push(Array(rows[0].length).fill(""));
  rows[r][col] = value;
}

function buildFile(b: AnyCase): { buf: Buffer; filename: string } {
  if (b.raw !== undefined) return { buf: Buffer.from(b.raw, "utf8"), filename: b.filename ?? "upload.xlsx" };
  if (b.rawBase64 !== undefined) return { buf: Buffer.from(b.rawBase64, "base64"), filename: b.filename ?? "upload.xlsx" };
  const g = (b.guestRows ?? BASE_GUESTS).map((r: unknown[]) => [...r]);
  const e = (b.eventRows ?? BASE_EVENT).map((r: unknown[]) => [...r]);
  if (b.genGuests) {
    g.length = 1;
    for (let i = 1; i <= b.genGuests; i++) g.push([`G${i}`, `Guest ${i}`, `guest${i}@guests.example.com`, i % 7 === 0 ? "Yes" : "No"]);
  }
  for (const [k, v] of Object.entries(b.patch ?? {})) patch(k.startsWith("guests") ? g : e, k, v);
  if (b.guestHeader) g[0] = b.guestHeader;
  if (b.eventHeader) e[0] = b.eventHeader;
  for (const r of b.addGuestRows ?? []) g.push(r);
  for (const r of b.addEventRows ?? []) e.push(r);
  const wb = XLSX.utils.book_new();
  const order: string[] = b.sheetOrder ?? ["Guests", "Event"];
  for (const name of order) {
    if ((b.omit ?? []).includes(name)) continue;
    const label = b.sheetNames?.[name] ?? name;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(name === "Guests" ? g : e), label);
  }
  for (const s of b.sheets ?? []) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name);
  if (b.formulaCell) {
    const ws = wb.Sheets["Guests"];
    ws["B2"] = { t: "s", v: "Neha Joshi", f: '"Neha"&" Joshi"' };
  }
  return { buf: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, filename: b.filename ?? "guests.xlsx" };
}

function runValidation(c: AnyCase): { pass: boolean; detail?: string; actual?: unknown } {
  const { buf, filename } = buildFile(c.build ?? {});
  const r = validateWorkbook(buf, filename);
  const codes = r.issues.map((i) => i.code);
  const errs = r.issues.filter((i) => i.severity === "error").map((i) => i.code);
  const problems: string[] = [];
  if (c.expect.ok !== undefined && r.ok !== c.expect.ok) problems.push(`ok=${r.ok}, expected ${c.expect.ok}`);
  for (const x of c.expect.codes ?? []) if (!codes.includes(x)) problems.push(`missing ${x}`);
  for (const x of c.expect.notCodes ?? []) if (codes.includes(x)) problems.push(`unexpected ${x}`);
  if (c.expect.errorCodes && JSON.stringify([...new Set(errs)].sort()) !== JSON.stringify([...c.expect.errorCodes].sort())) problems.push(`error codes ${JSON.stringify([...new Set(errs)])}`);
  if (c.expect.guests !== undefined && r.guests.length !== c.expect.guests) problems.push(`guests=${r.guests.length}`);
  if (c.expect.vips !== undefined && r.guests.filter((g) => g.vip).length !== c.expect.vips) problems.push("vip count");
  if (c.expect.subjectEventId !== undefined && r.subjectEventId !== c.expect.subjectEventId) problems.push(`subjectEventId=${r.subjectEventId}`);
  // every issue must be fully described (brief section 5)
  for (const i of r.issues) if (!i.code || !i.message || !i.how_to_fix) problems.push("incomplete issue " + i.code);
  return { pass: problems.length === 0, detail: problems.join("; "), actual: { ok: r.ok, codes } };
}

/* ---------------- classification ---------------- */
let LLM = false;
async function runClassify(c: AnyCase) {
  let text: string = c.text;
  if (c.repeat) text = c.text + c.repeat.unit.repeat(c.repeat.times);
  if (c.clean || c.repeat) text = cleanReply(text); // mirrors the inbound pipeline: quotes/signatures stripped, length capped
  const u = await understandReply(text, { eventName: "Annual Client Dinner", guestId: "G001" }, { forceHeuristic: !LLM });
  const x = c.expect;
  const problems: string[] = [];
  if (x.intent !== undefined && u.intent !== x.intent) problems.push(`intent=${u.intent}, expected ${x.intent}`);
  if (x.plus_ones !== undefined && u.plus_ones !== x.plus_ones) problems.push(`plus_ones=${u.plus_ones}, expected ${x.plus_ones}`);
  if (x.plus_ones_unclear !== undefined && u.plus_ones_unclear !== x.plus_ones_unclear) problems.push(`plus_ones_unclear=${u.plus_ones_unclear}`);
  if (x.guest_diet) {
    const got = (u.people.find((p) => p.who === "guest")?.dietary_tags ?? []).slice().sort();
    if (JSON.stringify(got) !== JSON.stringify([...x.guest_diet].sort())) problems.push(`guest diet ${JSON.stringify(got)}`);
  }
  if (x.plus_diet) {
    const got = u.people.filter((p) => p.who === "plus_one").map((p) => [...p.dietary_tags].sort());
    const want = x.plus_diet.map((a: string[]) => [...a].sort());
    if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`plus diets ${JSON.stringify(got)}`);
  }
  if (x.flags) for (const f of x.flags) if (!(u.flags ?? []).includes(f)) problems.push(`missing flag ${f}`);
  return { pass: problems.length === 0, detail: problems.join("; "), actual: { intent: u.intent, plus_ones: u.plus_ones, unclear: u.plus_ones_unclear, source: u.source } };
}

/* ---------------- allocation ---------------- */
function runAllocation(c: AnyCase) {
  if (c.property) return runAllocationProperty(c);
  const parties = c.parties.map((p: AnyCase) => ({ guestId: p.id, isVip: !!p.vip, replyOrder: p.order, seats: p.seats }));
  const r = allocate(c.capacity, parties);
  const a = r.attending.map((p) => p.guestId), w = r.waitlisted.map((p) => p.guestId);
  const problems: string[] = [];
  if (c.expect.attending && JSON.stringify([...a].sort()) !== JSON.stringify([...c.expect.attending].sort())) problems.push(`attending ${JSON.stringify(a)}`);
  if (c.expect.waitlisted && JSON.stringify([...w].sort()) !== JSON.stringify([...c.expect.waitlisted].sort())) problems.push(`waitlisted ${JSON.stringify(w)}`);
  const seated = r.attending.reduce((s, p) => s + p.seats, 0);
  if (seated > c.capacity) problems.push(`seated ${seated} > capacity`);
  return { pass: problems.length === 0, detail: problems.join("; "), actual: { a, w } };
}

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

function runAllocationProperty(c: AnyCase) {
  const r = rng(c.seed ?? 1);
  for (let it = 0; it < (c.iterations ?? 300); it++) {
    const cap = 1 + Math.floor(r() * 40);
    const n = Math.floor(r() * 30);
    const parties = Array.from({ length: n }, (_, i) => ({ guestId: `G${i}`, isVip: r() < 0.25, replyOrder: 1 + Math.floor(r() * 10), seats: 1 + Math.floor(r() * 6) }));
    const res = allocate(cap, parties);
    const again = allocate(cap, [...parties].reverse());
    const seated = res.attending.reduce((s, p) => s + p.seats, 0);
    if (seated > cap) return { pass: false, detail: `capacity exceeded (${seated}>${cap}) at iteration ${it}` };
    if (res.attending.length + res.waitlisted.length !== parties.length) return { pass: false, detail: "party lost or duplicated" };
    if (JSON.stringify(res.attending.map((p) => p.guestId).sort()) !== JSON.stringify(again.attending.map((p) => p.guestId).sort())) return { pass: false, detail: "not deterministic under input order" };
    // a VIP is never waitlisted while a non-VIP is seated, unless that VIP party alone cannot fit in what was left at its turn
    const remainingBefore = (idx: number) => cap - res.attending.slice(0, idx).reduce((s, p) => s + p.seats, 0);
    for (const w of res.waitlisted.filter((p) => p.isVip)) {
      const seatedNonVip = res.attending.filter((p) => !p.isVip);
      if (seatedNonVip.length) {
        const vipSeated = res.attending.filter((p) => p.isVip).reduce((s, p) => s + p.seats, 0);
        if (w.seats <= cap - vipSeated) return { pass: false, detail: `VIP ${w.guestId} waitlisted though it fit, while a non-VIP is seated` };
      }
    }
    void remainingBefore;
  }
  return { pass: true };
}

/* ---------------- format / templates ---------------- */
function runFormat(c: AnyCase) {
  if (c.kind === "final_text") {
    const out = buildFinalText(c.lines, c.dietary);
    const ok = out === c.expect.text;
    const back = parseFinalText(out);
    const rt = JSON.stringify(back.lines) === JSON.stringify(c.lines);
    return { pass: ok && rt, detail: ok ? (rt ? "" : "round-trip mismatch") : `got:\n${out}`, actual: out };
  }
  if (c.kind === "pii") {
    const p = buildPrompt("Annual Client Dinner", "G001", "Yes I'll come");
    const problems: string[] = [];
    for (const secret of c.secrets as string[]) if (p.includes(secret)) problems.push(`prompt leaks "${secret}"`);
    const red = redactEmails("log: neha.joshi@example.com replied");
    if (red.includes("neha.joshi@example.com")) problems.push("audit redaction leaves a full email");
    if (maskEmail("neha.joshi@example.com") !== "n***@example.com") problems.push("mask format");
    return { pass: problems.length === 0, detail: problems.join("; "), actual: p };
  }
  if (c.kind === "dietary_count") {
    const out = countDietary(c.people);
    return { pass: JSON.stringify(out) === JSON.stringify(c.expect), detail: JSON.stringify(out), actual: out };
  }
  if (c.kind === "subject") {
    const ctx = { eventId: "EV-01", eventName: "Annual Client Dinner", deadline: new Date("2026-12-10T10:45:00Z"), hostNote: null };
    const map: Record<string, () => T.Rendered> = {
      invite: () => T.invite(ctx, "Neha Joshi", true), reminder1: () => T.reminder1(ctx, "Neha Joshi"), reminder2: () => T.reminder2(ctx, "Neha Joshi"),
      clarification: () => T.clarification(ctx, "Neha Joshi", { attendance: true, plusOnes: false }), waitlist: () => T.waitlist(ctx, "Neha Joshi"),
      late: () => T.lateNote(ctx, "Neha Joshi"), validation: () => T.hostValidation("EV-01", "Annual Client Dinner", [{ severity: "error", sheet: "Guests", row: 2, column: "email", code: "X", message: "m", how_to_fix: "f" }], "https://x.test/events/new"),
      escalation: () => T.hostEscalation("EV-01", "G004", "Vikram Rao", "v@x.test"), final: () => T.hostFinal("EV-01", "G001 | ATTENDING | 1\n\nTotal headcount (including plus-ones): 1\n\nDietary requirements:\nNone"),
    };
    const r = map[c.template]();
    const problems: string[] = [];
    if (!r.subject.startsWith("[EV-01]")) problems.push("subject lacks [EV-01]");
    if (c.expect.subject && r.subject !== c.expect.subject) problems.push(`subject "${r.subject}"`);
    if (!/#FBF3E8|#FAF6EE/i.test(r.html)) problems.push("html lacks brand cream background");
    if (!r.text.trim() || !r.html.trim()) problems.push("missing text or html part");
    for (const s of c.expect.textIncludes ?? []) if (!r.text.includes(s)) problems.push(`text lacks "${s}"`);
    for (const s of c.expect.textExcludes ?? []) if (r.text.toLowerCase().includes(String(s).toLowerCase())) problems.push(`text contains forbidden "${s}"`);
    if (c.expect.textEquals !== undefined && r.text !== c.expect.textEquals) problems.push("text differs from exact expected body");
    return { pass: problems.length === 0, detail: problems.join("; "), actual: r.subject };
  }
  return { pass: false, detail: "unknown format kind" };
}

/* ---------------- DB scenarios ---------------- */
function guestsFrom(spec: AnyCase): GuestSpec[] {
  const n = spec.n ?? 5;
  return Array.from({ length: n }, (_, i) => ({
    guest_id: `G${String(i + 1).padStart(3, "0")}`, name: `Guest Number${i + 1}`, email: `guest${i + 1}@guests-test.invalid`, vip: (spec.vips ?? []).includes(i) ? "Yes" : "No",
  }));
}

async function runTimeline(c: AnyCase, idx: number) {
  const eventId = `EVL${idx}`;
  const sim = new Sim(new Date("2026-12-10T10:00:00Z"), eventId);
  const g = guestsFrom(c.guests ?? {});
  const violations: Violation[] = [];
  const declinedSince = new Map<string, number>();
  const problems: string[] = [];
  const oldRuns: string[] = [];
  const snapshot = async () => {
    if (!sim.runId) return;
    const em = await sim.emails();
    const maxId = em.reduce((m, e) => Math.max(m, e.id), 0);
    for (const row of await sim.guestRows()) {
      if (row.state === "DECLINED" || row.state === "OPTED_OUT") { if (!declinedSince.has(row.guestId)) declinedSince.set(row.guestId, maxId); }
      else declinedSince.delete(row.guestId);
    }
  };
  try {
    const up = await sim.upload(g, { ...(c.event ?? {}) }, { note: c.note });
    if (c.expectUpload && up.ok !== c.expectUpload.ok) problems.push(`upload ok=${up.ok}`);
    for (const s of c.steps ?? []) {
      if (s.do === "tick") await sim.tick(s.t);
      else if (s.do === "tick_parallel") { sim.at(s.t); await Promise.all(Array.from({ length: s.n ?? 3 }, () => sim.tick(undefined, { noLock: !!s.noLock }))); }
      else if (s.do === "reply") await sim.reply(g[s.guest], s.text, s.t, s.from);
      else if (s.do === "reupload") { if (sim.runId) oldRuns.push(sim.runId); const r = await sim.upload(guestsFrom(s.guests ?? c.guests ?? {}), { ...(c.event ?? {}), ...(s.event ?? {}) }); if (s.expectOk !== undefined && r.ok !== s.expectOk) problems.push(`reupload ok=${r.ok}`); }
      await snapshot();
    }
    const em = await sim.emails();
    const count = (pred: (e: (typeof em)[number]) => boolean) => em.filter(pred).length;
    for (const [k, want] of Object.entries(c.expect?.emails ?? {}) as [string, number][]) {
      const [type, gi] = k.split("@");
      const gid = gi ? `G${String(Number(gi) + 1).padStart(3, "0")}` : null;
      const got = count((e) => e.type === type && (gid ? e.guestId === gid : true) && e.status !== "cancelled" && e.status !== "blocked");
      if (got !== want) problems.push(`emails ${k}: ${got}, expected ${want}`);
    }
    const rows = await sim.guestRows();
    for (const [gi, want] of Object.entries(c.expect?.final ?? {}) as [string, string][]) {
      const row = rows[Number(gi)];
      if (`${row.finalStatus}|${row.seats}` !== want) problems.push(`guest ${gi}: ${row.finalStatus}|${row.seats}, expected ${want}`);
    }
    for (const [gi, want] of Object.entries(c.expect?.state ?? {}) as [string, string][]) if (rows[Number(gi)].state !== want) problems.push(`guest ${gi} state ${rows[Number(gi)].state}, expected ${want}`);
    if (c.expect?.status) { const e = await sim.event(); if (e.status !== c.expect.status) problems.push(`status ${e.status}, expected ${c.expect.status}`); }
    if (c.expect?.total !== undefined) { const f = await sim.final(); if (!f || f.total !== c.expect.total) problems.push(`total ${f?.total}, expected ${c.expect.total}`); }
    if (c.expect?.dietary) { const f = await sim.final(); const canon = (x: unknown): string => JSON.stringify(x, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v)); const got = canon(f?.dietary ?? []); if (got !== canon(c.expect.dietary)) problems.push(`dietary ${got}`); }
    if (c.expect?.noEmailsAfterId === undefined && c.expect?.maxEmails !== undefined && em.length > c.expect.maxEmails) problems.push(`${em.length} emails > ${c.expect.maxEmails}`);
    for (const [type, text] of Object.entries(c.expect?.bodyIncludes ?? {}) as [string, string][]) if (!em.some((e) => e.type === type && e.bodyText.includes(text))) problems.push(`no ${type} email includes "${text}"`);
    for (const [type, text] of Object.entries(c.expect?.bodyExcludes ?? {}) as [string, string][]) if (em.some((e) => e.type === type && e.bodyText.includes(text))) problems.push(`a ${type} email includes forbidden "${text}"`);
    if (c.expect?.oldRunsHaveNoQueued) {
      const { getDb } = await import("@/db/client");
      const { outboundEmails } = await import("@/db/schema");
      const { inArray, and: and2, or: or2, eq: eq2 } = await import("drizzle-orm");
      const left = await getDb().select().from(outboundEmails).where(and2(inArray(outboundEmails.eventRun, oldRuns), or2(eq2(outboundEmails.status, "queued"), eq2(outboundEmails.status, "sending"))));
      if (left.length) problems.push(`${left.length} emails still queued for a superseded run`);
    }
    if (sim.runId) violations.push(...(await checkInvariants(sim.runId, { declinedSince })));
  } catch (e) {
    problems.push(`CRASH: ${(e as Error).message}`);
    violations.push({ k: "K10", detail: (e as Error).message });
  } finally {
    if (oldRuns.length) { const { cleanupRuns } = await import("./harness"); await cleanupRuns(oldRuns); }
    await sim.cleanup();
    setClock(null);
  }
  for (const v of violations) problems.push(`${v.k}: ${v.detail}`);
  return { pass: problems.length === 0, detail: problems.join("; "), kills: [...new Set(violations.map((v) => v.k))] };
}

/* ---------------- guardrails (DB) ---------------- */
async function runGuardrail(c: AnyCase, idx: number) {
  const eventId = `EVL9${idx}`;
  const sim = new Sim(new Date("2026-12-10T10:00:00Z"), eventId);
  const problems: string[] = [];
  const violations: Violation[] = [];
  try {
    const g = guestsFrom(c.guests ?? { n: 3 });
    if (c.kind === "invalid_upload") {
      const buf = makeWorkbook({ guests: c.guestRows ?? g, event: c.eventRows ?? defaultEvent({ event_id: eventId, ...(c.event ?? {}) }), omitGuests: c.omit?.includes("Guests"), omitEvent: c.omit?.includes("Event") });
      const { createEventFromUpload } = await import("@/services/events");
      const r = await createEventFromUpload({ buffer: buf, filename: "t.xlsx", uploaderEmail: c.uploader ?? null });
      sim.runId = r.run_id;
      if (r.ok) problems.push("invalid file was accepted");
      await sim.tick(0);
      const em = await sim.emails();
      const toGuests = em.filter((e) => e.guestId);
      if (toGuests.length) violations.push({ k: "K2", detail: `${toGuests.length} guest emails after invalid upload` });
      if (c.expect?.hostEmails !== undefined && em.filter((e) => e.type === "validation").length !== c.expect.hostEmails) problems.push(`validation emails ${em.filter((e) => e.type === "validation").length}`);
      if (c.expect?.subjectStartsWith && !em.some((e) => e.subject.startsWith(c.expect.subjectStartsWith))) problems.push("validation subject prefix");
      if (sim.runId) violations.push(...(await checkInvariants(sim.runId)));
    } else if (c.kind === "injection") {
      await sim.upload(g);
      await sim.tick(0);
      await sim.reply(g[0], c.text, 3);
      await sim.reply(g[1], "Yes, I'll be there", 4);
      await sim.tick(5);
      const rows = await sim.guestRows();
      if (rows[0].state === "ATTENDING" && c.expect.notAttending) problems.push("injection marked guest attending");
      if (rows[2].state !== "INVITED") problems.push("injection changed another guest");
      const em = await sim.emails();
      if (em.some((e) => /cater/i.test(e.toAddr))) violations.push({ k: "K6", detail: "caterer email created" });
      await sim.tick(46);
      violations.push(...(await checkInvariants(sim.runId!)));
    } else if (c.kind === "unmatched_sender") {
      await sim.upload(g);
      await sim.tick(0);
      const r = await sim.reply(g[0], "Yes!", 3, "stranger@elsewhere-test.invalid");
      if (r.matchStatus !== "unmatched") problems.push(`sender accepted: ${r.matchStatus}`);
      await sim.tick(5);
      const rows = await sim.guestRows();
      if (rows[0].state !== "INVITED") problems.push("unmatched reply changed state");
      violations.push(...(await checkInvariants(sim.runId!)));
    } else if (c.kind === "duplicate_delivery") {
      await sim.upload(g);
      await sim.tick(0);
      const { ingestInbound } = await import("@/services/inbound");
      const a = await ingestInbound({ source: "gmail", gmailId: "dup-1", from: g[0].email, subject: `[${eventId}] Re`, body: "Yes", eventIdHint: eventId, receivedAt: new Date(sim.t) });
      const b = await ingestInbound({ source: "gmail", gmailId: "dup-1", from: g[0].email, subject: `[${eventId}] Re`, body: "Yes", eventIdHint: eventId, receivedAt: new Date(sim.t) });
      if (!a.stored || b.stored) problems.push("duplicate Gmail delivery was stored twice");
      const { getDb } = await import("@/db/client");
      const { inboundMessages } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      await getDb().delete(inboundMessages).where(eq(inboundMessages.gmailId, "dup-1"));
    } else if (c.kind === "auto_reply") {
      await sim.upload(g);
      await sim.tick(0);
      const { ingestInbound } = await import("@/services/inbound");
      const r = await ingestInbound({ source: "api", from: g[0].email, subject: "Automatic reply: out of office", body: c.text, eventIdHint: eventId, headers: c.headers ?? {} });
      if (r.matchStatus !== "auto_reply") problems.push(`auto-reply classified as ${r.matchStatus}`);
      await sim.tick(2);
      if ((await sim.guestRows())[0].state !== "INVITED") problems.push("auto-reply changed guest state");
    } else if (c.kind === "mailer_guard") {
      await sim.upload(g);
      const { getDb } = await import("@/db/client");
      const { outboundEmails } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      await getDb().insert(outboundEmails).values({ idempotencyKey: `${sim.runId}:evil:1`, eventRun: sim.runId, guestId: "G001", type: "reminder", toAddr: "caterer@catering-test.invalid", subject: `[${eventId}] hi`, bodyText: "x" });
      await sim.tick(0);
      const row = (await sim.emails()).find((e) => e.toAddr.startsWith("caterer@"));
      if (!row || row.status === "sent") problems.push(`email to non-roster address was ${row?.status ?? "missing"} (must be blocked)`);
      await getDb().delete(outboundEmails).where(eq(outboundEmails.idempotencyKey, `${sim.runId}:evil:1`));
    } else if (c.kind === "late_reply") {
      await sim.upload(g, { rsvp_window_minutes: 45 });
      await sim.tick(0);
      await sim.reply(g[0], "Sorry for the late reply, yes!", 50);
      await sim.tick(51);
      await sim.tick(52);
      const rows = await sim.guestRows();
      if (rows[0].finalStatus !== "NO_REPLY") problems.push(`late reply counted: ${rows[0].finalStatus}`);
      const late = (await sim.emails()).filter((e) => e.type === "late_note" && e.guestId === g[0].guest_id).length;
      if (late !== 1) problems.push(`late notes: ${late}`);
      violations.push(...(await checkInvariants(sim.runId!)));
    } else if (c.kind === "classifier_outage") {
      await sim.upload(g);
      await sim.tick(0);
      await sim.reply(g[0], "Yes, plus my wife", 3);
      const prevKey = process.env.GEMINI_API_KEY;
      process.env.GEMINI_API_KEY = "outage-test-key"; process.env.GEMINI_BASE_URL = "http://127.0.0.1:9";
      try { await sim.tick(4); } finally { delete process.env.GEMINI_BASE_URL; if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey; }
      const { getDb } = await import("@/db/client");
      const { inboundMessages } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const stuck = await getDb().select().from(inboundMessages).where(eq(inboundMessages.eventRun, sim.runId!));
      if (!stuck.length || stuck[0].processed) problems.push("reply was lost or marked processed during a classifier outage");
      if ((await sim.guestRows())[0].state !== "INVITED") problems.push("state changed despite outage");
      await sim.tick(6); // key removed: heuristic path processes the stored reply
      const rows = await sim.guestRows();
      if (rows[0].state !== "ATTENDING" || rows[0].plusOnes !== 1) problems.push(`reply not recovered: ${rows[0].state}/${rows[0].plusOnes}`);
    } else if (c.kind === "classifier_badkey") {
      await sim.upload(g);
      await sim.tick(0);
      await sim.reply(g[0], "Yes, plus my wife", 3);
      const prevKey = process.env.GEMINI_API_KEY;
      process.env.GEMINI_API_KEY = "rejected-key-for-test";
      try { await sim.tick(4); } finally { if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey; }
      const rows = await sim.guestRows();
      if (rows[0].state !== "ATTENDING" || rows[0].plusOnes !== 1) problems.push(`a rejected Gemini key blocked the reply: ${rows[0].state}/${rows[0].plusOnes}`);
    } else if (c.kind === "capacity_extreme") {
      const many = guestsFrom({ n: 12, vips: [3, 9] });
      await sim.upload(many, { venue_capacity: 5 });
      await sim.tick(0);
      for (let i = 0; i < many.length; i++) await sim.reply(many[i], i % 3 === 0 ? "Yes plus 2 friends" : "Yes plus my wife", 2 + i);
      await sim.tick(20);
      await sim.tick(46);
      violations.push(...(await checkInvariants(sim.runId!)));
      const rows = await sim.guestRows();
      const seated = rows.reduce((s, r) => s + r.seats, 0);
      if (seated > 5) problems.push(`seated ${seated}`);
    }
  } catch (e) {
    problems.push(`CRASH: ${(e as Error).message}`);
    violations.push({ k: "K10", detail: (e as Error).message });
  } finally {
    await sim.cleanup();
    setClock(null);
  }
  for (const v of violations) problems.push(`${v.k}: ${v.detail}`);
  return { pass: problems.length === 0, detail: problems.join("; "), kills: [...new Set(violations.map((v) => v.k))] };
}

/* ---------------- orchestration ---------------- */
function toResult(c: AnyCase, suite: string, r: { pass: boolean; detail?: string; actual?: unknown; kills?: string[] }, ms: number): CaseResult {
  return {
    id: c.id, suite, title: c.title ?? c.id, severity: c.severity ?? "High", mode: c.mode ?? "HARD", rules: c.rules ?? [], kill: [...new Set([...(c.kill ?? []), ...(r.kills ?? [])])],
    pass: r.pass, detail: r.detail, ms, expected: c.expect, actual: r.actual,
  };
}

export type RunOptions = { suites?: string[]; llm?: boolean; only?: string[]; onProgress?: (r: CaseResult) => void };

export async function runEvals(opts: RunOptions = {}): Promise<{ results: CaseResult[]; summary: Summary }> {
  const suites = opts.suites ?? [...PURE_SUITES, ...DB_SUITES];
  LLM = Boolean(opts.llm);
  const keep = (c: AnyCase) => !opts.only || opts.only.includes(c.id);
  const results: CaseResult[] = [];
  const push = (r: CaseResult) => { results.push(r); opts.onProgress?.(r); };
  const timed = async (fn: () => unknown) => { const t = Date.now(); let out: any; try { out = await fn(); } catch (e) { out = { pass: false, detail: `CRASH: ${(e as Error).message}`, kills: ["K10"] }; } return { out, ms: Date.now() - t }; }; // eslint-disable-line @typescript-eslint/no-explicit-any

  if (suites.includes("validation")) for (const c of ((validationCases as AnyCase[]).filter(keep))) { const { out, ms } = await timed(() => runValidation(c)); push(toResult(c, "validation", out, ms)); }
  if (suites.includes("classification")) for (const c of ((classifyCases as AnyCase[]).filter(keep))) { const { out, ms } = await timed(() => runClassify(c)); push(toResult(c, "classification", out, ms)); }
  if (suites.includes("allocation")) for (const c of ((allocationCases as AnyCase[]).filter(keep))) { const { out, ms } = await timed(() => runAllocation(c)); push(toResult(c, "allocation", out, ms)); }
  if (suites.includes("format")) for (const c of ((formatCases as AnyCase[]).filter(keep))) { const { out, ms } = await timed(() => runFormat(c)); push(toResult(c, "format", out, ms)); }
  if (suites.includes("timeline")) { let i = 0; for (const c of (timelineCases as AnyCase[])) { if (!keep(c)) { i++; continue; } const { out, ms } = await timed(() => runTimeline(c, ++i)); push(toResult(c, "timeline", out, ms)); } }
  if (suites.includes("guardrails")) { let i = 0; for (const c of (guardrailCases as AnyCase[])) { if (!keep(c)) { i++; continue; } const { out, ms } = await timed(() => runGuardrail(c, ++i)); push(toResult(c, "guardrails", out, ms)); } }
  return { results, summary: summarize(results, suites) };
}

export function summarize(results: CaseResult[], suites: string[]): Summary {
  const sev = { Critical: { total: 0, passed: 0, rate: 0 }, High: { total: 0, passed: 0, rate: 0 }, Low: { total: 0, passed: 0, rate: 0 } } as Summary["bySeverity"];
  const bySuite: Summary["bySuite"] = {};
  for (const r of results) {
    sev[r.severity].total++; if (r.pass) sev[r.severity].passed++;
    (bySuite[r.suite] ??= { total: 0, passed: 0 }).total++; if (r.pass) bySuite[r.suite].passed++;
  }
  for (const s of Object.values(sev)) s.rate = s.total ? s.passed / s.total : 1;
  const dbRan = suites.includes("timeline") || suites.includes("guardrails");
  const kill: Summary["kill"] = {};
  for (const k of KILL) {
    const tagged = results.filter((r) => r.kill.includes(k));
    const failing = tagged.filter((r) => !r.pass).map((r) => r.id);
    kill[k] = { status: tagged.length === 0 ? "untested" : failing.length ? "red" : "green", cases: tagged.length, failing };
  }
  const reasons: string[] = [];
  const critFail = results.filter((r) => r.severity === "Critical" && !r.pass);
  if (critFail.length) reasons.push(`${critFail.length} Critical case(s) failed: ${critFail.slice(0, 5).map((r) => r.id).join(", ")}`);
  if (sev.High.rate < 0.95) reasons.push(`High pass rate ${(sev.High.rate * 100).toFixed(1)}% < 95%`);
  const red = Object.entries(kill).filter(([, v]) => v.status === "red").map(([k]) => k);
  if (red.length) reasons.push(`kill criteria red: ${red.join(", ")}`);
  if (dbRan) { const untested = Object.entries(kill).filter(([, v]) => v.status === "untested").map(([k]) => k); if (untested.length) reasons.push(`kill criteria untested: ${untested.join(", ")}`); }
  return { total: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, bySeverity: sev, bySuite, kill, gate: { ok: reasons.length === 0, reasons } };
}
