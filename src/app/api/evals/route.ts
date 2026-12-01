import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { evalRuns } from "@/db/schema";
import { errorBody, json, limited, safe } from "@/lib/http";
import { PURE_SUITES, runEvals } from "@/evals/runner";

export const maxDuration = 60;

/** Latest published run (full DB-backed suites are published from CI / a developer machine). */
export const GET = safe(async () => {
  const rows = await getDb().select().from(evalRuns).orderBy(desc(evalRuns.id)).limit(20);
  const latest = rows[0] ?? null;
  const latestFull = rows.find((r) => ((r.summary as { suites?: string[] }).suites ?? []).includes("timeline")) ?? null;
  return json({
    ok: true,
    latest: latest && { id: latest.id, at: latest.at, summary: latest.summary, results: latest.results },
    latest_full: latestFull && latestFull.id !== latest?.id ? { id: latestFull.id, at: latestFull.at, summary: latestFull.summary } : null,
  });
});

/** Runs the pure (no-database) suites in-process, deterministic heuristics only: validation, replies, allocation, email formats. */
export const POST = safe(async (req: Request) => {
  if (limited(req, "evals", 6)) return json(errorBody("RATE_LIMITED", "Evals were just run. Wait a minute."), 429);
  const { results, summary } = await runEvals({ suites: [...PURE_SUITES] });
  const row = await getDb().insert(evalRuns).values({ summary: { ...summary, suites: [...PURE_SUITES], llm: false, ran_at: new Date().toISOString(), trigger: "dashboard" }, results }).returning({ id: evalRuns.id });
  return json({ ok: true, id: row[0].id, summary });
});
