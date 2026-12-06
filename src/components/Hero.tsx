import Link from "next/link";
import { BookOpen, ClipboardCheck, FileSpreadsheet, LayoutDashboard, MailCheck, MessagesSquare, Salad, Sprout, Users } from "lucide-react";
import { ghostLinkClass, primaryLinkClass, SectionLabel } from "./ui";

const steps = [
  { Icon: FileSpreadsheet, t: "Upload the list", d: "One Excel file: guests and the event. We check every row before anyone is emailed." },
  { Icon: MailCheck, t: "We invite and nudge", d: "Everyone is asked once; the silent ones get a gentle reminder. Two at most." },
  { Icon: MessagesSquare, t: "We read the replies", d: "“Yes, plus my wife, she’s vegetarian” is understood, in English or Hinglish." },
  { Icon: ClipboardCheck, t: "You get one number", d: "A single Final headcount email with seats, waitlist and dietary counts." },
];

const ticker = ["RSVPs without the chasing", "VIPs seated first", "Plus-ones counted", "Dietary needs noted", "Never over capacity", "Never emails the caterer"];

export default function Hero() {
  return (
    <>
      <section className="relative overflow-hidden bg-deep text-cream">
        {/* decorative: a slowly turning sun of leaves, like the template's agave burst */}
        <svg aria-hidden className="sun pointer-events-none absolute -right-24 -top-24 h-[28rem] w-[28rem] text-brass/25" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1.5">
          {Array.from({ length: 16 }).map((_, i) => <path key={i} d="M100 100 C 96 60, 100 30, 100 6 C 104 30, 104 60, 100 100" transform={`rotate(${i * 22.5} 100 100)`} />)}
          <circle cx="100" cy="100" r="9" />
        </svg>
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
          <p className="eyebrow eyebrow-line arrive arrive-1 text-cream/80">A little Pune. A lot of dinners.</p>
          <h1 className="arrive arrive-2 mt-6 font-serif text-[clamp(2.6rem,10vw,8.5rem)] break-words leading-[0.92] text-cream">
            Headcount,<br />
            handled.
          </h1>
          <p className="eyebrow arrive arrive-3 mt-8 max-w-xl !text-[0.72rem] leading-6 text-cream/75">Guest lists in. Replies read. One reliable number out.</p>
          <div className="arrive arrive-4 mt-10 flex flex-wrap gap-3">
            <Link href="/dashboard" className={primaryLinkClass}><LayoutDashboard size={14} aria-hidden /> Open dashboard</Link>
            <a href="#tutorial" className={`${ghostLinkClass} !border-cream/40 !text-cream hover:!bg-cream/10`}><BookOpen size={14} aria-hidden /> How to use</a>
            <Link href="/events/new" className={`${ghostLinkClass} !border-cream/40 !text-cream hover:!bg-cream/10`}><Sprout size={14} aria-hidden /> Start an event</Link>
          </div>
        </div>
        <div className="overflow-hidden border-y border-white/10 bg-black/15 py-3" aria-hidden>
          <div className="marquee-track">
            {[...ticker, ...ticker].map((t, i) => (
              <span key={i} className="eyebrow mx-6 inline-flex items-center gap-6 whitespace-nowrap !text-[0.65rem] text-cream/70">{t}<Salad size={12} className="text-brass" /></span>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
        <SectionLabel n="01">How it works</SectionLabel>
        <h2 className="reveal mt-4 max-w-2xl break-words font-serif text-[clamp(1.9rem,6.5vw,3.25rem)] text-heading">No chasing. No spreadsheets. No guesswork.</h2>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ Icon, t, d }, i) => (
            <li key={t} className="reveal lift group rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-green/15 text-green transition-transform duration-300 group-hover:rotate-6"><Icon size={22} aria-hidden /></span>
                <span className="eyebrow text-muted">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-lg font-extrabold tracking-tight text-heading">{t}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{d}</p>
            </li>
          ))}
        </ol>
        <p className="eyebrow mt-6 inline-flex items-center gap-2 text-muted"><Users size={13} aria-hidden /> Typical dinner: 40 to 120 guests</p>
      </section>
    </>
  );
}
