import { GoogleGenAI } from "@google/genai";
import { sql } from "drizzle-orm";
import { dbConfigured, getDb } from "@/db/client";
import { json, safe } from "@/lib/http";
import { gmailConnected, oauthConfigured } from "@/services/gmail";
import { mailerStatus } from "@/services/mailer";
import { getSetting } from "@/services/settings";

/** Environment health for /settings. Never returns secrets. */
export const GET = safe(async (req: Request) => {
  const probe = new URL(req.url).searchParams.get("probe") === "1";
  let db = "not_configured";
  if (dbConfigured()) { try { await getDb().execute(sql`select 1`); db = "ok"; } catch { db = "error"; } }
  const mail = await mailerStatus();
  const connected = db === "ok" ? await gmailConnected() : false;
  let gemini: string = process.env.GEMINI_API_KEY ? "configured" : "not_configured";
  if (probe && process.env.GEMINI_API_KEY) {
    try {
      const r = await new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { apiVersion: "v1beta", timeout: 15_000 } }).models.generateContent({ model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", contents: "Reply with the single word: ok", config: { temperature: 0, maxOutputTokens: 8 } });
      gemini = r.text ? "reachable" : "no_response";
    } catch { gemini = "unreachable"; }
  }
  return json({
    ok: true,
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
    db,
    gmail: { oauth_configured: oauthConfigured(), connected, inbox: process.env.GMAIL_INBOX_ADDRESS ? process.env.GMAIL_INBOX_ADDRESS.replace(/^(.).*(@.*)$/, "$1***$2") : null, token_error: db === "ok" ? await getSetting("gmail_token_error") : null },
    mail: { provider: mail.provider, ready: mail.ready, from_set: Boolean(process.env.MAIL_FROM), resend_key_set: Boolean(process.env.RESEND_API_KEY) },
    gemini: { status: gemini, model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" },
    cron: { secret_set: Boolean(process.env.CRON_SECRET), last_tick_at: db === "ok" ? await getSetting("last_tick_at") : null },
    flags: { late_note: process.env.ENABLE_LATE_NOTE !== "false", email_intake: process.env.ENABLE_EMAIL_INTAKE === "true" },
    env: { app_base_url: process.env.APP_BASE_URL ?? null, vercel_env: process.env.VERCEL_ENV ?? null },
  });
});
