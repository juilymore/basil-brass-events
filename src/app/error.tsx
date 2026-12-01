"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <div className="mx-auto mb-6 h-1 w-16 bg-brass" />
      <h1 className="font-serif text-3xl text-heading">Something slipped</h1>
      <p className="mt-2 text-muted">This page hit a snag. Nothing was sent to any guest because of it.</p>
      <button onClick={reset} className="mt-6 rounded-xl bg-[#1f3d2b] px-4 py-2.5 text-sm font-medium text-[#faf6ee] dark:bg-[#c9a56a] dark:text-[#0f1a14]">Try again</button>
    </div>
  );
}
