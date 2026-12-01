import Image from "next/image";

/** The leaf mark sits on a cream tile so it reads on both the green header and the cream page. */
export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-md bg-[#faf6eb] ${className}`} style={{ width: size, height: size }}>
      <Image src="/logo.png" alt="" width={size} height={size} priority className="h-full w-full object-contain" />
    </span>
  );
}

export function Wordmark({ light = true }: { light?: boolean }) {
  return (
    <span className="flex flex-col whitespace-nowrap leading-none">
      <span className={`font-serif text-[1.05rem] tracking-tight ${light ? "text-cream" : "text-heading"}`}>BASIL &amp; BRASS</span>
      <span className={`eyebrow mt-1 hidden !text-[0.55rem] min-[420px]:block ${light ? "text-cream/70" : "text-muted"}`}>Events &middot; RSVPs, handled</span>
    </span>
  );
}
