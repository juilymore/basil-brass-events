import type { Metadata } from "next";
import Link from "next/link";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Basil & Brass Events",
  description: "RSVP and headcount agent: upload a guest list, get a reliable headcount and dietary summary back.",
};

const nav = [
  { href: "/", label: "Events" },
  { href: "/events/new", label: "New event" },
  { href: "/evals", label: "Evals" },
  { href: "/settings", label: "Settings" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  const sha = (process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7);
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-bg text-ink">
        <header className="border-b border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
            <Link href="/" className="group flex items-center gap-3">
              <span className="h-6 w-1 rounded-full bg-brass transition-all group-hover:h-7" aria-hidden />
              <span className="font-serif text-xl text-heading">Basil &amp; Brass <span className="text-brass">Events</span></span>
            </Link>
            <nav aria-label="Main" className="flex gap-1 text-sm">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 text-muted transition hover:bg-line/60 hover:text-ink">{n.label}</Link>
              ))}
            </nav>
          </div>
        </header>
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</div>
        <footer className="border-t border-line py-6 text-center text-xs text-muted">
          Basil &amp; Brass Events &middot; build <code className="font-mono">{sha}</code> &middot; Public demo, no login: anyone with the link can use it.
        </footer>
      </body>
    </html>
  );
}
