import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Archivo_Black, Manrope, Space_Mono } from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import { LogoMark, Wordmark } from "@/components/Brand";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const archivo = Archivo_Black({ variable: "--font-archivo", subsets: ["latin"], weight: "400" });
const spaceMono = Space_Mono({ variable: "--font-space-mono", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Basil & Brass Events",
  description: "RSVP and headcount agent: upload a guest list, get a reliable headcount and dietary summary back.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const sha = (process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7);
  return (
    <html lang="en" className={`${manrope.variable} ${archivo.variable} ${spaceMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-bg text-ink">
        <Suspense fallback={<header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(24,45,30,0.93)]"><div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6"><LogoMark size={40} /><Wordmark /></div></header>}>
          <SiteHeader />
        </Suspense>
        <main className="flex-1">{children}</main>
        <footer className="bg-deep text-cream">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-3"><LogoMark size={44} /><span className="font-serif text-xl">BASIL &amp; BRASS</span></div>
              <p className="mt-4 max-w-xs text-sm text-cream/75">Guest lists in, one reliable headcount out. Nobody on the team chases a single guest.</p>
            </div>
            <div>
              <p className="eyebrow text-brass">Explore</p>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link className="hover:text-brass" href="/">Home</Link></li>
                <li><Link className="hover:text-brass" href="/dashboard">Dashboard</Link></li>
                <li><Link className="hover:text-brass" href="/events/new">New event</Link></li>
                <li><Link className="hover:text-brass" href="/evals">Evals</Link></li>
                <li><Link className="hover:text-brass" href="/settings">Settings</Link></li>
              </ul>
            </div>
            <div>
              <p className="eyebrow text-brass">Good to know</p>
              <ul className="mt-3 space-y-2 text-sm text-cream/75">
                <li>Public demo, no login.</li>
                <li>Emails go to guests and host only.</li>
                <li>Never to the caterer.</li>
              </ul>
            </div>
          </div>
          <div className="border-t border-white/10 py-4 text-center"><span className="eyebrow !text-[0.62rem] text-cream/60">Build {sha} &middot; Asia/Kolkata</span></div>
        </footer>
      </body>
    </html>
  );
}
