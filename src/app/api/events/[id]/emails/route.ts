import { after } from "next/server";
import { maybeTick } from "@/services/tick";
import { json, errorBody, safe } from "@/lib/http";
import { getEventEmails } from "@/services/queries";

export const GET = safe(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  after(() => maybeTick());
  const d = await getEventEmails(decodeURIComponent(id));
  if (!d) return json(errorBody("EVENT_NOT_FOUND", `No event found for "${id}".`), 404);
  return json({ ok: true, ...d });
});
