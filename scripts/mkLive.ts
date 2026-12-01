import { writeFileSync, mkdirSync } from "node:fs";
import { makeWorkbook } from "../src/evals/harness";

// Live end-to-end roster: every guest is a +alias of one real mailbox so replies can be sent for real.
const inbox = process.argv[2];
if (!inbox?.includes("@")) throw new Error("usage: tsx scripts/mkLive.ts <mailbox> [eventId] [capacity] [gap] [window]");
const [local, domain] = inbox.split("@");
const eventId = process.argv[3] ?? "EV-LIVE2";
const capacity = Number(process.argv[4] ?? 20);
const gap = Number(process.argv[5] ?? 3);
const win = Number(process.argv[6] ?? 14);

const names = [
  ["Aarav Mehta", "Yes"], ["Bhavna Rao", "Yes"], ["Chitra Nair", "Yes"], ["Dev Kapoor", "Yes"],
  ["Esha Iyer", "No"], ["Farhan Qureshi", "No"], ["Gita Menon", "No"], ["Harsh Patel", "No"], ["Isha Verma", "No"],
  ["Jay Shah", "No"], ["Kiran Das", "No"], ["Lata Joshi", "No"], ["Manav Singh", "No"], ["Nisha Bose", "No"],
  ["Omar Sheikh", "No"], ["Pooja Reddy", "No"], ["Qasim Ali", "No"], ["Riya Sen", "No"], ["Sameer Khan", "No"],
  ["Tara Pillai", "No"], ["Uday Bhat", "No"], ["Vani Gupta", "No"],
];
const nGuests = Number(process.argv[7] ?? names.length);
const guests = names.slice(0, nGuests).map(([name, vip], i) => ({
  guest_id: `G${String(i + 1).padStart(3, "0")}`, name, email: `${local}+t${String(i + 1).padStart(2, "0")}@${domain}`, vip,
}));
const event = { event_id: eventId, event_name: "Basil & Brass Harvest Dinner", venue_capacity: capacity, host_email: inbox, reminder_gap_minutes: gap, rsvp_window_minutes: win };
mkdirSync("evals/live", { recursive: true });
writeFileSync(process.argv[8] ?? "evals/live/BasilBrass_LiveScenarios.xlsx", makeWorkbook({ guests, event }));
console.log("wrote evals/live/BasilBrass_LiveScenarios.xlsx", guests.length, "guests");
