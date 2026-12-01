"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { FileSpreadsheet, PartyPopper, Upload } from "lucide-react";
import { Button, Card, primaryLinkClass, SectionLabel } from "./ui";

type Issue = { severity: "error" | "warning"; sheet: string | null; row: number | null; column: string | null; code: string; message: string; how_to_fix: string };
type Res = {
  ok: boolean; event_id: string | null; run_id: string | null; status: string; issues: Issue[]; message: string; superseded_run?: string | null;
  preview?: { event_name: string; guests: number; vips: number; capacity: number; window_closes_after_minutes: number; reminder_gap_minutes: number; host_email_masked: string };
};

const loc = (i: Issue) => [i.sheet, i.row ? `row ${i.row}` : null, i.column].filter(Boolean).join(" / ");

function IssueList({ issues, kind }: { issues: Issue[]; kind: "error" | "warning" }) {
  const list = issues.filter((i) => i.severity === kind);
  if (!list.length) return null;
  const err = kind === "error";
  return (
    <div className={`rounded-xl border p-4 ${err ? "border-pink/50 bg-pink/10" : "border-brass/40 bg-brass/10"}`}>
      <p className="font-medium">{err ? `${list.length} problem${list.length > 1 ? "s" : ""} to fix` : `${list.length} warning${list.length > 1 ? "s" : ""} (not blocking)`}</p>
      <ul className="mt-2 space-y-2 text-sm">
        {list.map((i, n) => (
          <li key={n}>
            {loc(i) && <span className="mr-2 rounded bg-black/5 px-1.5 py-0.5 font-mono text-xs dark:bg-white/10">{loc(i)}</span>}
            {i.message} <span className="text-muted">How to fix: {i.how_to_fix}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function UploadForm() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [netErr, setNetErr] = useState<string | null>(null);

  const send = async (dry: boolean) => {
    if (!file) return;
    setBusy(true); setNetErr(null);
    const fd = new FormData();
    fd.set("file", file);
    if (email) fd.set("uploader_email", email);
    if (note) fd.set("note", note);
    if (dry) fd.set("dry_run", "1");
    try {
      const r = await fetch("/api/events", { method: "POST", body: fd });
      const j = (await r.json()) as Res;
      setRes({ ...j, issues: j.issues ?? [] });
    } catch {
      setNetErr("Could not reach the server. Check your connection and try again.");
    } finally { setBusy(false); }
  };

  const pick = (f: File | null | undefined) => {
    if (!f) return;
    setFile(f); setRes(null);
  };
  const sent = res && res.run_id && res.ok && !res.preview;

  return (
    <div className="mx-auto max-w-3xl">
      <SectionLabel n="Step 1">Upload</SectionLabel>
      <h1 className="mt-4 font-serif text-4xl text-heading sm:text-5xl">New event</h1>
      <p className="mt-1 text-muted">Upload the Excel file for one event. We check it first and only then email your guests.</p>

      <div className="mt-6 space-y-5">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          className={`grid place-items-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${drag ? "border-brass bg-brass/10" : "border-line bg-surface"}`}
        >
          <div>
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-green/15 text-green" aria-hidden>{file ? <FileSpreadsheet size={22} /> : <Upload size={22} />}</span>
            <p className="font-serif text-xl text-heading">{file ? file.name : "Drop your .xlsx here"}</p>
            <p className="mt-1 text-sm text-muted">{file ? `${(file.size / 1024).toFixed(1)} KB` : "or choose a file. Max 2 MB, up to 500 guests."}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Button variant="ghost" onClick={() => input.current?.click()}>Choose file</Button>
              <a href="/api/template" className="eyebrow inline-flex items-center gap-2 rounded-[0.2rem] border border-ink/30 px-5 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-brass hover:bg-brass/10"><FileSpreadsheet size={14} aria-hidden /> Download template</a>
            </div>
            <input ref={input} type="file" accept=".xlsx" className="sr-only" aria-label="Excel file" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
        </div>

        <Card className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="font-medium">Your email (optional)</span>
            <span className="block text-xs text-muted">Where to report problems if the file has no valid host email.</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-bg px-3 py-2.5 outline-none focus:border-brass" />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium">Note from host (optional)</span>
            <span className="block text-xs text-muted">Date, venue, dress code. Added to the invitation exactly as written. Left out if empty.</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="mt-2 w-full rounded-xl border border-line bg-bg px-3 py-2.5 outline-none focus:border-brass" />
          </label>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Button onClick={() => send(true)} disabled={!file || busy}>{busy ? "Checking..." : "Check file"}</Button>
        </div>

        {netErr && <div role="alert" className="rounded-xl border border-pink/50 bg-pink/10 px-4 py-3 text-sm text-[#8d1f42] dark:text-[#f6c2d1]">{netErr}</div>}

        {res && (
          <div className="space-y-4" aria-live="polite">
            <IssueList issues={res.issues} kind="error" />
            <IssueList issues={res.issues} kind="warning" />
            {!res.ok && <p className="text-sm text-muted">{res.message} Fix the file and check it again. {res.event_id ? "" : "Nothing has been saved under an event ID yet."}</p>}
            {res.ok && res.preview && (
              <Card>
                <p className="font-serif text-2xl text-heading">{res.preview.event_name}</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div><dt className="text-muted">Guests</dt><dd className="text-lg font-medium">{res.preview.guests}</dd></div>
                  <div><dt className="text-muted">VIPs</dt><dd className="text-lg font-medium">{res.preview.vips}</dd></div>
                  <div><dt className="text-muted">Seats</dt><dd className="text-lg font-medium">{res.preview.capacity}</dd></div>
                  <div><dt className="text-muted">Window</dt><dd className="text-lg font-medium">{res.preview.window_closes_after_minutes} min</dd></div>
                </dl>
                <p className="mt-3 text-sm text-muted">Reminder every {res.preview.reminder_gap_minutes} min (max 2). Final report goes to {res.preview.host_email_masked}.</p>
                <Button className="mt-4" onClick={() => send(false)} disabled={busy}>{busy ? "Sending..." : `Send invitations to ${res.preview.guests} guests at their real addresses in the sheet`}</Button>
              </Card>
            )}
            {sent && (
              <Card>
                <p className="font-serif text-2xl text-heading">Invitations are on their way</p>
                <p className="mt-1 text-sm text-muted">{res.message}</p>
                {res.superseded_run && <p className="mt-2 text-sm">An earlier run of {res.event_id} was replaced by this upload.</p>}
                <Link href={`/events/${res.run_id}`} className={`${primaryLinkClass} mt-4`}><PartyPopper size={14} aria-hidden /> Open the event</Link>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
