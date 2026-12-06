"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BellRing, CalendarCheck, ChefHat, ClipboardList, Hourglass, LayoutDashboard, Mail, MailCheck, ScrollText, UserX, Users, UtensilsCrossed } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { countdown, fmtIST, useLive, useNow } from "@/lib/client";
import { Button, Card, Empty, ErrorNote, SectionLabel, Skeleton, StateChip, StatusChip, VipBadge } from "./ui";

type Issue = { severity: string; sheet: string | null; row: number | null; column: string | null; code: string; message: string; how_to_fix: string };
type Guest = {
  guest_id: string; name: string; email: string; vip: boolean; state: string; plus_ones: number; reply_order: number | null; reminders_sent: number; clarifications_sent: number;
  last_reply_at: string | null; final_status: string | null; seats: number; dietary: string[]; flag: string | null; escalation_acked: boolean;
};
type Detail = {
  event: { run_id: string; event_id: string; name: string; status: string; capacity: number | null; host_email: string; reminder_gap_minutes: number | null; rsvp_window_minutes: number | null; first_email_at: string | null; window_closes_at: string | null; finalized_at: string | null; created_at: string; flagged: string | null; host_note: string | null; archived: boolean; superseded_by: string | null };
  now: string;
  counts: Record<string, number>;
  guests: Guest[];
  issues: Issue[];
  final: { lines: { guestId: string; status: string; seats: number }[]; total: number; dietary: { label: string; count: number }[]; caterer_draft: string } | null;
  emails_summary: { invites: number; reminders: number; clarifications: number; waitlist: number; escalations: number; final: number };
};

const TABS = ["Overview", "Guests", "Emails", "Escalations", "Final", "Audit"] as const;
const TAB_ICON = { Overview: LayoutDashboard, Guests: Users, Emails: Mail, Escalations: BellRing, Final: UtensilsCrossed, Audit: ScrollText } as const;
type Tab = (typeof TABS)[number];

export default function EventDetail() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useLive<Detail>(id ? `/api/events/${encodeURIComponent(id)}` : null, 15000);
  const [tab, setTab] = useState<Tab>("Overview");
  const now = useNow(1000);

  if (loading) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (error || !data) return <div className="space-y-4"><ErrorNote message={error ?? "Event not found"} onRetry={reload} /><Link className="underline" href="/dashboard">Back to events</Link></div>;
  const ev = data.event;

  return (
    <div>
      <Link href="/dashboard" className="text-sm text-muted hover:underline">&larr; All events</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <SectionLabel>{ev.event_id}</SectionLabel>
          <h1 className="mt-3 break-words font-serif text-[clamp(1.9rem,6.5vw,3.25rem)] text-heading">{ev.name}</h1>
          <p className="mt-2 text-sm text-muted">{ev.capacity ?? "-"} seats &middot; host {ev.host_email || "-"}</p>
        </div>
        <div className="text-right">
          <StatusChip status={ev.status} />
          {ev.window_closes_at && <p className="mt-2 text-sm tabular-nums text-muted">Window {countdown(ev.window_closes_at, now) === "closed" ? "closed" : `closes in ${countdown(ev.window_closes_at, now)}`}</p>}
        </div>
      </div>
      {ev.archived && <p className="mt-3 rounded-xl border border-brass/40 bg-brass/10 px-4 py-2 text-sm">This run was replaced by a newer upload of the same event ID and is no longer active.</p>}
      {ev.flagged && <p className="mt-3 rounded-xl border border-pink/50 bg-pink/10 px-4 py-2 text-sm text-[#8d1f42] dark:text-[#f6c2d1]">Flagged: {ev.flagged}. The final email was not sent.</p>}

      <div role="tablist" aria-label="Event sections" className="mt-6 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`eyebrow inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 transition-colors duration-150 ${tab === t ? "border-brass text-heading" : "border-transparent text-muted hover:text-ink"}`}>{(() => { const I = TAB_ICON[t]; return <I size={13} aria-hidden />; })()}{t}</button>
        ))}
      </div>

      <div className="mt-6" role="tabpanel">
        {tab === "Overview" && <Overview d={data} now={now} />}
        {tab === "Guests" && <Guests d={data} />}
        {tab === "Emails" && <Emails id={ev.run_id} />}
        {tab === "Escalations" && <Escalations d={data} reload={reload} />}
        {tab === "Final" && <Final d={data} />}
        {tab === "Audit" && <Audit id={ev.run_id} />}
      </div>
    </div>
  );
}

function Stat({ label, value, sub, Icon }: { label: string; value: React.ReactNode; sub?: string; Icon?: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }> }) {
  return (
    <Card className="lift !p-4">
      <div className="flex items-center justify-between"><p className="eyebrow text-muted">{label}</p>{Icon && <span className="text-green"><Icon size={16} aria-hidden /></span>}</div>
      <p className="mt-2 font-serif text-4xl text-heading tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </Card>
  );
}

function Overview({ d, now }: { d: Detail; now: number }) {
  const ev = d.event, c = d.counts;
  const t0 = ev.first_email_at ? new Date(ev.first_email_at).getTime() : null;
  const gap = (ev.reminder_gap_minutes ?? 0) * 60000;
  const close = ev.window_closes_at ? new Date(ev.window_closes_at).getTime() : null;
  const steps: { label: string; at: number | null; done: boolean; note?: string }[] = [
    { label: "Uploaded", at: new Date(ev.created_at).getTime(), done: true },
    { label: "Invitations sent", at: t0, done: !!t0 && ["Guest emails sent", "Collecting RSVPs", "Guests finalised", "Event ready"].includes(ev.status) },
    ...(t0 && gap ? [1, 2].filter((n) => close && t0 + n * gap < close).map((n) => ({ label: `Reminder ${n}`, at: t0 + n * gap, done: now >= t0 + n * gap })) : []),
    { label: "RSVP window closes", at: close, done: !!close && now >= close },
    { label: "Final headcount emailed", at: ev.finalized_at ? new Date(ev.finalized_at).getTime() : null, done: ev.status === "Event ready", note: ev.status === "Event ready" ? undefined : "when the window closes" },
  ];
  const errors = d.issues.filter((i) => i.severity === "error");
  const warns = d.issues.filter((i) => i.severity === "warning");
  return (
    <div className="space-y-6">
      {errors.length > 0 && (
        <Card className="border-pink/50">
          <p className="font-serif text-xl text-heading">Missing details - the host has been told</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{errors.map((i, n) => <li key={n}>{[i.sheet, i.row ? `row ${i.row}` : null, i.column].filter(Boolean).join(" / ")}: {i.message} <span className="text-muted">{i.how_to_fix}</span></li>)}</ul>
          <Link href="/events/new" className="mt-3 inline-block text-sm underline">Upload a corrected file</Link>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Replied" value={`${c.total - c.invited_no_reply}/${c.total}`} Icon={MailCheck} />
        <Stat label="Seats" value={c.provisional_seats} sub="incl. plus-ones; capped to the venue after close" Icon={UtensilsCrossed} />
        <Stat label="Declined / opted out" value={c.declined + c.opted_out} Icon={UserX} />
        <Stat label="Awaiting reply" value={c.invited_no_reply + c.clarifying} Icon={Hourglass} />
      </div>
      <Card>
        <p className="font-serif text-xl text-heading">Timeline</p>
        <ol className="mt-4 space-y-4 border-l border-line pl-5">
          {steps.map((s) => (
            <li key={s.label} className="relative">
              <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 ${s.done ? "border-brass bg-brass" : "border-line bg-bg"}`} aria-hidden />
              <p className={`text-sm font-medium ${s.done ? "text-ink" : "text-muted"}`}>{s.label}</p>
              <p className="text-xs text-muted">{s.at ? `${fmtIST(new Date(s.at))} IST` : s.note ?? "pending"}</p>
            </li>
          ))}
        </ol>
      </Card>
      {warns.length > 0 && (
        <Card><p className="font-medium">Warnings from the upload</p><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">{warns.slice(0, 8).map((i, n) => <li key={n}>{i.message}</li>)}{warns.length > 8 && <li>and {warns.length - 8} more</li>}</ul></Card>
      )}
      <p className="text-xs text-muted">Emails sent: {d.emails_summary.invites} invitations, {d.emails_summary.reminders} reminders, {d.emails_summary.clarifications} clarifications, {d.emails_summary.waitlist} waitlist notices. This system never contacts the caterer.</p>
    </div>
  );
}

function Guests({ d }: { d: Detail }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!d.guests.length) return <Empty title="No guests on this event">The file had problems, so nobody was invited.</Empty>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
          <tr><th className="px-4 py-3">Guest</th><th className="px-3 py-3">State</th><th className="px-3 py-3">Plus-ones</th><th className="px-3 py-3">Dietary</th><th className="px-3 py-3">Reminders</th><th className="px-3 py-3">Clarif.</th><th className="px-3 py-3">Final</th></tr>
        </thead>
        <tbody>
          {d.guests.map((g) => (
            <GuestRow key={g.guest_id} g={g} runId={d.event.run_id} open={open === g.guest_id} toggle={() => setOpen(open === g.guest_id ? null : g.guest_id)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Thread = { outbound: { type: string; subject: string; status: string; at: string; body_text: string }[]; inbound: { at: string; text: string; classification: { intent?: string; plus_ones?: number | null; confidence?: number; source?: string; what_is_unclear?: string[]; flags?: string[]; people?: { who: string; dietary_tags: string[] }[] } | null; note: string | null; after_window: boolean }[] };

function GuestRow({ g, runId, open, toggle }: { g: Guest; runId: string; open: boolean; toggle: () => void }) {
  const { data, error } = useLive<Thread>(open ? `/api/events/${runId}/guests/${encodeURIComponent(g.guest_id)}` : null, 30000, false);
  return (
    <>
      <tr className="cursor-pointer border-b border-line/70 hover:bg-line/30" onClick={toggle} tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle()} aria-expanded={open}>
        <td className="px-4 py-3"><div className="flex items-center gap-2 font-medium">{g.name} {g.vip && <VipBadge />}</div><div className="text-xs text-muted">{g.guest_id} &middot; {g.email}</div></td>
        <td className="px-3 py-3"><StateChip state={g.state} /></td>
        <td className="px-3 py-3 tabular-nums">{g.state === "ATTENDING" ? g.plus_ones : "-"}</td>
        <td className="px-3 py-3 text-xs">{g.dietary.length ? g.dietary.join(", ") : "-"}</td>
        <td className="px-3 py-3 tabular-nums">{g.reminders_sent}/2</td>
        <td className="px-3 py-3 tabular-nums">{g.clarifications_sent}/1</td>
        <td className="px-3 py-3">{g.final_status ? <><StateChip state={g.final_status} /> <span className="tabular-nums text-xs text-muted">{g.seats}</span></> : "-"}</td>
      </tr>
      {open && (
        <tr className="border-b border-line/70 bg-bg">
          <td colSpan={7} className="px-4 py-4">
            {error && <ErrorNote message={error} />}
            {!data && !error && <Skeleton className="h-16" />}
            {data && (
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted">Replies &amp; what the AI understood</p>
                  {data.inbound.length === 0 && <p className="text-sm text-muted">No reply yet.</p>}
                  {data.inbound.map((m, i) => (
                    <div key={i} className="mb-3 rounded-xl border border-line bg-surface p-3 text-sm">
                      <p className="text-xs text-muted">{fmtIST(m.at)} IST{m.after_window ? " - after window (not counted)" : ""}</p>
                      <p className="mt-1 whitespace-pre-wrap">{m.text || "(empty)"}</p>
                      {m.classification && <p className="mt-2 rounded-lg bg-line/50 px-2 py-1 text-xs">Understood: <b>{m.classification.intent}</b>, plus-ones {m.classification.plus_ones ?? "unclear"}, confidence {Math.round((m.classification.confidence ?? 0) * 100)}% ({m.classification.source}){m.classification.flags?.length ? ` [${m.classification.flags.join(", ")}]` : ""}</p>}
                      {m.note && <p className="mt-1 text-xs text-muted">{m.note}</p>}
                    </div>
                  ))}
                </div>
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted">Emails to this guest</p>
                  {data.outbound.map((o, i) => <div key={i} className="mb-2 rounded-xl border border-line bg-surface p-3 text-sm"><p className="font-medium">{o.subject}</p><p className="text-xs text-muted">{o.type} &middot; {o.status} &middot; {fmtIST(o.at)} IST</p></div>)}
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

type EmailData = {
  outbound: { id: number; type: string; guest_id: string | null; to: string; subject: string; status: string; attempts: number; error: string | null; sent_at: string | null; created_at: string }[];
  inbound: { id: number; guest_id: string | null; from: string; received_at: string; match_status: string; processed: boolean; after_window: boolean; clean_text: string | null; note: string | null }[];
};

function Emails({ id }: { id: string }) {
  const { data, error, loading } = useLive<EmailData>(`/api/events/${id}/emails`, 20000, false);
  if (loading) return <Skeleton className="h-40" />;
  if (error || !data) return <ErrorNote message={error ?? "Could not load emails"} />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h2 className="mb-2 font-serif text-xl text-heading">Sent ({data.outbound.length})</h2>
        {data.outbound.length === 0 ? <Empty title="Nothing sent yet" /> : (
          <ul className="space-y-2">{data.outbound.map((o) => (
            <li key={o.id} className="rounded-xl border border-line bg-surface p-3 text-sm">
              <div className="flex items-start justify-between gap-3"><p className="min-w-0 break-words font-medium">{o.subject}</p>
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs ${o.status === "sent" ? "bg-green/20 text-[#183d2b] dark:text-[#cfe8d8]" : o.status === "failed" || o.status === "blocked" ? "bg-pink/15 text-[#8d1f42] dark:text-[#f6c2d1]" : "bg-brass/25 text-[#6b4306] dark:text-[#f6dba0]"}`}>{o.status}</span></div>
              <p className="text-xs text-muted">{o.type} &middot; to {o.to} {o.guest_id ? `(${o.guest_id})` : "(host)"} &middot; {fmtIST(o.sent_at ?? o.created_at)} IST{o.attempts > 1 ? ` &middot; ${o.attempts} attempts` : ""}</p>
              {o.error && <p className="mt-1 text-xs text-[#8d1f42] dark:text-[#f6c2d1]">{o.error}</p>}
            </li>))}</ul>
        )}
      </div>
      <div>
        <h2 className="mb-2 font-serif text-xl text-heading">Received ({data.inbound.length})</h2>
        {data.inbound.length === 0 ? <Empty title="No replies yet" /> : (
          <ul className="space-y-2">{data.inbound.map((m) => (
            <li key={m.id} className="rounded-xl border border-line bg-surface p-3 text-sm">
              <p className="text-xs text-muted">{m.from} {m.guest_id ? `(${m.guest_id})` : ""} &middot; {fmtIST(m.received_at)} IST &middot; {m.match_status}{m.after_window ? " &middot; after window" : ""}{!m.processed ? " &middot; waiting to be read" : ""}</p>
              <p className="mt-1 whitespace-pre-wrap">{m.clean_text || "(empty)"}</p>
              {m.note && <p className="mt-1 text-xs text-muted">{m.note}</p>}
            </li>))}</ul>
        )}
      </div>
    </div>
  );
}

function Escalations({ d, reload }: { d: Detail; reload: () => void }) {
  const vips = d.guests.filter((g) => g.vip && (g.final_status === "NO_REPLY" || (g.state === "INVITED" && d.event.status !== "Collecting RSVPs" && d.event.status !== "Guest emails sent" && d.event.status !== "Details confirmed")));
  const ack = async (gid: string, acked: boolean) => {
    await fetch(`/api/events/${d.event.run_id}/ack`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guest_id: gid, acked }) });
    reload();
  };
  if (!vips.length) return <Empty title="No escalations">A VIP who has not replied when the window closes appears here, and the host is emailed straight away.</Empty>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">These VIPs did not reply before the window closed. They are <b>not</b> counted in the headcount. Acknowledging only marks that you have seen it; it never changes the headcount.</p>
      {vips.map((g) => (
        <Card key={g.guest_id} className="flex flex-wrap items-center justify-between gap-3 !p-4">
          <div><p className="flex items-center gap-2 font-medium">{g.name} <VipBadge /></p><p className="text-xs text-muted">{g.guest_id} &middot; {g.email} &middot; ESCALATION [{g.guest_id}] emailed to host</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={g.escalation_acked} onChange={(e) => ack(g.guest_id, e.target.checked)} /> Host acknowledged</label>
        </Card>
      ))}
    </div>
  );
}

function Final({ d }: { d: Detail }) {
  const [copied, setCopied] = useState(false);
  const f = d.final;
  if (!f) return <Empty title="Not finalised yet">The final headcount is produced when the RSVP window closes{d.event.window_closes_at ? ` (${fmtIST(d.event.window_closes_at)} IST)` : ""}. We do not finalise early, even if everyone has replied.</Empty>;
  const by = (s: string) => f.lines.filter((l) => l.status === s);
  const block = [
    ...f.lines.map((l) => `${l.guestId} | ${l.status} | ${l.seats}`), "", `Total headcount (including plus-ones): ${f.total}`, "", "Dietary requirements:",
    ...(f.dietary.length ? f.dietary.map((x) => `${x.label}: ${x.count}`) : ["None"]),
  ].join("\n");
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Total headcount" value={f.total} sub="incl. plus-ones" Icon={Users} />
        <Stat label="Attending" value={by("ATTENDING").length} Icon={CalendarCheck} />
        <Stat label="Declined" value={by("DECLINED").length} />
        <Stat label="Waitlisted" value={by("WAITLISTED").length} />
        <Stat label="No reply" value={by("NO_REPLY").length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <p className="flex items-center gap-2 font-serif text-xl text-heading"><ClipboardList size={18} aria-hidden /> What the host received</p>
          <p className="text-xs text-muted">Subject: [{d.event.event_id}] Final headcount</p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-bg p-4 font-mono text-sm leading-6">{block}</pre>
        </Card>
        <Card>
          <p className="font-serif text-xl text-heading">Dietary requirements</p>
          {f.dietary.length === 0 ? <p className="mt-3 text-sm text-muted">No dietary requirements among attending guests.</p> : (
            <div className="mt-3 h-64" role="img" aria-label="Dietary requirements bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={f.dietary} layout="vertical" margin={{ left: 16, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke="var(--line)" />
                  <XAxis type="number" allowDecimals={false} stroke="var(--muted)" fontSize={12} />
                  <YAxis type="category" dataKey="label" width={110} stroke="var(--muted)" fontSize={12} />
                  <Tooltip cursor={{ fill: "var(--line)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12 }} />
                  <Bar dataKey="count" fill="var(--brass)" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
      <Card className="border-dashed">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="flex items-center gap-2 font-serif text-xl text-heading"><ChefHat size={18} aria-hidden /> Caterer message</p><p className="eyebrow !text-[0.62rem] text-pink">DRAFT - never sent by this system</p></div>
          <Button variant="ghost" onClick={async () => { await navigator.clipboard.writeText(f.caterer_draft); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy draft"}</Button>
        </div>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl bg-bg p-4 font-mono text-sm leading-6">{f.caterer_draft}</pre>
      </Card>
    </div>
  );
}

function Audit({ id }: { id: string }) {
  const { data, error, loading } = useLive<{ audit: { id: number; at: string; actor: string; action: string; detail: unknown }[] }>(`/api/events/${id}/audit`, 30000, false);
  if (loading) return <Skeleton className="h-40" />;
  if (error || !data) return <ErrorNote message={error ?? "Could not load audit log"} />;
  if (!data.audit.length) return <Empty title="Nothing logged yet" />;
  return (
    <ul className="space-y-2">{data.audit.map((a) => (
      <li key={a.id} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
        <span className="text-xs text-muted">{fmtIST(a.at)} IST &middot; {a.actor}</span> <b>{a.action}</b>
        {a.detail != null && <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-xs text-muted">{JSON.stringify(a.detail)}</pre>}
      </li>))}</ul>
  );
}
