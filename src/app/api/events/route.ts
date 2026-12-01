import { after } from "next/server";
import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { errorBody, json, limited, safe } from "@/lib/http";
import { createEventFromUpload } from "@/services/events";
import { listEvents } from "@/services/queries";
import { maybeTick, runTick } from "@/services/tick";

export const maxDuration = 60;

export const GET = safe(async () => { after(() => maybeTick()); return json({ ok: true, events: await listEvents() }); });

export const POST = safe(async (req: Request) => {
  if (limited(req, "events", 300)) return json(errorBody("RATE_LIMITED", "Too many requests. Please slow down."), 429);
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.toLowerCase().includes("multipart/form-data")) {
    return json(errorBody("UNSUPPORTED_CONTENT_TYPE", "Send the file as multipart/form-data with a field named \"file\".", "Use curl -F file=@guests.xlsx or an HTML form."), 415);
  }
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES * 2) return json(errorBody("FILE_TOO_LARGE", "The upload is larger than the 2 MB limit.", "Upload a smaller workbook."), 413);

  let form: FormData;
  try { form = await req.formData(); } catch { return json(errorBody("BAD_FORM", "Could not read the upload.", "Send multipart/form-data with a \"file\" field."), 400); }
  const file = form.get("file");
  if (!file || typeof file === "string") return json(errorBody("NO_FILE", "No file was uploaded.", "Attach the Excel template as the \"file\" field."), 400);
  const f = file as File;
  if (f.size > MAX_UPLOAD_BYTES) return json({ ...errorBody("FILE_TOO_LARGE", "The file is larger than 2 MB.", "Upload a smaller workbook."), status: "Details received" }, 413);
  const buffer = Buffer.from(await f.arrayBuffer());
  const url = new URL(req.url);
  const dryRun = ["1", "true", "yes"].includes(String(form.get("dry_run") ?? url.searchParams.get("dry_run") ?? "").toLowerCase());
  const result = await createEventFromUpload({
    buffer, filename: f.name || "upload.xlsx",
    uploaderEmail: String(form.get("uploader_email") ?? "") || null,
    note: String(form.get("note") ?? "") || null,
    dryRun,
  });
  if (result.ok && !dryRun) after(async () => { await runTick().catch(() => {}); });
  if (!result.ok) after(async () => { if (!dryRun) await runTick().catch(() => {}); }); // sends the host's problem report
  return json({ ...result, error: result.ok ? undefined : { code: result.issues.find((i) => i.severity === "error")?.code ?? "INVALID", message: result.message } }, result.ok ? 200 : 422);
});
