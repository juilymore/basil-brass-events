import { Resend } from "resend";
import { gmailConnected, sendRaw } from "./gmail";

export type OutMessage = { from: string; to: string; subject: string; text: string; html?: string | null; replyTo?: string | null };
export type SendResult = { providerId: string };

export class RetryableMailError extends Error {}
export class PermanentMailError extends Error {}

export interface Mailer {
  name: string;
  send(m: OutMessage): Promise<SendResult>;
}

class ResendMailer implements Mailer {
  name = "resend";
  private client: Resend;
  constructor(key: string) { this.client = new Resend(key); }
  async send(m: OutMessage): Promise<SendResult> {
    const { data, error } = await this.client.emails.send({
      from: m.from, to: [m.to], subject: m.subject, text: m.text, html: m.html ?? undefined, replyTo: m.replyTo ?? undefined,
    });
    if (error) {
      const code = (error as { statusCode?: number | null }).statusCode ?? 0;
      if (code === 429 || code >= 500 || code === 0) throw new RetryableMailError(`${error.name}: ${error.message}`);
      throw new PermanentMailError(`${error.name}: ${error.message}`);
    }
    return { providerId: data?.id ?? "unknown" };
  }
}

class GmailMailer implements Mailer {
  name = "gmail";
  async send(m: OutMessage): Promise<SendResult> {
    try { return { providerId: await sendRaw(m) }; }
    catch (e) { throw new RetryableMailError((e as Error).message); }
  }
}

/** Test-only sink: marks mail "sent" without leaving the process. Refused in production. */
class CaptureMailer implements Mailer {
  name = "capture";
  async send(): Promise<SendResult> { return { providerId: "capture-" + Math.random().toString(36).slice(2, 10) }; }
}

export function mailFrom() {
  return process.env.MAIL_FROM || "Basil & Brass Events <onboarding@resend.dev>";
}

/** null => no provider configured: emails stay queued and the dashboard says so. */
const providerName = () => (process.env.MAIL_PROVIDER || "resend").split(/[\s#]/)[0].toLowerCase();

export async function getMailer(): Promise<Mailer | null> {
  const p = providerName();
  if (p === "capture") return process.env.VERCEL_ENV === "production" ? null : new CaptureMailer();
  if (p === "gmail") return (await gmailConnected()) ? new GmailMailer() : null;
  if (process.env.RESEND_API_KEY) return new ResendMailer(process.env.RESEND_API_KEY);
  return null;
}

export async function mailerStatus(): Promise<{ provider: string; ready: boolean }> {
  const p = providerName();
  const m = await getMailer();
  return { provider: p, ready: Boolean(m) };
}

/** Reply-To with a plus tag so replies carry run + guest (brief section 3). */
export function replyToFor(runCode: string, position: number): string | undefined {
  const inbox = process.env.GMAIL_INBOX_ADDRESS;
  if (!inbox || !inbox.includes("@")) return undefined;
  const [l, d] = inbox.split("@");
  return `${l}+${runCode}.${position}@${d}`;
}
export const plainInbox = () => process.env.GMAIL_INBOX_ADDRESS || undefined;
