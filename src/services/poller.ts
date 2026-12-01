import { inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { inboundMessages } from "@/db/schema";
import { flags } from "@/lib/config";
import { audit } from "./audit";
import { createEventFromUpload } from "./events";
import { fetchAttachment, fetchMessage, gmailConnected, listRecentIds } from "./gmail";
import { ingestInbound } from "./inbound";
import { getSetting, setSetting } from "./settings";

const ownAddresses = () => {
  const out = new Set<string>();
  const inbox = process.env.GMAIL_INBOX_ADDRESS?.toLowerCase();
  if (inbox) out.add(inbox);
  const m = /<([^>]+)>/.exec(process.env.MAIL_FROM ?? "")?.[1] ?? process.env.MAIL_FROM;
  if (m && m.includes("@")) out.add(m.toLowerCase());
  return out;
};

/** Read new Gmail messages into inbound_messages (and, if enabled, host intake by email). Never throws. */
export async function pollGmail(): Promise<{ polled: number; error?: string }> {
  try {
    if (!(await gmailConnected())) return { polled: 0 };
    const startedAt = Math.floor(Date.now() / 1000);
    const last = Number(await getSetting("gmail_last_poll")) || startedAt - 24 * 3600;
    const ids = await listRecentIds(Math.max(0, last - 300));
    if (!ids.length) { await setSetting("gmail_last_poll", String(startedAt)); return { polled: 0 }; }
    const known = await getDb().select({ g: inboundMessages.gmailId }).from(inboundMessages).where(inArray(inboundMessages.gmailId, ids));
    const have = new Set(known.map((k) => k.g));
    const own = ownAddresses();
    let polled = 0;
    for (const id of ids.filter((x) => !have.has(x)).slice(0, 25)) {
      const m = await fetchMessage(id);
      // skip our own outgoing mail, but a tagged message is a guest reply even when it comes from the owner's mailbox
      if (own.has(m.fromAddr) && !m.tag) continue;
      // host intake: an .xlsx attachment that is not a reply to one of our emails
      const xlsx = m.attachments.find((a) => /\.xlsx$/i.test(a.filename));
      if (xlsx && !m.tag && flags.enableEmailIntake()) {
        const buf = await fetchAttachment(m.id, xlsx.attachmentId);
        const r = await createEventFromUpload({ buffer: buf, filename: xlsx.filename, uploaderEmail: m.fromAddr, source: "email", notifyUploaderOnly: true });
        await getDb().insert(inboundMessages).values({
          gmailId: m.id, source: "gmail", eventRun: r.run_id, fromAddr: m.fromAddr, subject: m.subject, rawText: "[host intake: xlsx attachment]", cleanText: "",
          matchStatus: "matched", receivedAt: m.receivedAt, processed: true, note: r.ok ? "host intake: event created" : "host intake: validation failed, sender notified",
        }).onConflictDoNothing();
        await audit(r.run_id, "intake", "email_intake", { ok: r.ok, issues: r.issues.filter((i) => i.severity === "error").length });
        polled++;
        continue;
      }
      // privacy: only keep mail that is clearly a reply to us (plus tag, or an [EVENT-ID] marker in the subject); ignore the rest of the mailbox
      if (!m.tag && !/\[[^\]]{1,64}\]/.test(m.subject)) continue;
      await ingestInbound({ source: "gmail", gmailId: m.id, from: m.fromAddr, subject: m.subject, body: m.body, receivedAt: m.receivedAt, headers: m.headers, tag: m.tag });
      polled++;
    }
    await setSetting("gmail_last_poll", String(startedAt));
    return { polled };
  } catch (e) {
    await audit(null, "poller", "gmail_poll_error", { error: (e as Error).message.slice(0, 200) });
    return { polled: 0, error: (e as Error).message };
  }
}
