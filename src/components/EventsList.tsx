"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { countdown, fmtIST, useLive, useNow } from "@/lib/client";
import { Sprout, Search } from "lucide-react";
import { Empty, ErrorNote, primaryLinkClass, Ring, SectionLabel, Skeleton, StatusChip } from "./ui";

type Row = {
  run_id: string; event_id: string; name: string; status: string; capacity: number | null; host_email: string;
  window_closes_at: string | null; guests_total: number; guests_replied: number; needs_attention: string[]; unmatched_replies: number; created_at: string;
};

const STATUSES = ["Details received", "Missing details - sent to host", "Details confirmed", "Guest emails sent", "Collecting RSVPs", "Guests finalised", "Event ready"];

export default function EventsList() {
  const router = useRouter();
  const { data, error, loading, reload } = useLive<{ events: Row[] }>("/api/events", 15000);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const now = useNow(1000);

  const rows = useMemo(() => (data?.events ?? []).filter((e) =>
    (!status || e.status === status) && (!q || `${e.event_id} ${e.name}`.toLowerCase().includes(q.toLowerCase()))), [data, q, status]);
  const unmatched = data?.events?.[0]?.unmatched_replies ?? 0;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <SectionLabel n="02">Your events</SectionLabel>
          <h2 className="mt-4 break-words font-serif text-[clamp(1.9rem,6.5vw,3.25rem)] text-heading">On the guest list</h2>
        </div>
        <Link href="/events/new" className={primaryLinkClass}><Sprout size={14} aria-hidden /> New event</Link>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <label className="relative min-w-0 flex-1 sm:max-w-xs"><Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input aria-label="Search events" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or ID"
          className="w-full rounded-xl border border-line bg-surface py-2.5 pl-9 pr-3 text-sm outline-none focus:border-brass" /></label>
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none focus:border-brass">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {unmatched > 0 && (
        <p className="mt-4 rounded-xl border border-brass/40 bg-brass/10 px-4 py-2 text-sm">
          {unmatched} reply{unmatched > 1 ? " messages" : ""} could not be matched to a guest and were not acted on. They are kept for review in <Link className="underline" href="/settings">Settings</Link>.
        </p>
      )}

      <div className="mt-6">
        {error && <ErrorNote message={error} onRetry={reload} />}
        {loading && <div className="grid gap-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>}
        {!loading && !error && rows.length === 0 && (
          <Empty title={data?.events?.length ? "No events match" : "No events yet"}>
            {data?.events?.length ? "Try clearing the search or filter." : <>Start with the <Link className="underline" href="/events/new">upload page</Link>. The Excel template is one click away.</>}
          </Empty>
        )}
        {rows.length > 0 && (
          <>
            <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <tr><th className="px-4 py-3">Event</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Replied</th><th className="px-4 py-3">Seats</th><th className="px-4 py-3">Window closes</th><th className="px-4 py-3" /></tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.run_id} onClick={() => router.push(`/events/${e.run_id}`)} className="cursor-pointer border-b border-line/70 transition-colors last:border-0 hover:bg-line/40">
                      <td className="px-4 py-3">
                        <Link href={`/events/${e.run_id}`} className="font-medium text-heading hover:underline">{e.name}</Link>
                        <div className="text-xs text-muted">{e.event_id}</div>
                      </td>
                      <td className="px-4 py-3"><StatusChip status={e.status} /></td>
                      <td className="px-4 py-3"><Ring value={e.guests_replied} total={e.guests_total} /></td>
                      <td className="px-4 py-3 tabular-nums">{e.capacity ?? "-"}</td>
                      <td className="px-4 py-3">
                        {e.window_closes_at ? (
                          <>
                            <div className="tabular-nums">{countdown(e.window_closes_at, now)}</div>
                            <div className="text-xs text-muted">{fmtIST(e.window_closes_at)} IST</div>
                          </>
                        ) : <span className="text-muted">-</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {e.needs_attention.map((a) => <span key={a} className="ml-1 inline-flex rounded-full bg-pink/15 px-2 py-0.5 text-xs font-medium text-[#8d1f42] dark:text-[#f6c2d1]">{a}</span>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="grid gap-3 md:hidden">
              {rows.map((e) => (
                <li key={e.run_id}>
                  <Link href={`/events/${e.run_id}`} className="block rounded-2xl border border-line bg-surface p-4 transition lift hover:border-brass">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-heading">{e.name}</div>
                        <div className="text-xs text-muted">{e.event_id} &middot; {e.capacity ?? "-"} seats</div>
                      </div>
                      <Ring value={e.guests_replied} total={e.guests_total} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <StatusChip status={e.status} />
                      <span className="text-xs text-muted">closes in {countdown(e.window_closes_at, now)}</span>
                      {e.needs_attention.map((a) => <span key={a} className="rounded-full bg-pink/15 px-2 py-0.5 text-xs font-medium text-[#8d1f42] dark:text-[#f6c2d1]">{a}</span>)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
