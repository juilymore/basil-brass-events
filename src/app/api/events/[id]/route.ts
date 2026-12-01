import { json, errorBody, safe } from "@/lib/http";
import { getEventDetail } from "@/services/queries";

export const GET = safe(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const d = await getEventDetail(decodeURIComponent(id));
  if (!d) return json(errorBody("EVENT_NOT_FOUND", `No event found for "${id}".`, "Use a run_id or event_id from GET /api/events."), 404);
  return json({ ok: true, ...d });
});
