import { decrypt, encrypt } from "@/lib/crypto";
import { deleteSetting, getSetting, setSetting } from "./settings";
import { withBackoff } from "@/lib/util";

const SCOPE = "https://www.googleapis.com/auth/gmail.modify";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export function oauthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
}

export function buildAuthUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: process.env.GOOGLE_REDIRECT_URI ?? "",
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(code: string) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: process.env.GOOGLE_REDIRECT_URI ?? "",
      grant_type: "authorization_code",
    }),
  });
  const j = (await res.json()) as { refresh_token?: string; access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !j.refresh_token) throw new Error(j.error_description || j.error || "Google did not return a refresh token");
  await setSetting("gmail_refresh_token", encrypt(j.refresh_token));
  await setSetting("gmail_connected_at", new Date().toISOString());
  await deleteSetting("gmail_token_error");
  return j.access_token ?? null;
}

let cached: { token: string; exp: number } | null = null;

export async function gmailConnected(): Promise<boolean> {
  try { return Boolean(await getSetting("gmail_refresh_token")); } catch { return false; }
}

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 30_000) return cached.token;
  const enc = await getSetting("gmail_refresh_token");
  if (!enc) throw new Error("Gmail is not connected");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: decrypt(enc),
      grant_type: "refresh_token",
    }),
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token) {
    await setSetting("gmail_token_error", j.error ?? `http ${res.status}`);
    throw new Error(`Gmail token refresh failed: ${j.error ?? res.status}`);
  }
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  await deleteSetting("gmail_token_error");
  return cached.token;
}

async function gfetch(path: string, init?: RequestInit) {
  return withBackoff(async () => {
    const res = await fetch(`${API}${path}`, { ...init, headers: { ...(init?.headers ?? {}), authorization: `Bearer ${await accessToken()}` } });
    if (res.status === 401) cached = null;
    if (res.status === 429 || res.status >= 500) throw new Error(`gmail ${res.status}`);
    return res;
  }, { retries: 3, baseMs: 800 });
}

export type GmailMessage = {
  id: string;
  from: string;
  fromAddr: string;
  subject: string;
  receivedAt: Date;
  headers: Record<string, string>;
  body: string;
  attachments: { filename: string; attachmentId: string }[];
  tag: { runCode: string; position: number } | null;
};

type Part = { mimeType?: string; filename?: string; body?: { data?: string; attachmentId?: string }; parts?: Part[] };

const b64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function collect(part: Part, out: { text: string[]; html: string[]; atts: { filename: string; attachmentId: string }[] }) {
  if (part.filename && part.body?.attachmentId) out.atts.push({ filename: part.filename, attachmentId: part.body.attachmentId });
  else if (part.mimeType === "text/plain" && part.body?.data) out.text.push(b64(part.body.data));
  else if (part.mimeType === "text/html" && part.body?.data) out.html.push(b64(part.body.data));
  part.parts?.forEach((p) => collect(p, out));
}

export function htmlToText(h: string) {
  return h.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
}

export function parseTag(headers: Record<string, string>): { runCode: string; position: number } | null {
  const blob = ["delivered-to", "x-original-to", "to", "cc", "envelope-to"].map((k) => headers[k] ?? "").join(" ");
  const m = /\+([0-9a-f]{6})\.(\d+)@/i.exec(blob);
  return m ? { runCode: m[1].toLowerCase(), position: Number(m[2]) } : null;
}

export async function listRecentIds(sinceEpochSec: number, max = 40): Promise<string[]> {
  const q = encodeURIComponent(`in:inbox after:${sinceEpochSec}`);
  const res = await gfetch(`/messages?q=${q}&maxResults=${max}`);
  if (!res.ok) throw new Error(`gmail list ${res.status}`);
  const j = (await res.json()) as { messages?: { id: string }[] };
  return (j.messages ?? []).map((m) => m.id);
}

export async function fetchMessage(id: string): Promise<GmailMessage> {
  const res = await gfetch(`/messages/${id}?format=full`);
  if (!res.ok) throw new Error(`gmail get ${res.status}`);
  const j = (await res.json()) as { internalDate?: string; payload?: Part & { headers?: { name: string; value: string }[] } };
  const headers: Record<string, string> = {};
  for (const h of j.payload?.headers ?? []) headers[h.name.toLowerCase()] = headers[h.name.toLowerCase()] ? headers[h.name.toLowerCase()] + ", " + h.value : h.value;
  const out = { text: [] as string[], html: [] as string[], atts: [] as { filename: string; attachmentId: string }[] };
  if (j.payload) collect(j.payload, out);
  const body = out.text.length ? out.text.join("\n") : htmlToText(out.html.join("\n"));
  const from = headers["from"] ?? "";
  const fromAddr = (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
  return {
    id, from, fromAddr, subject: headers["subject"] ?? "", headers, body, attachments: out.atts,
    receivedAt: new Date(Number(j.internalDate ?? Date.now())), tag: parseTag(headers),
  };
}

export async function fetchAttachment(messageId: string, attachmentId: string): Promise<Buffer> {
  const res = await gfetch(`/messages/${messageId}/attachments/${attachmentId}`);
  if (!res.ok) throw new Error(`gmail attachment ${res.status}`);
  const j = (await res.json()) as { data: string };
  return Buffer.from(j.data.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/** Gmail-API sender (MAIL_PROVIDER=gmail fallback). */
function fromHeader(from: string): string {
  const inbox = process.env.GMAIL_INBOX_ADDRESS;
  if (!inbox) return from;
  const name = (/^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/.exec(from)?.[1] ?? "Basil & Brass Events").trim() || "Basil & Brass Events";
  return `"${name.replace(/"/g, "")}" <${inbox}>`;
}

export async function sendRaw(msg: { from: string; to: string; subject: string; text: string; html?: string | null; replyTo?: string | null }): Promise<string> {
  const boundary = "bb_" + Math.random().toString(36).slice(2);
  const enc = (s: string) => `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
  const lines = [
    // Gmail only sends as the connected account, so keep the display name and use the account's own address
    `From: ${fromHeader(msg.from)}`,
    `To: ${msg.to}`,
    ...(msg.replyTo ? [`Reply-To: ${msg.replyTo}`] : []),
    `Subject: ${enc(msg.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(msg.text, "utf8").toString("base64"),
    ...(msg.html ? [`--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", Buffer.from(msg.html, "utf8").toString("base64")] : []),
    `--${boundary}--`,
  ];
  const raw = Buffer.from(lines.join("\r\n")).toString("base64url");
  const res = await gfetch("/messages/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ raw }) });
  const j = (await res.json()) as { id?: string; error?: { message?: string } };
  if (!res.ok || !j.id) throw new Error(j.error?.message ?? `gmail send ${res.status}`);
  return j.id;
}
