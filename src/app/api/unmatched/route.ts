import { json, safe } from "@/lib/http";
import { getUnmatched } from "@/services/queries";

export const GET = safe(async () => json({ ok: true, unmatched: await getUnmatched() }));
