import Link from "next/link";
import { ArrowRight, Download, Sprout } from "lucide-react";
import { ghostLinkClass, primaryLinkClass, SectionLabel } from "./ui";
import Tutorial from "./Tutorial";

const rules = [
  ["The window", "Closes at upload time plus your RSVP window, even if everyone has already replied."],
  ["Reminders", "At most two, only to guests with no reply at all, and never at or after the close."],
  ["Unclear replies", "One clarifying email. Still unclear, or silent, counts as not attending and the reason is shown."],
  ["Changing your mind", "Allowed until the close. The latest clear reply wins."],
  ["After the close", "Late replies are logged and ignored. The headcount is frozen."],
  ["Seating", "VIPs first, then by reply time. A party is seated whole or waitlisted. The total never exceeds the venue."],
];

const faqs = [
  ["Do guests need an account or a form?", "No. Guests reply to the invitation email in their own words. Replies are routed to the right guest automatically."],
  ["Does my caterer get any email?", "Never. Only guests and the host are emailed. The host gets the final headcount and forwards it."],
  ["What if my Excel file has mistakes?", "Nothing is sent to guests. You see every problem with its sheet, row and column, and the host receives one email listing them. Fix the file and upload it with a new event_id."],
  ["What does a guest see if the venue is full?", "A clear email saying they are on the waitlist, so nobody is left guessing."],
  ["How do I try it quickly?", "Set the reminder gap and RSVP window to small decimals, for example 0.5 and 1.5 minutes, and the whole cycle finishes in a couple of minutes."],
  ["Where do I watch it happen?", "On the dashboard. Open any event for the countdown, each guest’s status, every email sent and the audit log."],
];

const h2 = "reveal mt-4 max-w-3xl break-words font-serif text-[clamp(1.9rem,6.5vw,3.25rem)] text-heading";
const ctaGhost = `${ghostLinkClass} !border-cream/40 !text-cream hover:!bg-cream/10`;

export default function Landing() {
  return (
    <>
      <section id="tutorial" className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-16 sm:px-6">
        <SectionLabel n="02">Try it yourself</SectionLabel>
        <h2 className={h2}>Your first event, in five steps.</h2>
        <p className="mt-4 max-w-2xl text-muted">Click through, then open the dashboard and do it for real.</p>
        <Tutorial />
      </section>

      <section id="rules" className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-16 sm:px-6">
        <SectionLabel n="03">What to expect</SectionLabel>
        <h2 className={h2}>Simple rules, so you can trust the number.</h2>
        <dl className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {rules.map(([k, v]) => (
            <div key={k} className="border-t border-line pt-4"><dt className="eyebrow text-[#9a5f06] dark:text-brass">{k}</dt><dd className="mt-2 text-sm leading-6 text-ink">{v}</dd></div>
          ))}
        </dl>
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <span className="eyebrow mr-1 text-muted">Every guest ends as one of</span>
          {["ATTENDING", "DECLINED", "WAITLISTED", "NO_REPLY"].map((s) => <span key={s} className="eyebrow rounded-[0.2rem] border border-line px-2.5 py-1.5 !text-[0.66rem]">{s}</span>)}
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-4 pt-16 sm:px-6">
        <SectionLabel n="04">Questions</SectionLabel>
        <h2 className={h2}>Good to know.</h2>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {faqs.map(([q, a]) => (
            <details key={q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-heading [&::-webkit-details-marker]:hidden">
                {q}<span aria-hidden className="text-xl text-brass transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-sm leading-6 text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl bg-deep p-8 text-cream sm:p-12">
          <p className="eyebrow eyebrow-line text-cream/80">No chasing</p>
          <h2 className="mt-5 max-w-2xl break-words font-serif text-[clamp(1.9rem,6vw,3rem)] text-cream">Ready for a headcount you can trust?</h2>
          <p className="mt-4 max-w-xl text-cream/75">Download the template, fill in your guests and event, and upload it. Invitations go out the moment you confirm.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/events/new" className={primaryLinkClass}><Sprout size={14} aria-hidden /> Upload a guest list</Link>
            <Link href="/dashboard" className={ctaGhost}>Open dashboard <ArrowRight size={14} aria-hidden /></Link>
            <a href="/api/template" className={ctaGhost}><Download size={14} aria-hidden /> Template</a>
          </div>
        </div>
      </section>
    </>
  );
}
