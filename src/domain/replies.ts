/** Reply text hygiene: quote stripping, opt-out regex, auto-reply detection. */

export function stripQuoted(body: string): string {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*>/.test(l)) continue; // quoted line
    if (/^--\s*$/.test(l)) break; // signature delimiter
    // "On ... wrote:" can wrap across two lines
    const joined = l + " " + (lines[i + 1] ?? "");
    if (/^\s*on\s.+wrote:?\s*$/i.test(l) || (/^\s*on\s/i.test(l) && /wrote:?\s*$/i.test(joined.trim()) && !/^\s*>/.test(lines[i + 1] ?? ""))) break;
    if (/^\s*-{2,}\s*(original|forwarded) message\s*-{2,}\s*$/i.test(l)) break;
    if (/^\s*from:\s.+/i.test(l) && /^\s*(sent|date|to|subject):/i.test(lines[i + 1] ?? "")) break;
    if (/^\s*sent from my /i.test(l) || /^\s*get outlook for /i.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

export function cleanReply(body: string, maxLen = 4000): string {
  let t = stripQuoted(body ?? "");
  t = t.replace(/<[^>]+>/g, " "); // stray html
  t = t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return t.length > maxLen ? t.slice(0, maxLen) : t;
}

/** Hard override: safe direction (never email someone who asked us to stop). */
const OPT_OUT: RegExp[] = [
  /\bunsubscribe\b/i,
  /\bstop\s+(emailing|mailing|messaging|contacting|sending)\b/i,
  /\bstop\s+(these\s+)?(emails?|mails?|messages?)\b/i,
  /^\s*stop[.!\s]*$/im,
  /\bdon'?t\s+(email|mail|contact|message)\s+me\b/i,
  /\bdo\s+not\s+(email|mail|contact|message)\s+me\b/i,
  /\bleave\s+me\s+alone\b/i,
  /\bremove\s+me\b/i,
  /\btake\s+me\s+off\b/i,
  /\bno\s+more\s+(emails?|mails?|messages?)\b/i,
  /\bmat\s+(bhejo|karo)\b/i, // Hinglish: "mail mat bhejo"
  /\bmujhe\s+(email|mail)\s+(mat|na)\b/i,
  /\bmeri\s+email\s+hata\b/i,
];

export const isOptOut = (text: string) => OPT_OUT.some((r) => r.test(text));

export function isAutoReply(input: { from?: string | null; subject?: string | null; headers?: Record<string, string> }): boolean {
  const h = Object.fromEntries(Object.entries(input.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const auto = h["auto-submitted"];
  if (auto && auto.toLowerCase() !== "no") return true;
  if (/^(bulk|junk|auto_reply|auto-reply)$/i.test(h["precedence"] ?? "")) return true;
  if (h["x-autoreply"] || h["x-autorespond"] || h["x-auto-response-suppress"]) return true;
  if (/mailer-daemon|postmaster|no-?reply/i.test(input.from ?? "")) return true;
  if (/^(auto(matic)? reply|out of office|undeliverable|delivery (status )?notification|mail delivery (failed|subsystem)|returned mail|autoreply)/i.test((input.subject ?? "").replace(/^(re|fwd?):\s*/gi, "").replace(/^\[[^\]]+\]\s*/, "").trim())) return true;
  return false;
}

/** Looks like an auto-reply by body content (used when headers are unavailable, e.g. /api/inbound). */
export function looksLikeAutoBody(body: string): boolean {
  return /\b(out of (the )?office|automatic reply|auto-?reply|i am currently away|delivery status notification|undeliverable|mail delivery failed)\b/i.test(body.slice(0, 400));
}
