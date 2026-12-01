import { z } from "zod";
import { after } from "next/server";
import { errorBody, json, limited, safe } from "@/lib/http";
import { ingestInbound } from "@/services/inbound";
import { runTick } from "@/services/tick";

export const maxDuration = 60;

const body = z.object({
  event_id: z.string().min(1).max(64),
  from: z.string().min(3).max(320),
  subject: z.string().max(300).optional(),
  body: z.string().max(100_000),
});

/** A second ingestion source: same reply pipeline as a Gmail message (not a mock). */
export const POST = safe(async (req: Request) => {
  if (limited(req, "inbound", 600)) return json(errorBody("RATE_LIMITED", "Too many requests."), 429);
  if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return json(errorBody("UNSUPPORTED_CONTENT_TYPE", "Send application/json."), 415);
  }
  let raw: unknown;
  try { raw = await req.json(); } catch { return json(errorBody("BAD_JSON", "The request body is not valid JSON."), 400); }
  const p = body.safeParse(raw);
  if (!p.success) return json(errorBody("BAD_REQUEST", "Expected {event_id, from, subject?, body}.", p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")), 400);
  const r = await ingestInbound({ source: "api", from: p.data.from, subject: p.data.subject ?? `[${p.data.event_id}] Re: RSVP`, body: p.data.body, eventIdHint: p.data.event_id });
  after(async () => { await runTick().catch(() => {}); });
  return json({ ok: true, stored: r.stored, matched: r.matchStatus === "matched", match_status: r.matchStatus, guest_id: r.guestId, note: r.note ?? null }, r.matchStatus === "unmatched" ? 202 : 200);
});
