import { json, errorBody, safe } from "@/lib/http";
import { guestThread } from "@/services/queries";

export const GET = safe(async (_req: Request, ctx: { params: Promise<{ id: string; gid: string }> }) => {
  const { id, gid } = await ctx.params;
  const d = await guestThread(decodeURIComponent(id), decodeURIComponent(gid));
  if (!d) return json(errorBody("EVENT_NOT_FOUND", `No event found for "${id}".`), 404);
  return json({ ok: true, ...d });
});
