import { config } from "dotenv";
config({ path: ".env.test", quiet: true });
// The eval must never reach a real inbox, whatever is in the environment.
process.env.MAIL_PROVIDER = "capture";
delete process.env.RESEND_API_KEY;
if (!process.env.EVAL_USE_GEMINI) delete process.env.GEMINI_API_KEY;

async function main() {
  const args = process.argv.slice(2);
  const suiteArg = args.find((a) => a.startsWith("--suite="))?.split("=")[1];
  const gate = args.includes("--gate");
  const { runEvals, PURE_SUITES, DB_SUITES } = await import("../src/evals/runner");
  const { cleanupAllEvalData } = await import("../src/evals/harness");
  const suites = suiteArg === "pure" ? [...PURE_SUITES] : suiteArg === "db" ? [...DB_SUITES] : suiteArg ? suiteArg.split(",") : [...PURE_SUITES, ...DB_SUITES];
  const needsDb = suites.some((s) => (DB_SUITES as readonly string[]).includes(s));
  if (needsDb) await cleanupAllEvalData();
  const started = Date.now();
  const { results, summary } = await runEvals({
    suites,
    llm: Boolean(process.env.EVAL_USE_GEMINI),
    only: args.find((a) => a.startsWith("--only="))?.split("=")[1]?.split(","),
    onProgress: (r) => process.stdout.write(`${r.pass ? "PASS" : "FAIL"} ${r.id.padEnd(7)} ${r.severity.padEnd(8)} ${r.title}${r.pass ? "" : "\n       -> " + (r.detail ?? "")}\n`),
  });
  if (needsDb) await cleanupAllEvalData();
  console.log("\n==== SUMMARY ====");
  console.log(`cases: ${summary.total}  passed: ${summary.passed}  failed: ${summary.failed}  (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  for (const [k, v] of Object.entries(summary.bySeverity)) console.log(`${k.padEnd(9)} ${v.passed}/${v.total}  ${(v.rate * 100).toFixed(1)}%`);
  console.log("kill criteria:", Object.entries(summary.kill).map(([k, v]) => `${k}=${v.status}`).join(" "));
  console.log("gate:", summary.gate.ok ? "GREEN" : "RED - " + summary.gate.reasons.join("; "));
  const publish = process.env.PUBLISH_DATABASE_URL;
  if (publish && !args.includes("--no-publish")) {
    process.env.DATABASE_URL = publish;
    const { getDb } = await import("../src/db/client");
    const { evalRuns } = await import("../src/db/schema");
    await getDb().insert(evalRuns).values({ summary: { ...summary, suites, llm: Boolean(process.env.EVAL_USE_GEMINI), ran_at: new Date().toISOString() }, results });
    console.log("published results to the dashboard database");
  }
  if (gate && !summary.gate.ok) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
