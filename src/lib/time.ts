import { TIMEZONE } from "./config";

/** "3 Dec 2026, 4:45 pm" in IST. */
export function formatIST(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: TIMEZONE, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  }).formatToParts(date);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("day")} ${g("month")} ${g("year")}, ${g("hour")}:${g("minute")} ${g("dayPeriod").toLowerCase()}`;
}

export const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
