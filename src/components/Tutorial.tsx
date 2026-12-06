"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Download } from "lucide-react";
import { ghostLinkClass, primaryLinkClass } from "./ui";

const guestRows = [["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"], ["G002", "Arjun Rao", "arjun.rao@example.com", "No"]];

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-max text-left text-sm">
        <thead className="bg-line/50 text-muted"><tr>{head.map((h) => <th key={h} className="px-3 py-2 !text-[0.65rem]">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line/70">{r.map((c, j) => <td key={j} className="px-3 py-2 font-mono text-[0.8rem]">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const Tip = ({ children }: { children: React.ReactNode }) => (
  <li className="flex gap-3 text-sm leading-6 text-muted"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brass" /><span>{children}</span></li>
);

const replyExamples = [
  ["“Yes, plus my wife, she’s vegetarian”", "Attending, party of 2, one vegetarian"],
  ["“maybe, let me check”", "Unclear: one follow-up is sent"],
  ["“No, sorry, can’t make it”", "Declined"],
  ["“please stop emailing me”", "Opted out, no more emails"],
];

const finalSample = `G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0

Total headcount (including plus-ones): 2
Dietary requirements:
- vegetarian: 1`;

const steps = [
  {
    key: "Prepare", title: "Prepare the Excel file",
    body: (
      <>
        <p className="text-sm leading-6 text-muted">One workbook per event, with two sheets named exactly <b className="text-ink">Guests</b> and <b className="text-ink">Event</b>. Download the blank template or copy the layout below. Column names are not case-sensitive.</p>
        <div className="mt-5 space-y-4">
          <div><p className="eyebrow mb-2 text-muted">Sheet: Guests</p><Table head={["guest_id", "name", "email", "vip"]} rows={guestRows} /></div>
          <div><p className="eyebrow mb-2 text-muted">Sheet: Event (one row)</p>
            <Table head={["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]} rows={[["EV-01", "Annual Client Dinner", "60", "host@example.com", "15", "45"]]} /></div>
        </div>
        <ul className="mt-5 space-y-2">
          <Tip><b className="text-ink">vip</b> accepts yes / no / y / n / true / false / 1 / 0.</Tip>
          <Tip><b className="text-ink">event_id</b> must be new every time. An existing event is never overwritten.</Tip>
          <Tip>Minutes can be decimals (for example 1.5), so demos can run fast. Keep the reminder gap shorter than the RSVP window or no reminder can fire.</Tip>
        </ul>
        <a href="/api/template" className={`${ghostLinkClass} mt-5`}><Download size={14} aria-hidden /> Download the blank template</a>
      </>
    ),
  },
  {
    key: "Upload", title: "Upload and check",
    body: (
      <>
        <p className="text-sm leading-6 text-muted">Open <b className="text-ink">New event</b>, choose your file and press <b className="text-ink">Check file</b>. The check is a dry run: nothing is emailed yet.</p>
        <ul className="mt-5 space-y-2">
          <Tip>Every problem is listed at once, with the sheet, row, column and how to fix it.</Tip>
          <Tip>If something is wrong, the host also gets one email listing the problems, and the event shows as <b className="text-ink">Missing details - sent to host</b>.</Tip>
          <Tip>When the file is clean, press <b className="text-ink">Send invitations</b>. The RSVP window starts at that moment.</Tip>
        </ul>
        <Link href="/events/new" className={`${primaryLinkClass} mt-5`}>Go to New event <ArrowRight size={14} aria-hidden /></Link>
      </>
    ),
  },
  {
    key: "Replies", title: "Guests reply in plain English",
    body: (
      <>
        <p className="text-sm leading-6 text-muted">Guests just reply to the invitation email. No form, no login. Each reply is routed to the right guest and read by the AI.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {replyExamples.map(([a, b]) => (
            <div key={a} className="rounded-xl border border-line bg-bg p-3"><p className="text-sm font-semibold text-heading">{a}</p><p className="eyebrow mt-2 !text-[0.62rem] text-muted">{b}</p></div>
          ))}
        </div>
        <ul className="mt-5 space-y-2">
          <Tip>Guests can change their mind until the window closes. The latest clear reply wins.</Tip>
          <Tip>Replies in Hinglish and with typos are understood too.</Tip>
        </ul>
      </>
    ),
  },
  {
    key: "Window", title: "Reminders, then the window closes",
    body: (
      <>
        <p className="text-sm leading-6 text-muted">The window closes at upload time plus your RSVP window. Until then the app works on its own.</p>
        <ul className="mt-5 space-y-2">
          <Tip>Up to two reminders, only to guests who have not replied at all, spaced by your reminder gap, and never at or after the close.</Tip>
          <Tip>An unclear reply gets one clarifying email. Still unclear counts as not attending, and the reason is shown.</Tip>
          <Tip>Watch it live on the <Link className="underline" href="/dashboard">dashboard</Link>: open an event to see the countdown, the guests and every email sent.</Tip>
          <Tip>After the close, late replies are logged and ignored. The headcount is frozen.</Tip>
        </ul>
      </>
    ),
  },
  {
    key: "Final", title: "One final headcount email",
    body: (
      <>
        <p className="text-sm leading-6 text-muted">The host receives a single email with every guest and one total.</p>
        <pre className="mt-5 overflow-x-auto rounded-xl border border-line bg-bg p-4 font-mono text-[0.8rem] leading-6 text-ink">{finalSample}</pre>
        <ul className="mt-5 space-y-2">
          <Tip>VIPs are seated first, then by reply time. A party is seated whole or waitlisted, and the total never exceeds the venue.</Tip>
          <Tip>If a VIP never replied, the host gets a separate <b className="text-ink">ESCALATION</b> email. The decision stays with the host.</Tip>
          <Tip>The caterer is never emailed. The host forwards the number.</Tip>
        </ul>
      </>
    ),
  },
];

export default function Tutorial() {
  const [i, setI] = useState(0);
  const s = steps[i];
  return (
    <div className="mt-10 rounded-2xl border border-line bg-surface p-4 sm:p-7">
      <div role="tablist" aria-label="Tutorial steps" className="flex flex-wrap gap-2">
        {steps.map((st, n) => (
          <button key={st.key} role="tab" aria-selected={n === i} onClick={() => setI(n)}
            className={`eyebrow inline-flex items-center gap-2 rounded-[0.2rem] border px-3 py-2.5 !text-[0.66rem] transition-colors ${n === i ? "border-brass bg-brass font-bold text-[#20372b]" : "border-line text-muted hover:border-brass"}`}>
            <span>{n + 1}</span><span>{st.key}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-6">
        <p className="eyebrow text-muted">Step {i + 1} of {steps.length}</p>
        <h3 className="mt-2 font-serif text-2xl text-heading">{s.title}</h3>
        <div className="mt-4">{s.body}</div>
      </div>
      <div className="mt-8 flex items-center justify-between border-t border-line pt-4">
        <button onClick={() => setI(i - 1)} disabled={i === 0} className={`${ghostLinkClass} disabled:pointer-events-none disabled:opacity-40`}><ArrowLeft size={14} aria-hidden /> Back</button>
        {i < steps.length - 1
          ? <button onClick={() => setI(i + 1)} className={primaryLinkClass}>Next step <ArrowRight size={14} aria-hidden /></button>
          : <Link href="/dashboard" className={primaryLinkClass}>Open dashboard <ArrowRight size={14} aria-hidden /></Link>}
      </div>
    </div>
  );
}
