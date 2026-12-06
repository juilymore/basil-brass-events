import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <div className="mx-auto mb-6 h-1 w-16 bg-brass" />
      <h1 className="font-serif text-3xl text-heading">We couldn&apos;t find that page</h1>
      <p className="mt-2 text-muted">The link may be old, or the event may have been replaced by a newer upload.</p>
      <Link href="/dashboard" className="mt-6 inline-block underline">Back to events</Link>
    </div>
  );
}
