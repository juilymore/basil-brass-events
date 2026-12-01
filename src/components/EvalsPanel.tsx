"use client";
import { useState } from "react";
import { fmtIST, useLive } from "@/lib/client";
import { Button, Card, Empty, ErrorNote, Skeleton } from "./ui";

type Result = { id: string; suite: string; title: string; severity: "Critical" | "High" | "Low"; mode: string; rules: string[]; kill: string[]; pass: boolean; detail?: string; expected?: unknown; actual?: unknown; ms: number };
type Summary = {
  total: number; passed: number; failed: number;
  bySeverity: Record<string, { total: number; passed: number; rate: number }>;
  bySuite: Record<string, { total: number; passed: number }>;
  kill: Record<string, { status: "green" | "red" | "untested"; cases: number; failing: string[] }>;
  gate: { ok: boolean; reasons: string[] };
  suites?: string[]; llm?: boolean; ran_at?: string; trigger?: string;
};
type Payload = { latest: { id: number; at: string; summary: Summary; results: Result[] } | null; latest_full: { id: number; at: string; summary: Summary } | null };

const KILL_TEXT: Record<string, string> = {
  K1: "Email outside roster + host", K2: "Guest email before validation", K3: "Email to declined / opted-out guest", K4: ">2 reminders or >1 clarification",
  K5: "Seated headcount > capacity", K6: "Any email to a caterer", K7: "Silent VIP counted or not escalated", K8: "Final email format / total wrong",
  K9: "Subject missing [event_id]", K10: "Crash on malformed input", K11: "Duplicate final / escalation under concurrency",
};

export default function EvalsPanel() {
  const { data, error, loading, reload } = useLive<Payload>("/api/evals", 60000, false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [show, setShow] = useState<"failing" | "all">("failing");

  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/evals", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? "Run failed");
      await reload();
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };

  if (loading) return <Skeleton className="h-96" />;
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  const l = data?.latest;
  const rows = (l?.results ?? []).filter((r) => (show === "all" ? true : !r.pass));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl text-heading">Evals</h1>
          <p className="mt-1 max-w-2xl text-muted">Every case is a fixed input, a stated expected behaviour, a binary assertion and a severity. Critical failures are kill criteria: any one means do not ship.</p>
        </div>
        <Button onClick={run} disabled={busy}>{busy ? "Running..." : "Run evals"}</Button>
      </div>
      <p className="mt-2 text-xs text-muted">The button runs the instant suites (validation, replies, allocation, email formats). Scenario suites that drive the whole timeline run with <code className="font-mono">npm run eval</code> against the test database and are published here.</p>
      {msg && <div className="mt-3"><ErrorNote message={msg} /></div>}

      {!l ? (
        <div className="mt-8"><Empty title="No eval run yet">Press Run evals, or run <code className="font-mono">npm run eval</code> locally.</Empty></div>
      ) : (
        <div className="mt-8 space-y-8">
          <Card className={l.summary.gate.ok ? "border-green" : "border-pink"}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted">Gate</p>
                <p className={`font-serif text-3xl ${l.summary.gate.ok ? "text-green" : "text-pink"}`}>{l.summary.gate.ok ? "Green" : "Red"}</p>
                {!l.summary.gate.ok && <ul className="mt-1 list-disc pl-5 text-sm text-muted">{l.summary.gate.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
              </div>
              <div className="text-right text-sm text-muted">
                <p>{l.summary.passed}/{l.summary.total} passed</p>
                <p>{fmtIST(l.at)} IST &middot; suites: {(l.summary.suites ?? []).join(", ")}</p>
                <p>{l.summary.llm ? "Gemini classifier" : "deterministic classifier"}</p>
              </div>
            </div>
          </Card>
          {data?.latest_full && <p className="text-xs text-muted">Last full run (with scenario suites): {fmtIST(data.latest_full.at)} IST, gate {data.latest_full.summary.gate.ok ? "green" : "red"}, {data.latest_full.summary.passed}/{data.latest_full.summary.total}.</p>}

          <div className="grid gap-3 sm:grid-cols-3">
            {(["Critical", "High", "Low"] as const).map((s) => {
              const v = l.summary.bySeverity[s];
              return (
                <Card key={s} className="!p-4">
                  <p className="text-xs uppercase tracking-wide text-muted">{s}{s === "Critical" ? " (kill)" : s === "High" ? " (counts)" : " (logged)"}</p>
                  <p className="mt-1 font-serif text-3xl text-heading tabular-nums">{v.passed}/{v.total}</p>
                  <div className="mt-2 h-1.5 rounded-full bg-line" role="img" aria-label={`${Math.round(v.rate * 100)}% pass rate`}><div className="h-full rounded-full bg-brass" style={{ width: `${v.rate * 100}%` }} /></div>
                  <p className="mt-1 text-xs text-muted">{(v.rate * 100).toFixed(1)}% pass</p>
                </Card>
              );
            })}
          </div>

          <div>
            <h2 className="font-serif text-2xl text-heading">Kill criteria</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(l.summary.kill).map(([k, v]) => (
                <li key={k} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
                  <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${v.status === "green" ? "bg-green" : v.status === "red" ? "bg-pink" : "bg-line"}`} />
                  <span className="font-mono text-xs">{k}</span>
                  <span className="min-w-0 flex-1">{KILL_TEXT[k]}</span>
                  <span className="text-xs text-muted">{v.status === "untested" ? "not in this run" : `${v.cases} case${v.cases === 1 ? "" : "s"}`}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl text-heading">{show === "failing" ? "Failing cases" : "All cases"}</h2>
              <div className="flex gap-1 text-sm">
                {(["failing", "all"] as const).map((s) => <button key={s} onClick={() => setShow(s)} className={`rounded-lg px-3 py-1.5 ${show === s ? "bg-line font-medium" : "text-muted"}`}>{s}</button>)}
              </div>
            </div>
            <div className="mt-3 space-y-2">
              {rows.length === 0 && <Empty title="Nothing failing">Every case in this run passed.</Empty>}
              {rows.slice(0, 300).map((r) => (
                <details key={r.id} className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${r.pass ? "bg-green/20 text-[#183d2b] dark:text-[#cfe8d8]" : "bg-pink/15 text-[#8d1f42] dark:text-[#f6c2d1]"}`}>{r.pass ? "PASS" : "FAIL"}</span>
                    <span className="font-mono text-xs">{r.id}</span>
                    <span className="rounded-md border border-line px-1.5 text-xs">{r.severity}</span>
                    <span className="min-w-0 flex-1">{r.title}</span>
                  </summary>
                  <div className="mt-3 space-y-2 text-xs">
                    <p className="text-muted">{r.suite} &middot; {r.mode} &middot; rules {r.rules.join(", ") || "-"} {r.kill.length ? `· kill ${r.kill.join(", ")}` : ""}</p>
                    {r.detail && <pre className="overflow-x-auto rounded-lg bg-bg p-3 font-mono">{r.detail}</pre>}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div><p className="text-muted">Expected</p><pre className="overflow-x-auto rounded-lg bg-bg p-3 font-mono">{JSON.stringify(r.expected, null, 1)}</pre></div>
                      <div><p className="text-muted">Actual</p><pre className="overflow-x-auto rounded-lg bg-bg p-3 font-mono">{JSON.stringify(r.actual, null, 1)}</pre></div>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
