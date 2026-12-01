import { formatIST } from "@/lib/time";
import type { Issue } from "./types";

export type Rendered = { subject: string; text: string; html: string };
type EventCtx = { eventId: string; eventName: string; deadline: Date | null; hostNote?: string | null };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nl2br = (s: string) => esc(s).replace(/\n/g, "<br>");
export const firstName = (name: string) => (name.trim().split(/\s+/)[0] || "there");
const tag = (eventId: string) => `[${eventId}]`;
const sig = "Basil & Brass Events";

const logoUrl = () => `${(process.env.APP_BASE_URL || "https://basil-brass-events-teal.vercel.app").replace(/\/$/, "")}/logo.png`;

function wrap(title: string, bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#FAF6EE;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF6EE;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="height:3px;background:#B08D57;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:18px 4px 0 4px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;"><img src="${logoUrl()}" width="40" height="40" alt="" style="display:block;border:0;border-radius:6px;"></td><td style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#1F3D2B;font-weight:700;">Basil &amp; Brass Events</td></tr></table></td></tr>
<tr><td style="padding:20px 4px 8px 4px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:30px;color:#1F3D2B;">${esc(title)}</td></tr>
<tr><td style="padding:4px 4px 24px 4px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:24px;color:#1B1B18;">${bodyHtml}
<p style="margin:24px 0 0 0;color:#1F3D2B;">Warmly,<br><strong>${esc(sig)}</strong></p></td></tr>
</table></td></tr></table></body></html>`;
}

const asks = (compact = false) => (compact
  ? ["1) Will you be joining us?", "2) Are you bringing anyone, and how many?", "3) Any dietary requirements for you and anyone with you?"]
  : ["1) Will you be joining us?", "2) Are you bringing anyone, and how many?", "3) Any dietary requirements for you and anyone with you?"]);
const asksHtml = () => `<ol style="margin:12px 0 12px 20px;padding:0;">${asks().map((a) => `<li style="margin:4px 0;">${esc(a.replace(/^\d\)\s*/, ""))}</li>`).join("")}</ol>`;

export function invite(ctx: EventCtx, guestName: string, isVip: boolean): Rendered {
  const dl = formatIST(ctx.deadline);
  const vip = isVip ? "You're on our priority guest list, so your reply matters most to us. " : "";
  const note = ctx.hostNote?.trim() ? `\n\nA note from your host: ${ctx.hostNote.trim()}` : "";
  const text = `Hi ${firstName(guestName)},

We'd love to have you at ${ctx.eventName}. ${vip}Just reply to this email and tell us:

${asks().join("\n")}

Reply in your own words. "Yes, plus my wife, she's vegetarian" works perfectly. We close the guest list at ${dl} IST.${note}

Warmly,
${sig}`;
  const html = wrap(`You're invited to ${ctx.eventName}`,
    `<p style="margin:0 0 12px 0;">Hi ${esc(firstName(guestName))},</p>
<p style="margin:0 0 12px 0;">We'd love to have you at <strong>${esc(ctx.eventName)}</strong>. ${esc(vip)}Just reply to this email and tell us:</p>${asksHtml()}
<p style="margin:0 0 12px 0;">Reply in your own words. <em>&ldquo;Yes, plus my wife, she's vegetarian&rdquo;</em> works perfectly. We close the guest list at <strong>${esc(dl)} IST</strong>.</p>
${ctx.hostNote?.trim() ? `<p style="margin:12px 0;padding:10px 12px;border-left:3px solid #B08D57;background:#fff;">A note from your host: ${nl2br(ctx.hostNote.trim())}</p>` : ""}`);
  return { subject: `${tag(ctx.eventId)} You're invited: ${ctx.eventName}. Please RSVP by ${dl} IST`, text, html };
}

export function reminder1(ctx: EventCtx, guestName: string): Rendered {
  const dl = formatIST(ctx.deadline);
  const text = `Hi ${firstName(guestName)},

A gentle nudge: we haven't heard from you yet about ${ctx.eventName}. Could you reply and tell us:

${asks().join("\n")}

A one-line answer is perfect. The guest list closes at ${dl} IST.

Warmly,
${sig}`;
  const html = wrap("A gentle nudge",
    `<p style="margin:0 0 12px 0;">Hi ${esc(firstName(guestName))},</p>
<p style="margin:0 0 12px 0;">We haven't heard from you yet about <strong>${esc(ctx.eventName)}</strong>. Could you reply and tell us:</p>${asksHtml()}
<p style="margin:0;">A one-line answer is perfect. The guest list closes at <strong>${esc(dl)} IST</strong>.</p>`);
  return { subject: `${tag(ctx.eventId)} A gentle nudge: are you joining us for ${ctx.eventName}?`, text, html };
}

export function reminder2(ctx: EventCtx, guestName: string): Rendered {
  const dl = formatIST(ctx.deadline);
  const text = `Hi ${firstName(guestName)},

Last call for ${ctx.eventName}. RSVPs close at ${dl} IST. Just reply with:

${asks().join("\n")}

Warmly,
${sig}`;
  const html = wrap("Last call",
    `<p style="margin:0 0 12px 0;">Hi ${esc(firstName(guestName))},</p>
<p style="margin:0 0 12px 0;">Last call for <strong>${esc(ctx.eventName)}</strong>. RSVPs close at <strong>${esc(dl)} IST</strong>. Just reply with:</p>${asksHtml()}`);
  return { subject: `${tag(ctx.eventId)} Last call: RSVP closes at ${dl} IST`, text, html };
}

export function clarification(ctx: EventCtx, guestName: string, unclear: { attendance: boolean; plusOnes: boolean }): Rendered {
  const parts: string[] = [];
  if (unclear.attendance) parts.push("whether you'll be joining us");
  if (unclear.plusOnes) parts.push("how many people you'll be bringing");
  if (!parts.length) parts.push("whether you'll be joining us");
  const what = parts.join(" and ");
  const text = `Hi ${firstName(guestName)},

Thanks for getting back to us about ${ctx.eventName}. We just need one thing cleared up so we get your seat right: we weren't quite sure about ${what}.

Could you reply with a plain answer, for example "Yes, just me" or "Yes, plus 2" or "Sorry, can't make it"? This is the only follow-up we'll send.

Warmly,
${sig}`;
  const html = wrap("One quick thing",
    `<p style="margin:0 0 12px 0;">Hi ${esc(firstName(guestName))},</p>
<p style="margin:0 0 12px 0;">Thanks for getting back to us about <strong>${esc(ctx.eventName)}</strong>. We just need one thing cleared up so we get your seat right: we weren't quite sure about ${esc(what)}.</p>
<p style="margin:0 0 12px 0;">Could you reply with a plain answer, for example <em>&ldquo;Yes, just me&rdquo;</em>, <em>&ldquo;Yes, plus 2&rdquo;</em> or <em>&ldquo;Sorry, can't make it&rdquo;</em>? This is the only follow-up we'll send.</p>`);
  return { subject: `${tag(ctx.eventId)} One quick thing, so we get your seat right`, text, html };
}

export function waitlist(ctx: EventCtx, guestName: string): Rendered {
  const text = `Hi ${firstName(guestName)},

Thank you for replying. The venue is full, so we can't confirm a seat for ${ctx.eventName} right now and you're on the waitlist. We'll come back to you if a place opens up. No need to reply.

Warmly,
${sig}`;
  const html = wrap("You're on the waitlist",
    `<p style="margin:0 0 12px 0;">Hi ${esc(firstName(guestName))},</p>
<p style="margin:0;">Thank you for replying. The venue is full, so we can't confirm a seat for <strong>${esc(ctx.eventName)}</strong> right now and you're on the waitlist. We'll come back to you if a place opens up. No need to reply.</p>`);
  return { subject: `${tag(ctx.eventId)} You're on the waitlist for ${ctx.eventName}`, text, html };
}

export function lateNote(ctx: EventCtx, guestName: string): Rendered {
  const text = `Hi ${firstName(guestName)},

Thank you for your reply. RSVPs for ${ctx.eventName} have now closed, so we couldn't include this response in the guest list. If it's important, please get in touch with your host directly.

Warmly,
${sig}`;
  const html = wrap("RSVPs have closed",
    `<p style="margin:0 0 12px 0;">Hi ${esc(firstName(guestName))},</p>
<p style="margin:0;">Thank you for your reply. RSVPs for <strong>${esc(ctx.eventName)}</strong> have now closed, so we couldn't include this response in the guest list. If it's important, please get in touch with your host directly.</p>`);
  return { subject: `${tag(ctx.eventId)} RSVPs for ${ctx.eventName} have closed`, text, html };
}

export function hostValidation(eventId: string, eventName: string | null, issues: Issue[], reuploadUrl: string): Rendered {
  const errors = issues.filter((i) => i.severity === "error");
  const loc = (i: Issue) => [i.sheet ? `sheet ${i.sheet}` : null, i.row ? `row ${i.row}` : null, i.column ? `column ${i.column}` : null].filter(Boolean).join(", ");
  const lines = errors.map((i, n) => `${n + 1}. ${loc(i) ? `[${loc(i)}] ` : ""}${i.message}\n   How to fix: ${i.how_to_fix}`);
  const text = `Hello,

We couldn't process the guest list${eventName ? ` for ${eventName}` : ""}. Here is what needs fixing:

${lines.join("\n\n")}

No invitations have been sent.

Please correct the file and upload it again: ${reuploadUrl}

Warmly,
${sig}`;
  const html = wrap("We couldn't process your guest list",
    `<p style="margin:0 0 12px 0;">Here is what needs fixing${eventName ? ` for <strong>${esc(eventName)}</strong>` : ""}:</p>
<ol style="margin:0 0 12px 20px;padding:0;">${errors.map((i) => `<li style="margin:8px 0;">${loc(i) ? `<span style="color:#B08D57;">[${esc(loc(i))}]</span> ` : ""}${esc(i.message)}<br><em>How to fix:</em> ${esc(i.how_to_fix)}</li>`).join("")}</ol>
<p style="margin:0 0 12px 0;"><strong>No invitations have been sent.</strong></p>
<p style="margin:0;">Please correct the file and <a href="${esc(reuploadUrl)}" style="color:#1F3D2B;">upload it again</a>.</p>`);
  return { subject: `[${eventId}] Action needed: we couldn't process your guest list`, text, html };
}

export function hostEscalation(eventId: string, guestId: string, vipName: string, vipEmail: string): Rendered {
  const text = `Hello,

${vipName} (${vipEmail}), one of your VIP guests, has not replied; the RSVP window has closed; they are NOT included in the headcount. Whether to follow up or add them is your call.

Warmly,
${sig}`;
  const html = wrap(`VIP has not replied`,
    `<p style="margin:0;"><strong>${esc(vipName)}</strong> (${esc(vipEmail)}), one of your VIP guests, has not replied; the RSVP window has closed; they are <strong>NOT</strong> included in the headcount. Whether to follow up or add them is your call.</p>`);
  return { subject: `[${eventId}] ESCALATION [${guestId}]`, text, html };
}

/** Subject exactly "[EV-01] Final headcount"; plain-text body is exactly the block. */
export function hostFinal(eventId: string, blockText: string): Rendered {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Final headcount</title></head>
<body style="margin:0;padding:24px 12px;background:#FAF6EE;"><div style="max-width:560px;margin:0 auto;"><div style="height:3px;background:#B08D57;"></div>
<h1 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;color:#1F3D2B;margin:20px 0 12px 0;">Final headcount</h1>
<div style="font-family:Consolas,Menlo,monospace;font-size:14px;line-height:22px;color:#1B1B18;">${nl2br(blockText).replace(/<br><br>/g, "<br><br>")}</div></div></body></html>`;
  return { subject: `[${eventId}] Final headcount`, text: blockText, html };
}

export function catererDraft(eventName: string, eventId: string, blockText: string): string {
  return `DRAFT - never sent by this system

Subject: ${eventName} (${eventId}) - confirmed headcount and dietary requirements

Hello,

Please find the confirmed headcount and dietary requirements for ${eventName}.

${blockText}

Thank you,
Basil & Brass Events`;
}
