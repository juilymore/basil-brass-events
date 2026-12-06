"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarHeart, ClipboardCheck, House, Settings, Sprout } from "lucide-react";
import { LogoMark, Wordmark } from "./Brand";

const nav = [
  { href: "/", label: "Home", Icon: House },
  { href: "/dashboard", label: "Dashboard", Icon: CalendarHeart },
  { href: "/evals", label: "Evals", Icon: ClipboardCheck },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export default function SiteHeader() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : href === "/dashboard" ? path.startsWith("/dashboard") || (path.startsWith("/events/") && path !== "/events/new") : path.startsWith(href));
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(24,45,30,0.93)] text-cream backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="group flex items-center gap-3" aria-label="Basil & Brass Events, home">
          <LogoMark size={40} className="transition-transform duration-300 group-hover:rotate-6" />
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          {nav.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
              className={`eyebrow hidden items-center gap-2 px-3 py-3 transition-colors duration-150 md:inline-flex ${active(href) ? "text-brass" : "text-cream/80 hover:text-cream"}`}>
              <Icon size={14} aria-hidden /> {label}
            </Link>
          ))}
          <Link href="/events/new" className="eyebrow inline-flex items-center gap-2 border border-cream/40 px-4 py-3 text-cream transition-all duration-200 hover:border-brass hover:bg-brass hover:text-[#20372b]">
            <Sprout size={14} aria-hidden /> New event
          </Link>
        </nav>
      </div>
      {/* compact nav for phones */}
      <div className="flex justify-around border-t border-white/10 px-2 md:hidden">
        {nav.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={`eyebrow inline-flex items-center gap-1.5 px-2 py-3 !text-[0.64rem] !tracking-[0.1em] ${active(href) ? "text-brass" : "text-cream/80"}`}>
            <Icon size={14} aria-hidden /> {label}
          </Link>
        ))}
      </div>
    </header>
  );
}
