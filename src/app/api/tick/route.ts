import { errorBody, json, limited, safe } from "@/lib/http";
import { runTick } from "@/services/tick";

export const maxDuration = 60;

/**
 * Idempotent scheduler entry point. Authorised callers (cron) send `Authorization: Bearer $CRON_SECRET`.
 * Unauthenticated callers (the dashboard polling) are allowed but rate limited: a tick only does work that is due anyway.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? req.headers.get("x-cron-secret") ?? "";
  const privileged = Boolean(secret) && (auth === `Bearer ${secret}` || auth === secret);
  if (!privileged && limited(req, "tick", 20)) return json(errorBody("RATE_LIMITED", "Tick requests are rate limited. Wait a few seconds."), 429);
  const r = await runTick();
  return json({ ...r, privileged });
}
export const POST = safe(handle);
export const GET = safe(handle);
