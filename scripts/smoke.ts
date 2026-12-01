import { config } from "dotenv";
config({ path: ".env.test", quiet: true });
process.env.MAIL_PROVIDER = "capture";
delete process.env.RESEND_API_KEY;
delete process.env.GEMINI_API_KEY;

async function main() {
  const { Sim, makeGuests, cleanupAllEvalData } = await import("../src/evals/harness");
  await cleanupAllEvalData();
  const sim = new Sim(new Date("2026-12-10T10:00:00Z"), "EV-T1");
  const g = makeGuests(6, [3]); // G004 is VIP and stays silent
  const up = await sim.upload(g, { venue_capacity: 3 });
  console.log("upload", up.ok, up.status, up.issues.map((i) => i.code));
  console.log("tick0", JSON.stringify(await sim.tick(0)));
  await sim.reply(g[0], "Yes, plus my wife, she's vegetarian", 5);
  await sim.reply(g[1], "Yes I'll be there", 6);
  await sim.reply(g[2], "Sorry can't make it", 7);
  await sim.reply(g[4], "maybe, let me check", 8);
  await sim.reply(g[5], "yes, 2 colleagues", 9);
  console.log("tick5", JSON.stringify(await sim.tick(10)));
  console.log("tick16", JSON.stringify(await sim.tick(16)));
  console.log("tick31", JSON.stringify(await sim.tick(31)));
  console.log("tick46", JSON.stringify(await sim.tick(46)));
  console.log("tick47", JSON.stringify(await sim.tick(47)));
  const em = await sim.emails();
  for (const e of em) console.log(e.id, e.type.padEnd(13), (e.guestId ?? "HOST").padEnd(5), e.status.padEnd(9), e.subject);
  const fin = em.find((e) => e.type === "final");
  console.log("\n--- FINAL ---\n" + fin?.bodyText);
  console.log("status:", (await sim.event()).status);
  await sim.cleanup();
}
main().catch((e) => { console.error(e); process.exit(1); });
