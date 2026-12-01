import { json, errorBody, safe } from "@/lib/http";
import { ackEscalation, resolveEvent } from "@/services/queries";

/** Host acknowledgement of an escalation. Never changes the headcount. */
export const POST = safe(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ev = await resolveEvent(decodeURIComponent(id));
  if (!ev) return json(errorBody("EVENT_NOT_FOUND", `No event found for "${id}".`), 404);
  let body: { guest_id?: string; acked?: boolean } = {};
  try { body = await req.json(); } catch { /* handled below */ }
  if (!body.guest_id) return json(errorBody("BAD_REQUEST", "guest_id is required."), 400);
  await ackEscalation(ev.id, body.guest_id, body.acked !== false);
  return json({ ok: true });
});
