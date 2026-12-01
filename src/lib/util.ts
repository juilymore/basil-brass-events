import { randomBytes } from "node:crypto";

export const newRunId = () => "r_" + randomBytes(5).toString("hex");
export const newRunCode = () => randomBytes(3).toString("hex"); // 6 chars [0-9a-f]

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function maskEmail(e: string | null | undefined): string {
  if (!e) return "";
  const [l, d] = e.split("@");
  if (!d) return "***";
  return `${l.slice(0, 1)}***@${d}`;
}

export const redactEmails = (s: string) => s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => maskEmail(m));

export async function withBackoff<T>(
  fn: () => Promise<T>,
  { retries = 4, baseMs = 1000, retryable = (_e: unknown) => true }: { retries?: number; baseMs?: number; retryable?: (e: unknown) => boolean } = {},
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= retries || !retryable(e)) throw e;
      const delay = baseMs * 2 ** attempt + Math.floor(Math.random() * baseMs * 0.5);
      await sleep(delay);
      attempt++;
    }
  }
}

/** Neutralise spreadsheet/CSV formula injection for exported or echoed cell text. */
export const safeCell = (s: string) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);

// ---- tiny in-memory rate limiter (per instance; generous, abuse-only) ----
const buckets = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { buckets.set(key, arr); return false; }
  arr.push(now);
  buckets.set(key, arr);
  return true;
}
