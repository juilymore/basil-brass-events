import type { ReactNode } from "react";

const STATUS_STYLE: Record<string, string> = {
  "Details received": "bg-[#e9e4d6] text-[#4a4636] dark:bg-[#2a3b30] dark:text-[#e6dfc9]",
  "Missing details - sent to host": "bg-[#f6dcd3] text-[#7a2e1b] dark:bg-[#4a2a22] dark:text-[#f3c8bb]",
  "Details confirmed": "bg-[#dfe9dc] text-[#1f3d2b] dark:bg-[#23382a] dark:text-[#cfe3cf]",
  "Guest emails sent": "bg-[#dbe7ee] text-[#1f4a5e] dark:bg-[#1f3a47] dark:text-[#c5dfeb]",
  "Collecting RSVPs": "bg-[#f1e6c8] text-[#6b4f12] dark:bg-[#43391d] dark:text-[#ecdcae]",
  "Guests finalised": "bg-[#e3dcef] text-[#3f2f66] dark:bg-[#322a4a] dark:text-[#d8cdee]",
  "Event ready": "bg-[#1f3d2b] text-[#faf6ee] dark:bg-[#c9a56a] dark:text-[#0f1a14]",
};

export function StatusChip({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[status] ?? "bg-line text-ink"}`}>
      {status}
    </span>
  );
}

const STATE_STYLE: Record<string, string> = {
  ATTENDING: "bg-[#dfe9dc] text-[#1f3d2b] dark:bg-[#23382a] dark:text-[#cfe3cf]",
  DECLINED: "bg-[#ece7dc] text-[#5b5a52] dark:bg-[#2a3b30] dark:text-[#cfcab8]",
  OPTED_OUT: "bg-[#f6dcd3] text-[#7a2e1b] dark:bg-[#4a2a22] dark:text-[#f3c8bb]",
  WAITLISTED: "bg-[#f1e6c8] text-[#6b4f12] dark:bg-[#43391d] dark:text-[#ecdcae]",
  NO_REPLY: "bg-[#f6dcd3] text-[#7a2e1b] dark:bg-[#4a2a22] dark:text-[#f3c8bb]",
  INVITED: "bg-[#dbe7ee] text-[#1f4a5e] dark:bg-[#1f3a47] dark:text-[#c5dfeb]",
  CLARIFYING: "bg-[#f1e6c8] text-[#6b4f12] dark:bg-[#43391d] dark:text-[#ecdcae]",
  UNCLEAR_FINAL: "bg-[#ece7dc] text-[#5b5a52] dark:bg-[#2a3b30] dark:text-[#cfcab8]",
};
export function StateChip({ state }: { state: string | null }) {
  if (!state) return <span className="text-muted">-</span>;
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${STATE_STYLE[state] ?? "bg-line"}`}>{state.replace("_", " ")}</span>;
}

export function VipBadge() {
  return <span className="inline-flex rounded-md border border-brass px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brass">VIP</span>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_0_rgba(0,0,0,0.02)] ${className}`}>{children}</div>;
}

export function Ring({ value, total, size = 44 }: { value: number; total: number; size?: number }) {
  const r = (size - 6) / 2, c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${value} of ${total} replied`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--brass)" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset .6s ease" }} />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[11px] font-semibold tabular-nums">{value}/{total}</span>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <p className="font-serif text-xl text-heading">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-[#d9a08f] bg-[#f9e6df] px-4 py-3 text-sm text-[#7a2e1b] dark:border-[#7a4638] dark:bg-[#3a2420] dark:text-[#f3c8bb]">
      {message}
      {onRetry && <button onClick={onRetry} className="ml-3 underline">Retry</button>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-line/70 ${className}`} />;
}

export function Button({ children, onClick, disabled, variant = "primary", type = "button", className = "" }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "ghost"; type?: "button" | "submit"; className?: string;
}) {
  const base = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass disabled:cursor-not-allowed disabled:opacity-50";
  const v = variant === "primary"
    ? "bg-[#1f3d2b] text-[#faf6ee] hover:bg-[#2a5139] dark:bg-[#c9a56a] dark:text-[#0f1a14] dark:hover:bg-[#d7b57d]"
    : "border border-line bg-surface text-ink hover:border-brass";
  return <button type={type} onClick={onClick} disabled={disabled} className={`${base} ${v} ${className}`}>{children}</button>;
}
