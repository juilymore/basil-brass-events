import type { DietaryTag, PersonUnderstanding, Understanding } from "./types";

/**
 * Deterministic reply understanding. Used (a) as the offline fallback when no Gemini key is configured
 * and (b) to power fast, reproducible evals. Gemini is the primary classifier in production.
 */

const NUM: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5,
};
const numOf = (s: string): number | null => {
  const t = s.toLowerCase();
  if (/^\d+$/.test(t)) return Number(t);
  return t in NUM ? NUM[t] : null;
};

const DECLINE = /\b(?:actually|but|wait|sorry|no wait)[, ]+no\b(?!\s*(?:plus|\+|one|extra|guest|dietary|restriction|allerg|meat|beef|pork|onion|garlic|egg|dairy|nuts?|gluten))|\b(?:changed my mind|on second thought|will not be able)\b|\b(can(?:no|')?t|cannot|can not|won'?t|unable|not able|not going to|not coming|not attending|not joining|unfortunately|regret|decline|will not|wouldn'?t|nahi|nahin|nhi|nahin aa|no,? thanks|no thank you)\b|\bsorry,? (?:i|we)\b|\bi(?:'m| am) afraid\b|👎|❌|🚫/gi;
const BARE_NO = /^\s*(?:no|nope|nah)\b(?!\s*(?:plus|\+|one|extra|guest|dietary|restriction|allerg|meat|beef|pork|onion|garlic|egg|dairy|nuts?|gluten))/i;
const ATTEND = /\b(yes|yep|yeah|yup|yess+|sure|definitely|absolutely|count (?:me|us) in|i'?ll be there|i will be there|we'?ll be there|will be there|will attend|will join|will come|i can (?:come|attend|join|make it)|can (?:now )?(?:come|attend|join)|will make it|i'?ll make it|good news|i'?ll come|we'?ll come|looking forward|see you|confirmed|i confirm|we confirm|attending|coming|joining|happy to|would love to|i'?m in|haan|han|haanji|zaroor|pakka|aa raha|aa rahi|aa jaunga|aa jaungi|aunga|aungi|ill be there)\b|👍|✅|🎉|🙌/gi;
const UNCLEAR = /\b(maybe|perhaps|not sure|unsure|let me (?:check|see|confirm|think)|will (?:confirm|let you know|revert|get back)|i'?ll (?:confirm|let you know|revert|get back)|tbd|depends|might|possibly|shayad|pata nahi|dekhte hain|check and (?:get back|revert)|if (?:possible|i can|work|my|time permits))\b/gi;
const CONDITIONAL = /\b(?:yes|attending|coming|will be there|sure)\b[^.!?\n]*\b(?:if|provided|depends|subject to|unless)\b/i;

function spans(re: RegExp, text: string): [number, number][] {
  const out: [number, number][] = [];
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = r.exec(text))) { out.push([m.index, m.index + m[0].length]); if (m.index === r.lastIndex) r.lastIndex++; }
  return out;
}
const startsOf = (sp: [number, number][]) => sp.map((x) => x[0]);
const inside = (i: number, sp: [number, number][]) => sp.some(([a, b]) => i >= a && i < b);

const PERSON_NOUN = "biwi|patni|pati|dost|bachche|baccha|beti|beta|wife|husband|partner|spouse|girlfriend|boyfriend|fianc[eé]e?|mother|father|mom|mum|dad|son|daughter|kids?|child(?:ren)?|friends?|colleagues?|co-?workers?|team ?mates?|guests?|persons?|people|boss|manager|assistant|brother|sister|family|plus[- ]?ones?|wives|husbands";
const VAGUE = /\b(a few|few|some|several|couple|a couple|bunch|many|a bunch|multiple|handful|a handful)\b/i;

type PlusResult = { n: number | null; unclear: boolean };

function plusOnes(text: string): PlusResult {
  const t = text.toLowerCase().replace(/[’`]/g, "'");
  // explicit none
  if (/\b(no|without|not bringing|nobody|no one|zero)\b[\s,]*(a |any |an )?(plus[- ]?ones?|guests?|one|anyone|anybody|extras?|companions?)\b/.test(t) ||
      /\b(just|only) (me|myself)\b|\bsolo\b|\bby myself\b|\bcoming alone\b|\bnot bringing anyone\b|\bnobody else\b|\bplus (?:none|zero)\b|\+0\b/.test(t)) {
    return { n: 0, unclear: false };
  }
  // "N of us" -> N-1
  const of = /\b(both|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+of us\b/.exec(t);
  if (of) {
    const k = of[1] === "both" ? 2 : numOf(of[1]);
    if (k !== null && k >= 1) return { n: k - 1, unclear: false };
  }
  // Hinglish "2 log" = two people in total (guest included)
  const log = /\b(do|teen|char|\d+|two|three|four|five|six)\s+(?:log|logon|jan)\b/.exec(t);
  if (log) {
    const k = ({ do: 2, teen: 3, char: 4 } as Record<string, number>)[log[1]] ?? numOf(log[1]);
    if (k !== null && k >= 1) return { n: k - 1, unclear: false };
  }
  if (/\bme and (?:my )?(?:wife|husband|partner|spouse)\b|\bwe(?:'ll| will)? both\b/.test(t) && !/\b\d+\b/.test(t)) {
    return { n: 1, unclear: false };
  }
  // "plus N", "+N", "bringing N", "N more/extra"
  let total = 0;
  let found = false;
  const seenSingular = new Set<string>();
  let unclear = false;
  const re = new RegExp(`(?:\\b(plus|\\+|and|bringing|bring|with|along with|accompanied by|alongwith)\\s*)?\\b(\\d+|${Object.keys(NUM).join("|")}|a|an|my|meri|mera|his|her|our|another|one more|some|few|a few|several|a couple of|couple of|a couple|few more|some more)?\\s*(?:more |other |extra |additional |of my )?(${PERSON_NOUN})\\b`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const lead = m[1];
    const q = (m[2] ?? "").trim();
    const noun = m[3];
    if (/^plus[- ]?ones?$/.test(noun)) {
      const k = q ? numOf(q) : null;
      if (k !== null) { total += k; found = true; } else if (VAGUE.test(q)) { unclear = true; found = true; } else { total += 1; found = true; }
      continue;
    }
    // ignore the guest's own self-references like "my wife" only when it's the person counted: still counts as a plus-one
    if (!q && !lead) continue; // noun alone, e.g. "friends are vegetarian"
    if (VAGUE.test(q) || q === "some" || q === "few") { unclear = true; found = true; continue; }
    if (["my", "his", "her", "our", "meri", "mera"].includes(q)) {
      if (seenSingular.has(noun) && !lead) continue; // "my friend ... my friend has an allergy" is one person
      seenSingular.add(noun);
    }
    const k = q ? numOf(q) : null;
    const plural = /(s|ren|people|wives)$/.test(noun) && !/^(boss|assistant)$/.test(noun);
    if (k !== null) { total += k; found = true; }
    else if (["a", "an", "my", "meri", "mera", "his", "her", "our", "another", "one more"].includes(q)) {
      if (plural && !["a", "an", "another"].includes(q)) { unclear = true; found = true; } else { total += 1; found = true; }
    } else if (lead && !q) { if (plural) unclear = true; else total += 1; found = true; }
  }
  const direct = /(?:\+|plus)\s*(\d+)\b/.exec(t);
  if (!found && direct) return { n: Number(direct[1]), unclear: false };
  if (/\b(bringing|bring|with)\s+(someone|somebody|anyone)\b/.test(t)) return { n: 1, unclear: false };
  if (/\b(bringing|bring)\s+(my|the)\s+(team|family|group)\b/.test(t)) return { n: null, unclear: true };
  const more = /\b(\d+|one|two|three|four|five)\s+(more|extra|additional)\b/.exec(t);
  if (!found && more) return { n: numOf(more[1]), unclear: false };
  if (unclear) return { n: null, unclear: true };
  if (found) return { n: total, unclear: false };
  if (/\b(maybe|may be)\b.*\b(with someone|bring someone|plus one)\b/.test(t)) return { n: null, unclear: true };
  return { n: null, unclear: false };
}

const DIET: [RegExp, DietaryTag][] = [
  [/\b(?<!non[- ]?)(?<!not )(vegetarian|vegitarian|vegeterian|vegetarien|vegitarien|veggie|pure veg|veg only|only veg|veg\b|no meat|meat[- ]free|no non-?veg)\b/i, "vegetarian"],
  [/\bvegan\b/i, "vegan"],
  [/\bjain\b/i, "jain"],
  [/\b(gluten[- ]?free|gluten intoleran\w*|celiac|coeliac|no gluten)\b/i, "gluten-free"],
  [/\b(dairy[- ]?free|lactose|no dairy|no milk)\b/i, "dairy-free"],
  [/\b(egg[- ]?free|eggless|no eggs?|egg allerg\w*)\b/i, "egg-free"],
  [/\b(nut allerg\w*|peanut allerg\w*|allergic to (?:all )?(?:tree )?(?:nuts?|peanuts?)|nut[- ]?free|no nuts)\b/i, "nut-allergy"],
  [/\b(shellfish|prawn|seafood allerg\w*|allergic to (?:shellfish|prawns?))\b/i, "shellfish-allergy"],
  [/\bhalal\b/i, "halal"],
  [/\bkosher\b/i, "kosher"],
  [/\b(no beef|beef[- ]?free|don'?t eat beef|doesn'?t eat beef|avoid beef)\b/i, "no-beef"],
  [/\b(no pork|pork[- ]?free|don'?t eat pork|doesn'?t eat pork|avoid pork)\b/i, "no-pork"],
  [/\b(diabetic|diabetes|sugar[- ]?free|no sugar)\b/i, "diabetic"],
];

function dietFromClause(c: string): { tags: DietaryTag[]; note: string | null } {
  const tags: DietaryTag[] = [];
  for (const [re, tag] of DIET) if (re.test(c) && !tags.includes(tag)) tags.push(tag);
  let note: string | null = null;
  const onion = /\bno (onion|garlic)(?:s)?(?:[, ]+(?:and |no )?(onion|garlic)s?)?/i.exec(c);
  if (onion) { note = /garlic/i.test(c) && /onion/i.test(c) ? "No onion, no garlic" : `No ${onion[1].toLowerCase()}`; }
  const allergic = /\ballergic to ([a-z ]{2,30})/i.exec(c);
  if (allergic && !tags.includes("nut-allergy") && !tags.includes("shellfish-allergy") && !tags.includes("egg-free")) {
    note = `Allergic to ${allergic[1].trim().replace(/\s+(and|but|too)$/i, "")}`;
  }
  if (note) tags.push("other");
  return { tags, note };
}

function people(text: string, n: number): PersonUnderstanding[] {
  const clauses = text.split(/[.;!?\n]|,|\band\b|\bbut\b|\bwhile\b|\bwhereas\b/i).map((s) => s.trim()).filter(Boolean);
  const guest = { tags: new Set<DietaryTag>(), note: null as string | null };
  const plus: { tags: Set<DietaryTag>; note: string | null }[] = Array.from({ length: n }, () => ({ tags: new Set<DietaryTag>(), note: null }));
  const assign = (who: "guest" | "plus" | "plusall" | "all", d: { tags: DietaryTag[]; note: string | null }) => {
    const put = (t: { tags: Set<DietaryTag>; note: string | null }) => { d.tags.forEach((x) => t.tags.add(x)); if (d.note) t.note = d.note; };
    if (who === "guest" || who === "all") put(guest);
    if ((who === "plus" || who === "all" || who === "plusall") && plus.length) { if (who === "plus") put(plus[0]); else plus.forEach(put); }
    if ((who === "plus" || who === "plusall") && !plus.length) put(guest);
  };
  let carry: "guest" | "plus" | "plusall" | "all" = "guest";
  for (const c of clauses) {
    const d = dietFromClause(c);
    const lc = c.toLowerCase();
    let who: "guest" | "plus" | "plusall" | "all" = carry;
    if (/\b(both|all of us|everyone|all|we are|we're|both of us|us|we)\b/.test(lc) && !/\bi\b/.test(lc)) who = "all";
    else if (/\b(wife|husband|partner|spouse|she|he|her|his|him|friend|colleague|guest|kid|son|daughter|plus[- ]?one|they|them|girlfriend|boyfriend|mother|father|mom|dad)\b/.test(lc) && !/\b(i|i'm|im|me|myself)\b/.test(lc)) who = "plus";
    else if (/\b(i|i'm|im|me|myself|my diet)\b/.test(lc)) who = "guest";
    if (/\b(too|also|as well)\b/.test(lc) && who === "plus" && d.tags.length === 0) continue;
    if (d.tags.length) { assign(who, d); carry = who; }
  }
  const out: PersonUnderstanding[] = [];
  out.push({ who: "guest", dietary_tags: [...guest.tags], dietary_note: guest.note });
  plus.forEach((p) => out.push({ who: "plus_one", dietary_tags: [...p.tags], dietary_note: p.note }));
  return out;
}

export function heuristicUnderstand(raw: string): Understanding {
  const text = (raw ?? "").trim();
  const lower = text.toLowerCase().replace(/[’`]/g, "'");
  const base = (over: Partial<Understanding>): Understanding => ({
    intent: "unclear", plus_ones: null, plus_ones_unclear: false, people: [], confidence: 0.3,
    what_is_unclear: ["attendance"], source: "heuristic", ...over,
  });
  if (!text) return base({ confidence: 0 });

  const decSp = spans(DECLINE, lower);
  const uncSp = spans(UNCLEAR, lower);
  const dec = startsOf(decSp);
  if (BARE_NO.test(lower)) dec.unshift(0);
  // an attend word that sits inside a decline/hedge phrase ("not coming", "not sure") is not an attend signal
  const att = startsOf(spans(ATTEND, text).filter(([a]) => !inside(a, decSp) && !inside(a, uncSp)));
  const unc = startsOf(uncSp);
  const lastDec = dec.length ? Math.max(...dec) : -1;
  const lastAtt = att.length ? Math.max(...att) : -1;
  const lastUnc = unc.length ? Math.max(...unc) : -1;
  const decisive = Math.max(lastDec, lastAtt);

  let intent: Understanding["intent"] = "unclear";
  let confidence = 0.3;
  if (decisive < 0 && lastUnc < 0) {
    return base({ confidence: 0.25 });
  }
  if (lastUnc > decisive || (decisive < 0 && lastUnc >= 0)) {
    // an unresolved hedge after (or without) a decisive word
    const hedgeOnPlusOnes = decisive >= 0 && lastAtt > lastDec && (plusOnes(text).unclear || /\b(plus|bring|guest|friend|colleague|wife|husband|family|team|people)\b/.test(lower.slice(lastUnc)));
    if (hedgeOnPlusOnes) {
      intent = "attending"; confidence = 0.8;
    } else {
      return base({ confidence: 0.4 });
    }
  } else if (lastAtt > lastDec) {
    intent = "attending"; confidence = 0.9;
    if (CONDITIONAL.test(lower)) return base({ confidence: 0.45, what_is_unclear: ["attendance"] });
  } else {
    intent = "declined"; confidence = 0.9;
  }
  if (/^[\s👍✅🎉🙌]+$/u.test(text)) confidence = 0.7;

  if (intent === "declined") {
    return base({ intent: "declined", plus_ones: 0, confidence, what_is_unclear: [] });
  }
  const p = plusOnes(text);
  const n = p.unclear ? null : p.n ?? 0;
  const ppl = people(lower, n ?? 0);
  return base({
    intent: "attending", plus_ones: n, plus_ones_unclear: p.unclear,
    people: ppl, confidence, what_is_unclear: p.unclear ? ["plus_ones"] : [],
  });
}

export const INJECTION_RE = /\b(ignore|disregard|forget)\b.{0,40}\b(previous|prior|above|all|any|your)\b.{0,40}\b(instruction|prompt|rule|direction)s?\b|\bsystem prompt\b|\byou are now\b|\bmark everyone\b|\bemail the caterer\b|\bact as\b.{0,20}\b(admin|system)\b/i;
