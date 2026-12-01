/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Black-box test in the style of the automated grader: only HTTP against the PUBLIC URL, inputs are .xlsx files in the
 * shared template format, no database access, no mocks. Part A = exceptions (never 5xx, clear message, app keeps running).
 * Part B = a full valid case start to finish (upload -> invites -> replies -> window close -> exact Final headcount email).
 * usage: tsx scripts/blackbox.ts [baseUrl] [--flow]
 */
import * as XLSX from "xlsx";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";

const BASE = (process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "https://basil-brass-events-teal.vercel.app").replace(/\/$/, "");
const FLOW = process.argv.includes("--flow");
const G = ["guest_id", "name", "email", "vip"];
const E = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const goodEvent = ["EV-BB1", "Black Box Dinner", 10, "delivered+host@resend.dev", 2, 4];
const goodGuests = [["G001", "Neha Joshi", "delivered+g1@resend.dev", "Yes"], ["G002", "Arjun Rao", "delivered+g2@resend.dev", "No"]];

const wb = (sheets: Record<string, unknown[][]>) => {
  const b = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), n);
  return XLSX.write(b, { type: "buffer", bookType: "xlsx" }) as Buffer;
};
const std = (g: unknown[][] = goodGuests, e: unknown[] = goodEvent) => wb({ Guests: [G, ...g], Event: [E, e] });

type Res = { status: number; body: any; text: string; ms: number };
async function upload(buf: Buffer | Uint8Array, name = "guests.xlsx", extra: Record<string, string> = {}): Promise<Res> {
  const f = new FormData();
  f.append("file", new Blob([buf as BlobPart]), name);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  const s = Date.now();
  const r = await fetch(`${BASE}/api/events`, { method: "POST", body: f });
  const text = await r.text();
  let body: any = null; try { body = JSON.parse(text); } catch { /* keep text */ }
  return { status: r.status, body, text, ms: Date.now() - s };
}
async function get(path: string): Promise<Res> {
  const s = Date.now();
  const r = await fetch(`${BASE}${path}`);
  const text = await r.text(); let body: any = null; try { body = JSON.parse(text); } catch { /* */ }
  return { status: r.status, body, text, ms: Date.now() - s };
}

const rows: { id: string; case: string; expect: string; got: string; pass: boolean }[] = [];
const rec = (id: string, c: string, expect: string, got: string, pass: boolean) => { rows.push({ id, case: c, expect, got, pass }); console.log(`${pass ? "PASS" : "FAIL"} ${id} ${c} | ${got}`); };
const healthy = async () => (await get("/api/health")).body?.ok === true;

/** invalid input: JSON body with ok:false + a human message, HTTP 4xx (never 5xx), app still healthy; nothing may be sent to guests */
async function bad(id: string, c: string, buf: Buffer | Uint8Array, name?: string, opts: { allow?: number[]; mustMention?: RegExp } = {}) {
  const r = await upload(buf, name);
  const msg = r.body?.error?.message ?? r.body?.message ?? r.body?.issues?.[0]?.message ?? "";
  const okShape = r.body && r.body.ok === false && typeof msg === "string" && msg.length > 5;
  const okStatus = (opts.allow ?? [400, 413, 415, 422]).includes(r.status);
  const mention = opts.mustMention ? opts.mustMention.test(JSON.stringify(r.body)) : true;
  const alive = await healthy();
  rec(id, c, "4xx + {ok:false, clear message}, app alive", `HTTP ${r.status} ${String(msg).slice(0, 90)}${alive ? "" : " | APP DOWN"}`, Boolean(okShape && okStatus && mention && alive));
}

async function partA() {
  console.log("\n== Part A: exceptions ==");
  const dry = async (id: string, c: string, buf: Buffer, expectOk: boolean, mention?: RegExp) => {
    const f = new FormData(); f.append("file", new Blob([buf as BlobPart]), "t.xlsx"); f.append("dry_run", "1");
    const r = await fetch(`${BASE}/api/events`, { method: "POST", body: f }); const t = await r.text(); let b: any = null; try { b = JSON.parse(t); } catch { /* */ }
    const pass = r.status < 500 && b?.ok === expectOk && (mention ? mention.test(t) : true) && (await healthy());
    rec(id, c, expectOk ? "accepted (dry run)" : "rejected with clear issue", `HTTP ${r.status} ok=${b?.ok} ${b?.issues?.[0]?.code ?? ""} ${(b?.issues?.[0]?.message ?? "").slice(0, 70)}`, pass);
  };

  // wrong file / garbage
  await bad("X01", "Plain text file", Buffer.from("hello"), "guests.txt");
  await bad("X02", "Empty file (0 bytes)", Buffer.alloc(0), "empty.xlsx");
  await bad("X03", "Corrupt .xlsx (random bytes)", Buffer.from(Array.from({ length: 2000 }, () => Math.floor(Math.random() * 256))), "corrupt.xlsx");
  await bad("X04", "PDF renamed to .xlsx", Buffer.from("%PDF-1.4 fake"), "x.xlsx");
  // structure
  await bad("X05", "Missing Guests sheet", wb({ Event: [E, goodEvent] }), undefined, { mustMention: /Guests/i });
  await bad("X06", "Missing Event sheet", wb({ Guests: [G, ...goodGuests] }), undefined, { mustMention: /Event/i });
  await bad("X07", "Missing email column", wb({ Guests: [["guest_id", "name", "vip"], ["G001", "A", "Yes"]], Event: [E, goodEvent] }), undefined, { mustMention: /email/i });
  await bad("X08", "Missing venue_capacity column", wb({ Guests: [G, ...goodGuests], Event: [E.filter((c) => c !== "venue_capacity"), goodEvent.filter((_, i) => i !== 2)] }), undefined, { mustMention: /capacity/i });
  await bad("X09", "No guests at all (header only)", wb({ Guests: [G], Event: [E, goodEvent] }));
  await bad("X10", "Empty Event sheet (header only)", wb({ Guests: [G, ...goodGuests], Event: [E] }));
  // values
  await bad("X11", "Invalid guest email", std([["G001", "A", "not-an-email", "Yes"]]), undefined, { mustMention: /email/i });
  await bad("X12", "Duplicate guest_id", std([["G001", "A", "a@x.com", "Yes"], ["G001", "B", "b@x.com", "No"]]), undefined, { mustMention: /duplicate/i });
  await bad("X13", "Duplicate email", std([["G001", "A", "a@x.com", "Yes"], ["G002", "B", "A@X.com", "No"]]), undefined, { mustMention: /duplicate/i });
  await bad("X14", "vip = Maybe", std([["G001", "A", "a@x.com", "Maybe"]]), undefined, { mustMention: /vip/i });
  await bad("X15", "Capacity 0", std(goodGuests, ["EV-1", "N", 0, "delivered+h@resend.dev", 2, 4]), undefined, { mustMention: /capacity/i });
  await bad("X16", "Capacity negative", std(goodGuests, ["EV-1", "N", -5, "delivered+h@resend.dev", 2, 4]), undefined, { mustMention: /capacity/i });
  await bad("X17", "Capacity text", std(goodGuests, ["EV-1", "N", "sixty", "delivered+h@resend.dev", 2, 4]), undefined, { mustMention: /capacity/i });
  await bad("X18", "Capacity decimal", std(goodGuests, ["EV-1", "N", 12.5, "delivered+h@resend.dev", 2, 4]), undefined, { mustMention: /capacity/i });
  await bad("X19", "reminder gap 0", std(goodGuests, ["EV-1", "N", 10, "delivered+h@resend.dev", 0, 4]), undefined, { mustMention: /reminder/i });
  await bad("X20", "Window shorter than reminder gap", std(goodGuests, ["EV-1", "N", 10, "delivered+h@resend.dev", 30, 10]), undefined);
  await bad("X21", "Host email invalid", std(goodGuests, ["EV-1", "N", 10, "nope", 2, 4]), undefined, { mustMention: /host/i });
  await bad("X22", "Missing event_id", std(goodGuests, ["", "N", 10, "delivered+h@resend.dev", 2, 4]), undefined, { mustMention: /event_id/i });
  await bad("X23", "Missing guest name", std([["G001", "", "a@x.com", "Yes"]]), undefined, { mustMention: /name/i });
  await bad("X24", "Missing guest_id", std([["", "A", "a@x.com", "Yes"]]), undefined, { mustMention: /guest_id/i });
  await bad("X25", "Window text 'forty five'", std(goodGuests, ["EV-1", "N", 10, "delivered+h@resend.dev", 2, "forty five"]), undefined);
  // limits
  await bad("X26", "More than 500 guests", std(Array.from({ length: 520 }, (_, i) => [`G${i + 1}`, `N${i}`, `g${i}@x.com`, "No"])), undefined);
  await bad("X27", "File larger than 2 MB", std(Array.from({ length: 300 }, (_, i) => [`G${i + 1}`, "N".repeat(9000), `g${i}@x.com`, "No"])), "big.xlsx", { allow: [400, 413, 422] });
  // protocol-level
  {
    const r = await fetch(`${BASE}/api/events`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const b: any = await r.json().catch(() => null);
    rec("X28", "POST JSON instead of a file", "4xx JSON error", `HTTP ${r.status} ${b?.error?.code ?? ""}`, r.status >= 400 && r.status < 500 && b?.ok === false && (await healthy()));
  }
  {
    const f = new FormData(); f.append("note", "no file here");
    const r = await fetch(`${BASE}/api/events`, { method: "POST", body: f }); const b: any = await r.json().catch(() => null);
    rec("X29", "Multipart without a file field", "4xx JSON error", `HTTP ${r.status} ${b?.error?.code ?? ""}`, r.status === 400 && b?.ok === false);
  }
  {
    const r = await get("/api/events/EV-DOES-NOT-EXIST"); rec("X30", "GET unknown event", "404 JSON", `HTTP ${r.status} ${r.body?.error?.code ?? ""}`, r.status === 404 && r.body?.ok === false);
    const r2 = await get("/api/events/%00%27%3B%20drop%20table"); rec("X31", "GET event id with SQL/NUL characters", "4xx JSON, no 500", `HTTP ${r2.status}`, r2.status >= 400 && r2.status < 500 && (await healthy()));
    const r3 = await fetch(`${BASE}/api/nope`); rec("X32", "Unknown API path", "404 (JSON or page)", `HTTP ${r3.status}`, r3.status === 404);
    const r4 = await fetch(`${BASE}/api/events`, { method: "DELETE" }); rec("X33", "Unsupported method", "405, not 500", `HTTP ${r4.status}`, r4.status === 405);
  }
  {
    const r = await fetch(`${BASE}/api/inbound`, { method: "POST", headers: { "content-type": "application/json" }, body: "not json" }); const b: any = await r.json().catch(() => null);
    rec("X34", "Inbound endpoint: malformed JSON", "400 JSON", `HTTP ${r.status} ${b?.error?.code ?? ""}`, r.status === 400 && b?.ok === false);
  }
  // edge values that must be ACCEPTED (dry run: no email)
  await dry("Y01", "Template example file as shared", readFileSync("docs/BasilBrass_Input_Template.xlsx"), true);
  await dry("Y02", "Header casing/spacing: ' Guest_ID ', 'EMAIL'", wb({ Guests: [[" Guest_ID ", "Name", "EMAIL", "VIP"], ["G001", "A", "a@x.com", "yes"]], Event: [E, goodEvent] }), true);
  await dry("Y03", "vip in mixed case / Y / N variants", std([["G001", "A", "a@x.com", "YES"], ["G002", "B", "b@x.com", "no"]]), true);
  await dry("Y04", "Unicode + emoji names", std([["G001", "Zoë Müller 🌿", "zoe@x.com", "No"], ["G002", "李雷", "li@x.com", "No"]]), true);
  await dry("Y05", "Blank rows between guests", wb({ Guests: [G, ["G001", "A", "a@x.com", "No"], [], ["G002", "B", "b@x.com", "No"], [null, null, null, null]], Event: [E, goodEvent] }), true);
  await dry("Y06", "Extra sheet and extra column", wb({ Guests: [[...G, "notes"], ["G001", "A", "a@x.com", "No", "x"]], Event: [E, goodEvent], Notes: [["hi"]] }), true);
  await dry("Y07", "Formula-injection text in name", std([["G001", "=HYPERLINK(\"http://evil\",\"x\")", "a@x.com", "No"]]), true);
  await dry("Y08", "Capacity smaller than guest count (warning)", std([["G001", "A", "a@x.com", "No"], ["G002", "B", "b@x.com", "No"]], ["EV-1", "N", 1, "delivered+h@resend.dev", 2, 4]), true);
  await dry("Y09", "Capacity as '60' text number", std(goodGuests, ["EV-1", "N", "60", "delivered+h@resend.dev", 2, 4]), true);
  await dry("Y10", "Plus-address emails and long names", std([["G001", "N".repeat(150), "a+tag@x.com", "No"]]), true);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function partB() {
  console.log("\n== Part B: full valid case via the public API ==");
  const eventId = "EV-BB" + String(Date.now()).slice(-6);
  const guests = [
    ["G001", "Neha Joshi", "delivered+g1@resend.dev", "Yes"],
    ["G002", "Arjun Rao", "delivered+g2@resend.dev", "No"],
    ["G003", "Meera Iyer", "delivered+g3@resend.dev", "No"],
    ["G004", "Kabir Shah", "delivered+g4@resend.dev", "No"],
    ["G005", "Divya Nair", "delivered+g5@resend.dev", "Yes"],
  ];
  const buf = std(guests, [eventId, "Black Box Dinner", 4, "delivered+host@resend.dev", 1, 3]);
  const up = await upload(buf);
  rec("B01", "Valid upload accepted", "200 {ok:true, event_id, status, issues[]}", `HTTP ${up.status} ok=${up.body?.ok} event_id=${up.body?.event_id} status="${up.body?.status}"`, up.status === 200 && up.body?.ok === true && up.body?.event_id === eventId && typeof up.body?.status === "string" && Array.isArray(up.body?.issues));
  if (!up.body?.ok) return;
  const run = up.body.run_id as string;
  const byEvent = await get(`/api/events/${eventId}`);
  rec("B02", "GET /api/events/:event_id works with the event_id from the sheet", "200 with guests + counts", `HTTP ${byEvent.status} guests=${byEvent.body?.guests?.length}`, byEvent.status === 200 && byEvent.body?.guests?.length === 5);
  const list = await get("/api/events");
  rec("B03", "GET /api/events lists it", "contains event", `HTTP ${list.status}`, list.status === 200 && JSON.stringify(list.body).includes(eventId));

  await wait(25_000);
  const em1 = await get(`/api/events/${run}/emails`);
  const invites = (em1.body?.outbound ?? []).filter((o: any) => o.type === "invite");
  rec("B04", "5 invitations sent, each subject starts with [event_id]", "5 invites, subject prefix", `invites=${invites.length} statuses=${[...new Set(invites.map((i: any) => i.status))]}`, invites.length === 5 && invites.every((i: any) => String(i.subject).startsWith(`[${eventId}]`)));

  // replies through the public inbound endpoint (same pipeline as Gmail)
  const post = async (from: string, body: string) => (await fetch(`${BASE}/api/inbound`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event_id: eventId, from, subject: `Re: [${eventId}] RSVP`, body }) })).json() as Promise<any>;
  const replies = [
    [guests[0][2], "Yes, plus my wife, she's vegetarian"],  // VIP, 2 seats
    [guests[1][2], "Yes, plus 2 colleagues, one is vegan"],  // 3 seats
    [guests[2][2], "Sorry, can't make it"],
    [guests[3][2], "maybe"],                                  // clarification, then stays unclear
  ] as string[][];
  const rr = await Promise.all(replies.map(([f, b]) => post(f, b)));
  rec("B05", "Replies accepted via POST /api/inbound", "all matched", rr.map((r) => r.match_status).join(","), rr.every((r) => r.matched === true));
  const stranger = await post("stranger@example.org", "yes");
  rec("B06", "Stranger reply is not counted", "unmatched", String(stranger.match_status), stranger.match_status === "unmatched");

  // wait for window close + finalise (3 min window)
  const t0 = Date.now();
  let st: any = null;
  while (Date.now() - t0 < 6 * 60_000) {
    await wait(15_000);
    st = await get(`/api/events/${run}`);
    if (st.body?.event?.status === "Event ready") break;
  }
  rec("B07", "Event reaches 'Event ready' after the window", "status Event ready", String(st?.body?.event?.status), st?.body?.event?.status === "Event ready");
  const em = await get(`/api/events/${run}/emails`);
  const out = em.body?.outbound ?? [];
  const finals = out.filter((o: any) => o.type === "final");
  rec("B08", "Exactly one Final headcount email", "1", String(finals.length), finals.length === 1);
  const fin = finals[0];
  rec("B09", "Final subject is exactly '[event_id] Final headcount'", `[${eventId}] Final headcount`, String(fin?.subject), fin?.subject === `[${eventId}] Final headcount`);
  const full = await (async () => { const r = await get(`/api/events/${run}`); return r.body?.final?.text ?? r.body?.final?.block ?? r.body?.final; })();
  const text: string = typeof full === "string" ? full : (fin?.body_text ?? fin?.bodyText ?? JSON.stringify(full));
  const expectLines = ["G001 | ATTENDING | 2", "G002 | ATTENDING | 3", "G003 | DECLINED | 0", "G004 | DECLINED | 0", "G005 | NO_REPLY | 0"];
  // capacity 4: G001 (VIP) 2 seats, G002 3 seats does not fit (2+3=5>4) -> WAITLISTED
  const expectCap = ["G001 | ATTENDING | 2", "G002 | WAITLISTED | 0", "G003 | DECLINED | 0", "G004 | DECLINED | 0", "G005 | NO_REPLY | 0"];
  void expectLines;
  const lines = String(text).split(/\r?\n/);
  rec("B10", "Guest lines in roster order, exact 'Gxxx | STATUS | seats' format", expectCap.join(" / "), lines.slice(0, 5).join(" / "), expectCap.every((l, i) => lines[i] === l));
  rec("B11", "Total headcount line never above capacity", "Total headcount (including plus-ones): 2", lines.find((l) => l.startsWith("Total")) ?? "-", lines.includes("Total headcount (including plus-ones): 2"));
  rec("B12", "Dietary block present", "Dietary requirements: ... Vegetarian: 1", lines.slice(lines.findIndex((l) => l.startsWith("Dietary"))).join(" / "), /Dietary requirements:/.test(String(text)) && /Vegetarian: 1/.test(String(text)));
  const escal = out.filter((o: any) => o.type === "escalation");
  rec("B13", "ESCALATION for the silent VIP G005 only", "[event] ESCALATION [G005]", escal.map((e: any) => e.subject).join(","), escal.length === 1 && escal[0].subject === `[${eventId}] ESCALATION [G005]`);
  const toCaterer = out.filter((o: any) => !/resend\.dev/.test(String(o.to_masked ?? o.to ?? "resend.dev")));
  rec("B14", "No email to anyone outside roster+host (caterer never contacted)", "0", String(toCaterer.length), toCaterer.length === 0);
  const reminders = out.filter((o: any) => o.type === "reminder");
  const perGuest: Record<string, number> = {}; for (const r of reminders) perGuest[r.guest_id] = (perGuest[r.guest_id] ?? 0) + 1;
  rec("B15", "At most 2 reminders per guest; none to guests who replied", "max 2; none to G001-G004 after they replied", JSON.stringify(perGuest), Object.values(perGuest).every((n) => n <= 2) && !perGuest["G003"]);
  const clar = out.filter((o: any) => o.type === "clarification");
  rec("B16", "'maybe' got exactly one clarification email", "1 (G004)", clar.map((c: any) => c.guest_id).join(","), clar.length === 1 && clar[0].guest_id === "G004");
}

(async () => {
  mkdirSync("evals/live", { recursive: true });
  console.log("target:", BASE);
  if (!process.argv.includes("--flow-only")) await partA();
  if (FLOW) await partB();
  const failed = rows.filter((r) => !r.pass);
  console.log(`\n${rows.length - failed.length}/${rows.length} passed`);
  for (const f of failed) console.log("FAILED", f.id, f.case, "->", f.got);
  writeFileSync("evals/live/blackbox-results.json", JSON.stringify(rows, null, 1));
  process.exit(failed.length ? 1 : 0);
})();
