"use client";
import { useEffect, useState } from "react";
import { fmtIST, useLive, useNow } from "@/lib/client";
import { Button, Card, ErrorNote, Skeleton } from "./ui";

type Status = {
  commit: string; db: string;
  gmail: { oauth_configured: boolean; connected: boolean; inbox: string | null; token_error: string | null };
  mail: { provider: string; ready: boolean; from_set: boolean; resend_key_set: boolean };
  gemini: { status: string; model: string };
  cron: { secret_set: boolean; last_tick_at: string | null };
  flags: { late_note: boolean; email_intake: boolean };
  env: { app_base_url: string | null; vercel_env: string | null };
};
type Unmatched = { unmatched: { id: number; from: string; subject: string; received_at: string; note: string }[] };

function Row({ label, ok, detail }: { label: string; ok: boolean | null; detail: React.ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-4 border-b border-line/70 py-3 last:border-0">
      <div className="flex items-center gap-3"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${ok === null ? "bg-line" : ok ? "bg-[#3c8a5a]" : "bg-[#c4553a]"}`} /><span className="font-medium">{label}</span></div>
      <span className="text-right text-sm text-muted">{detail}</span>
    </li>
  );
}

export default function SettingsPanel() {
  const { data, error, loading, reload } = useLive<Status>("/api/status", 20000, false);
  const nowMs = useNow(30000);
  const um = useLive<Unmatched>("/api/unmatched", 30000, false);
  const [probe, setProbe] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => { const g = new URLSearchParams(window.location.search).get("gmail"); const t = setTimeout(() => { if (g) setFlash(g); }, 0); return () => clearTimeout(t); }, []);

  const check = async () => {
    setProbe("checking...");
    try { const r = await fetch("/api/status?probe=1"); const j = (await r.json()) as Status; setProbe(j.gemini.status); } catch { setProbe("unreachable"); }
  };

  if (loading) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorNote message={error ?? "Could not load status"} onRetry={reload} />;
  const lastTick = data.cron.last_tick_at;
  const tickAgeMin = lastTick ? Math.round((nowMs - new Date(lastTick).getTime()) / 60000) : null;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-serif text-4xl text-heading">Settings</h1>
      <p className="mt-1 text-muted">Health of everything this app depends on. No secrets are shown here.</p>
      {flash && <p className="mt-4 rounded-xl border border-brass/40 bg-brass/10 px-4 py-2 text-sm">{flash === "connected" ? "Gmail connected. Replies will now be read." : `Gmail connection did not complete (${flash}). Try again.`}</p>}

      <Card className="mt-6">
        <ul>
          <Row label="Database" ok={data.db === "ok"} detail={data.db} />
          <Row label="Gmail (reads guest replies)" ok={data.gmail.connected} detail={data.gmail.connected ? `connected${data.gmail.inbox ? ` as ${data.gmail.inbox}` : ""}` : data.gmail.oauth_configured ? "not connected" : "OAuth client not configured"} />
          {data.gmail.token_error && <Row label="Gmail token" ok={false} detail={`refresh failed: ${data.gmail.token_error}. Reconnect Gmail.`} />}
          <Row label="Outbound email" ok={data.mail.ready} detail={`${data.mail.provider}${data.mail.ready ? "" : data.mail.provider === "resend" && !data.mail.resend_key_set ? " - RESEND_API_KEY missing (emails stay queued)" : " - not ready"}`} />
          <Row label="Sender address (MAIL_FROM)" ok={data.mail.from_set} detail={data.mail.from_set ? "set" : "not set"} />
          <Row label="Gemini" ok={probe ? probe === "reachable" : data.gemini.status === "configured" ? null : false} detail={<>{probe ?? data.gemini.status} &middot; {data.gemini.model} <button onClick={check} className="ml-2 underline">Check</button></>} />
          <Row label="Scheduler (tick)" ok={tickAgeMin !== null ? tickAgeMin < 5 : false} detail={lastTick ? `last tick ${tickAgeMin} min ago (${fmtIST(lastTick)} IST)` : "no tick yet"} />
          <Row label="CRON_SECRET" ok={data.cron.secret_set} detail={data.cron.secret_set ? "set" : "not set"} />
          <Row label="Late-reply note" ok={null} detail={data.flags.late_note ? "on" : "off"} />
          <Row label="Host intake by email" ok={null} detail={data.flags.email_intake ? "on" : "off"} />
          <Row label="Build" ok={null} detail={<code className="font-mono">{data.commit.slice(0, 7)}</code>} />
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href="/api/google/auth"><Button variant="ghost">{data.gmail.connected ? "Reconnect Gmail" : "Connect Gmail"}</Button></a>
        </div>
      </Card>

      <h2 className="mt-8 font-serif text-2xl text-heading">Unmatched replies</h2>
      <p className="text-sm text-muted">Messages we could not tie to a guest (wrong sender, unknown event). They are stored for you to look at and never acted on.</p>
      <div className="mt-3 space-y-2">
        {um.data?.unmatched.length === 0 && <p className="text-sm text-muted">None.</p>}
        {um.data?.unmatched.map((m) => <div key={m.id} className="rounded-xl border border-line bg-surface p-3 text-sm"><p className="font-medium">{m.subject || "(no subject)"}</p><p className="text-xs text-muted">{m.from} &middot; {fmtIST(m.received_at)} IST &middot; {m.note}</p></div>)}
      </div>
    </div>
  );
}
