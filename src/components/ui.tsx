import type { ReactNode } from "react";
import { Crown, Sprout, TriangleAlert } from "lucide-react";

/** Page container: pages own their width so the home hero can run full-bleed. */
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 ${className}`}>{children}</div>;
}

/** "01 / SECTION" mono label with the template's leading rule. */
export function SectionLabel({ n, children }: { n?: string; children: ReactNode }) {
  return <p className="eyebrow eyebrow-line text-muted">{n ? `${n} / ` : ""}{children}</p>;
}

const chip = "eyebrow inline-flex items-center gap-1.5 whitespace-nowrap rounded-[0.2rem] px-2.5 py-1.5 !text-[0.62rem]";

const STATUS_STYLE: Record<string, string> = {
  "Details received": "bg-[#e6dcc9] text-[#4a4636] dark:bg-[#24493a] dark:text-[#e6dfc9]",
  "Missing details - sent to host": "bg-[#f6d3dd] text-[#8d1f42] dark:bg-[#5a2236] dark:text-[#f6c2d1]",
  "Details confirmed": "bg-[#d9e8de] text-[#183d2b] dark:bg-[#23503a] dark:text-[#cfe8d8]",
  "Guest emails sent": "bg-[#d6e4ea] text-[#1f4a5e] dark:bg-[#1f4455] dark:text-[#c5dfeb]",
  "Collecting RSVPs": "bg-[#fbe3b6] text-[#6b4306] dark:bg-[#5a4313] dark:text-[#f6dba0]",
  "Guests finalised": "bg-[#e4d7ee] text-[#4a2f6b] dark:bg-[#40305c] dark:text-[#dccdf0]",
  "Event ready": "bg-[#183d2b] text-[#f7ebdd] dark:bg-[#f4a93b] dark:text-[#183d2b]",
};

export function StatusChip({ status }: { status: string }) {
  return (
    <span className={`${chip} ${STATUS_STYLE[status] ?? "bg-line text-ink"}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {status}
    </span>
  );
}

const STATE_STYLE: Record<string, string> = {
  ATTENDING: "bg-[#d9e8de] text-[#183d2b] dark:bg-[#23503a] dark:text-[#cfe8d8]",
  DECLINED: "bg-[#e8dfd0] text-[#5d5a4e] dark:bg-[#2c5340] dark:text-[#d6d0be]",
  OPTED_OUT: "bg-[#f6d3dd] text-[#8d1f42] dark:bg-[#5a2236] dark:text-[#f6c2d1]",
  WAITLISTED: "bg-[#fbe3b6] text-[#6b4306] dark:bg-[#5a4313] dark:text-[#f6dba0]",
  NO_REPLY: "bg-[#f6d3dd] text-[#8d1f42] dark:bg-[#5a2236] dark:text-[#f6c2d1]",
  INVITED: "bg-[#d6e4ea] text-[#1f4a5e] dark:bg-[#1f4455] dark:text-[#c5dfeb]",
  CLARIFYING: "bg-[#fbe3b6] text-[#6b4306] dark:bg-[#5a4313] dark:text-[#f6dba0]",
  UNCLEAR_FINAL: "bg-[#e8dfd0] text-[#5d5a4e] dark:bg-[#2c5340] dark:text-[#d6d0be]",
};
export function StateChip({ state }: { state: string | null }) {
  if (!state) return <span className="text-muted">-</span>;
  return <span className={`${chip} ${STATE_STYLE[state] ?? "bg-line"}`}>{state.replace("_", " ")}</span>;
}

export function VipBadge() {
  return (
    <span className="eyebrow inline-flex items-center gap-1 rounded-[0.2rem] border border-brass px-1.5 py-0.5 !text-[0.58rem] text-[#9a5f06] dark:text-brass">
      <Crown size={10} aria-hidden /> VIP
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface p-5 ${className}`}>{children}</div>;
}

export function Ring({ value, total, size = 44 }: { value: number; total: number; size?: number }) {
  const r = (size - 6) / 2, c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${value} of ${total} replied`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--green)" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset .7s ease-out" }} />
      </svg>
      <span className="eyebrow absolute inset-0 grid place-items-center !text-[0.6rem] tabular-nums">{value}/{total}</span>
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-green/15 text-green sway" aria-hidden>{icon ?? <Sprout size={22} />}</div>
      <p className="font-serif text-2xl text-heading">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-pink/50 bg-pink/10 px-4 py-3 text-sm text-[#8d1f42] dark:text-[#f6c2d1]">
      <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
      <span>{message}{onRetry && <button onClick={onRetry} className="ml-3 underline">Retry</button>}</span>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-line/70 ${className}`} />;
}

export function Button({ children, onClick, disabled, variant = "primary", type = "button", className = "" }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "ghost"; type?: "button" | "submit"; className?: string;
}) {
  const base = "eyebrow inline-flex items-center justify-center gap-2 rounded-[0.2rem] px-5 py-3 font-bold transition-all duration-200 ease-out hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50";
  const v = variant === "primary"
    ? "bg-brass text-[#20372b] hover:bg-[#ffbb55] hover:shadow-[0_6px_0_-2px_rgba(24,61,43,0.35)]"
    : "border border-ink/30 bg-transparent text-ink hover:border-brass hover:bg-brass/10";
  return <button type={type} onClick={onClick} disabled={disabled} className={`${base} ${v} ${className}`}>{children}</button>;
}

/** Link styled as the primary button (for Next <Link>). */
export const primaryLinkClass = "eyebrow inline-flex items-center justify-center gap-2 rounded-[0.2rem] bg-brass px-5 py-3 font-bold text-[#20372b] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#ffbb55]";
export const ghostLinkClass = "eyebrow inline-flex items-center justify-center gap-2 rounded-[0.2rem] border border-ink/30 px-5 py-3 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-brass hover:bg-brass/10";
