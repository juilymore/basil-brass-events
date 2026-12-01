export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6">
      <div className="h-1 w-16 bg-brass" />
      <h1 className="mt-6 font-serif text-5xl text-heading">Basil &amp; Brass Events</h1>
      <p className="mt-4 text-lg text-ink">
        RSVP and headcount agent. Upload a guest list, get a reliable headcount and dietary summary back.
      </p>
      <p className="mt-8 text-sm text-muted">
        Status: scaffold live. See{" "}
        <a className="underline underline-offset-2" href="/api/health">
          /api/health
        </a>
        .
      </p>
    </main>
  );
}
