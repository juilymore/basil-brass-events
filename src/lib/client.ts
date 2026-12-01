"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export const IST = "Asia/Kolkata";

export function fmtIST(d: string | Date | null | undefined, withDate = true): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST, day: withDate ? "numeric" : undefined, month: withDate ? "short" : undefined,
    hour: "numeric", minute: "2-digit", hour12: true,
  }).format(date).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase());
}

export function useLive<T>(url: string | null, intervalMs = 15000, tick = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    if (!url) return;
    try {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? `Request failed (${r.status})`);
      setData(j as T);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const run = async () => {
      if (document.hidden) return;
      if (tick) { try { await fetch("/api/tick", { method: "POST" }); } catch { /* offline */ } }
      load();
    };
    timer.current = setInterval(run, intervalMs);
    return () => { clearTimeout(first); if (timer.current) clearInterval(timer.current); };
  }, [load, intervalMs, tick]);

  return { data, error, loading, reload: load };
}

export function useNow(everyMs = 1000) {
  // 0 until mounted: reading the clock during prerender would freeze a stale value into the page
  const [n, setN] = useState<number>(0);
  useEffect(() => {
    const first = setTimeout(() => setN(Date.now()), 0);
    const t = setInterval(() => setN(Date.now()), everyMs);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [everyMs]);
  return n;
}

export function countdown(to: string | Date | null | undefined, nowMs: number): string {
  if (!to || !nowMs) return "-";
  const ms = new Date(to).getTime() - nowMs;
  if (ms <= 0) return "closed";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(sec).padStart(2, "0")}s`;
}
