import type { FinalStatus } from "./types";

export type FinalLine = { guestId: string; status: FinalStatus; seats: number };
export type DietaryCount = { label: string; count: number };

const LABELS: Record<string, string> = {
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  jain: "Jain",
  "gluten-free": "Gluten-free",
  "dairy-free": "Dairy-free",
  "egg-free": "Egg-free",
  "nut-allergy": "Nut allergy",
  "shellfish-allergy": "Shellfish allergy",
  halal: "Halal",
  kosher: "Kosher",
  "no-beef": "No beef",
  "no-pork": "No pork",
  diabetic: "Diabetic",
};

export const dietaryLabel = (tag: string, note?: string | null) => {
  if (tag === "other") {
    const n = (note ?? "").replace(/\s+/g, " ").trim();
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : "Other";
  }
  return LABELS[tag] ?? tag;
};

export function countDietary(people: { dietaryTags: string[]; dietaryNote: string | null }[]): DietaryCount[] {
  const m = new Map<string, number>();
  for (const p of people) {
    const seen = new Set<string>();
    for (const t of p.dietaryTags) {
      const label = dietaryLabel(t, p.dietaryNote);
      if (seen.has(label)) continue; // a person counts once per requirement
      seen.add(label);
      m.set(label, (m.get(label) ?? 0) + 1);
    }
  }
  return [...m.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const totalHeadcount = (lines: FinalLine[]) => lines.reduce((s, l) => s + l.seats, 0);

/** Plain-text body of the "Final headcount" email. Exact format per brief section 10. */
export function buildFinalText(lines: FinalLine[], dietary: DietaryCount[]): string {
  const rows = lines.map((l) => `${l.guestId} | ${l.status} | ${l.seats}`);
  const diet = dietary.length ? dietary.map((d) => `${d.label}: ${d.count}`) : ["None"];
  return [
    ...rows,
    "",
    `Total headcount (including plus-ones): ${totalHeadcount(lines)}`,
    "",
    "Dietary requirements:",
    ...diet,
  ].join("\n");
}

/** Parse a final email body back into lines/total/dietary (used by evals). */
export function parseFinalText(text: string) {
  const lines: FinalLine[] = [];
  let total: number | null = null;
  const dietary: DietaryCount[] = [];
  let inDiet = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m = /^(.+?) \| (ATTENDING|DECLINED|WAITLISTED|NO_REPLY) \| (\d+)$/.exec(line);
    if (m) { lines.push({ guestId: m[1], status: m[2] as FinalStatus, seats: Number(m[3]) }); continue; }
    m = /^Total headcount \(including plus-ones\): (\d+)$/.exec(line);
    if (m) { total = Number(m[1]); continue; }
    if (line === "Dietary requirements:") { inDiet = true; continue; }
    if (inDiet && line && line !== "None") {
      const d = /^(.+): (\d+)$/.exec(line);
      if (d) dietary.push({ label: d[1], count: Number(d[2]) });
    }
  }
  return { lines, total, dietary };
}
