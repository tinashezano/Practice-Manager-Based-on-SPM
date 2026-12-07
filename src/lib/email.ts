import { db } from "@/lib/db";
import { getConnection, googleConfigured, sendGmail } from "@/lib/google";
import { enqueue } from "@/lib/jobs";
import { notify } from "@/lib/notify";
import { resendConfigured, sendViaResend } from "@/lib/resend";

type Outgoing = { to: string; subject: string; html: string; text: string; senderId: string | null; dealId?: string | null };

/** Records an email in the outbox and queues it for sending. */
export async function queueEmail(m: Outgoing) {
  const msg = await db.emailMessage.create({ data: { ...m, dealId: m.dealId ?? null } });
  await enqueue("email.send", { emailId: msg.id });
  return msg;
}

/**
 * Sends a queued email.
 * - No sender (system emails: task reminders, invites): from the firm address
 *   via Resend.
 * - A sender with Google connected: from their own Gmail (client emails keep
 *   the personal touch).
 * - A sender without Google: from the firm address via Resend, under their
 *   name, with replies going to them.
 * If none of these is possible the email is marked SKIPPED (not retried) and
 * the sender is told, so nothing silently disappears.
 */
export async function deliverEmail(emailId: string) {
  const msg = await db.emailMessage.findUnique({ where: { id: emailId } });
  if (!msg || msg.status !== "QUEUED") return;
  const sender = msg.senderId ? await db.user.findUnique({ where: { id: msg.senderId } }) : null;
  const conn = sender && googleConfigured() ? await getConnection(sender.id) : null;
  const viaGmail = !!(sender && conn && conn.scopes.includes("gmail.send"));
  const viaResend = !viaGmail && resendConfigured();

  if (!viaGmail && !viaResend) {
    const reason = !sender ? "Firm email isn't set up (Settings → Integrations → Email sending)" : "Sender hasn't connected Google and firm email isn't set up";
    await db.emailMessage.update({ where: { id: msg.id }, data: { status: "SKIPPED", error: reason } });
    if (msg.dealId) await db.dealActivity.create({ data: { dealId: msg.dealId, type: "EMAIL", body: `Email not sent: "${msg.subject}" to ${msg.to}. ${reason}.` } });
    if (sender) await notify([sender.id], "system", { title: `Email to ${msg.to} wasn't sent`, body: reason, link: msg.dealId ? `/deals/${msg.dealId}` : "/settings/integrations" });
    return;
  }

  try {
    if (viaGmail) await sendGmail(sender!.id, { to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, fromName: sender!.name, fromEmail: conn!.googleEmail });
    else await sendViaResend({ to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, fromName: sender ? `${sender.name} (via Outset)` : undefined, replyTo: sender?.email });
  } catch (err) {
    await db.emailMessage.update({ where: { id: msg.id }, data: { error: err instanceof Error ? err.message : String(err) } });
    throw err; // retried by the job queue
  }
  await db.emailMessage.update({ where: { id: msg.id }, data: { status: "SENT", sentAt: new Date(), error: null } });
  if (msg.dealId) await db.dealActivity.create({ data: { dealId: msg.dealId, type: "EMAIL", body: `Emailed "${msg.subject}" to ${msg.to}${viaResend ? " (from the firm address)" : ""}.`, actorId: sender?.id ?? null } });
}

// ---------- Templates ----------

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function layoutEmail(bodyHtml: string) {
  return layout(bodyHtml);
}

function layout(bodyHtml: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1b1f3b;max-width:560px">${bodyHtml}<p style="margin-top:28px;color:#6b7090;font-size:13px">Outset</p></div>`;
}

function button(href: string, label: string, color = "#4f46e5") {
  return `<p><a href="${esc(href)}" style="display:inline-block;background:${/^#[0-9a-f]{6}$/i.test(color) ? color : "#4f46e5"};color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(label)}</a></p>`;
}

export function bookingInviteEmail(p: { contactName: string; senderName: string; linkTitle: string; url: string }) {
  const first = p.contactName.split(" ")[0];
  return {
    subject: `Book your ${p.linkTitle.toLowerCase()} with Outset`,
    html: layout(
      `<p>Hi ${esc(first!)},</p><p>Thank you for getting in touch with Outset. The next step is a short ${esc(p.linkTitle.toLowerCase())} so we can understand your business and how we can help.</p>${button(p.url, "Choose a time")}<p>Or copy this link: <a href="${esc(p.url)}">${esc(p.url)}</a></p><p>Kind regards,<br>${esc(p.senderName)}</p>`,
    ),
    text: `Hi ${first},\n\nThank you for getting in touch with Outset. The next step is a short ${p.linkTitle.toLowerCase()} so we can understand your business and how we can help.\n\nChoose a time: ${p.url}\n\nKind regards,\n${p.senderName}`,
  };
}

export function bookingConfirmationEmail(p: { name: string; title: string; when: string; hostName: string; meetUrl: string | null; manageUrl: string }) {
  const first = p.name.split(" ")[0];
  const meet = p.meetUrl ? `<p>Join with Google Meet: <a href="${esc(p.meetUrl)}">${esc(p.meetUrl)}</a></p>` : "";
  return {
    subject: `Confirmed: ${p.title} on ${p.when}`,
    html: layout(
      `<p>Hi ${esc(first!)},</p><p>Your <strong>${esc(p.title)}</strong> with ${esc(p.hostName)} is booked for <strong>${esc(p.when)}</strong>.</p>${meet}<p>Need a different time? <a href="${esc(p.manageUrl)}">Reschedule or cancel</a>.</p>`,
    ),
    text: `Hi ${first},\n\nYour ${p.title} with ${p.hostName} is booked for ${p.when}.\n${p.meetUrl ? `Join with Google Meet: ${p.meetUrl}\n` : ""}\nReschedule or cancel: ${p.manageUrl}`,
  };
}

type DueItem = { title: string; where: string; due: string; url: string };

/** The morning digest of a team member's overdue and upcoming tasks. */
export function dueTasksEmail(p: { name: string; dateLabel: string; summary: string; overdue: DueItem[]; dueToday: DueItem[]; upcoming: DueItem[]; tasksUrl: string }) {
  const first = p.name.split(" ")[0]!;
  const MAX = 15;
  const section = (title: string, items: DueItem[], colour: string) => {
    if (!items.length) return { html: "", text: "" };
    const shown = items.slice(0, MAX);
    const more = items.length - shown.length;
    return {
      html: `<p style="margin:18px 0 6px;font-weight:bold;color:${colour}">${esc(title)} (${items.length})</p><ul style="margin:0;padding-left:18px">${shown
        .map((i) => `<li style="margin:3px 0"><a href="${esc(i.url)}" style="color:#1b1f3b">${esc(i.title)}</a> <span style="color:#6b7090">· ${esc(i.where)} · ${esc(i.due)}</span></li>`)
        .join("")}${more ? `<li style="color:#6b7090">and ${more} more</li>` : ""}</ul>`,
      text: `\n${title} (${items.length})\n${shown.map((i) => `- ${i.title} (${i.where}, ${i.due})`).join("\n")}${more ? `\n- and ${more} more` : ""}\n`,
    };
  };
  const parts = [section("Overdue", p.overdue, "#dc2626"), section("Due today", p.dueToday, "#d97706"), section("Coming up", p.upcoming, "#4f46e5")];
  return {
    html: layout(`<p>Good morning ${esc(first)},</p><p>Here's what needs your attention today: ${esc(p.summary)}.</p>${parts.map((x) => x.html).join("")}${button(p.tasksUrl, "Open my tasks")}`),
    text: `Good morning ${first},\n\nHere's what needs your attention today: ${p.summary}.\n${parts.map((x) => x.text).join("")}\nOpen your tasks: ${p.tasksUrl}`,
  };
}

export function inviteEmail(p: { name: string; inviterName: string; firmName: string; url: string; days: number }) {
  const first = p.name.split(" ")[0]!;
  return {
    subject: `${p.inviterName} invited you to Outset PM`,
    html: layout(
      `<p>Hi ${esc(first)},</p><p>${esc(p.inviterName)} has added you to ${esc(p.firmName)}'s practice manager, Outset PM. Click below to choose your password and sign in.</p>${button(p.url, "Set up your account")}<p>This link works once and expires in ${p.days} days. Sign in with this email address.</p>`,
    ),
    text: `Hi ${first},\n\n${p.inviterName} has added you to ${p.firmName}'s practice manager, Outset PM. Choose your password and sign in here:\n${p.url}\n\nThis link works once and expires in ${p.days} days.`,
  };
}

/**
 * Proposal email written in the builder's Email tab. `body` is plain text with
 * merge fields already filled in; {{proposalButton}} on its own line marks where
 * the "View your proposal" button goes (added at the end if missing).
 */
export function customProposalEmail(p: { subject: string; body: string; url: string; color?: string }) {
  const marker = "{{proposalButton}}";
  const withButton = p.body.includes(marker) ? p.body : `${p.body.trim()}\n\n${marker}`;
  const html = withButton
    .split(/\n{2,}/)
    .map((para) => (para.trim() === marker ? button(p.url, "View your proposal", p.color) : `<p>${esc(para.trim()).replace(/\n/g, "<br>")}</p>`))
    .join("");
  return { subject: p.subject, html: layout(html), text: withButton.replace(marker, `View your proposal: ${p.url}`) };
}

function itemList(items: string[]) {
  return { html: `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`, text: items.map((i) => `- ${i}`).join("\n") };
}

/** Welcome pack: welcome message, services, and what we need with the upload link. */
export function welcomePackEmail(p: { contactName: string; senderName: string; message: string; services: string[]; ownerName: string; needed: string[]; uploadUrl: string }) {
  const first = p.contactName.split(" ")[0];
  const services = itemList(p.services);
  const needed = itemList(p.needed);
  return {
    subject: "Welcome to Outset: your next steps",
    html: layout(
      `<p>Hi ${esc(first!)},</p>${p.message.split(/\n\n+/).map((para) => `<p>${esc(para).replace(/\n/g, "<br>")}</p>`).join("")}<p><strong>Your services</strong></p>${services.html}<p><strong>What we need from you</strong></p>${needed.html}<p>Upload everything securely here. You can do it in parts and come back any time:</p>${button(p.uploadUrl, "Upload your documents")}<p>Your main contact is <strong>${esc(p.ownerName)}</strong>.</p><p>Kind regards,<br>${esc(p.senderName)}</p>`,
    ),
    text: `Hi ${first},\n\n${p.message}\n\nYour services:\n${services.text}\n\nWhat we need from you:\n${needed.text}\n\nUpload securely here (you can do it in parts): ${p.uploadUrl}\n\nYour main contact is ${p.ownerName}.\n\nKind regards,\n${p.senderName}`,
  };
}

export function onboardingReminderEmail(p: { contactName: string; senderName: string; outstanding: string[]; uploadUrl: string; final: boolean }) {
  const first = p.contactName.split(" ")[0];
  const list = itemList(p.outstanding);
  return {
    subject: p.final ? "Final reminder: we still need a few documents" : "Reminder: a few documents still outstanding",
    html: layout(`<p>Hi ${esc(first!)},</p><p>To finish setting up your account we still need:</p>${list.html}${button(p.uploadUrl, "Upload documents")}<p>If anything is unclear, just reply to this email.</p><p>Kind regards,<br>${esc(p.senderName)}</p>`),
    text: `Hi ${first},\n\nTo finish setting up your account we still need:\n${list.text}\n\nUpload here: ${p.uploadUrl}\n\nIf anything is unclear, just reply to this email.\n\nKind regards,\n${p.senderName}`,
  };
}

export function itemReturnedEmail(p: { contactName: string; senderName: string; item: string; note: string; uploadUrl: string }) {
  const first = p.contactName.split(" ")[0];
  return {
    subject: `Please resend: ${p.item}`,
    html: layout(`<p>Hi ${esc(first!)},</p><p>We couldn't use what we received for <strong>${esc(p.item)}</strong>:</p><blockquote style="border-left:3px solid #e6e8f2;margin:0;padding-left:12px;color:#6b7090">${esc(p.note)}</blockquote>${button(p.uploadUrl, "Upload again")}<p>Kind regards,<br>${esc(p.senderName)}</p>`),
    text: `Hi ${first},\n\nWe couldn't use what we received for "${p.item}":\n${p.note}\n\nUpload again: ${p.uploadUrl}\n\nKind regards,\n${p.senderName}`,
  };
}

export function onboardingCompleteEmail(p: { contactName: string; senderName: string; ownerName: string }) {
  const first = p.contactName.split(" ")[0];
  return {
    subject: "You're all set up with Outset",
    html: layout(`<p>Hi ${esc(first!)},</p><p>Good news: your onboarding is complete and we've started work. Thank you for getting everything to us.</p><p>${esc(p.ownerName)} remains your main contact. Reply to this email any time.</p><p>Kind regards,<br>${esc(p.senderName)}</p>`),
    text: `Hi ${first},\n\nGood news: your onboarding is complete and we've started work. Thank you for getting everything to us.\n\n${p.ownerName} remains your main contact. Reply to this email any time.\n\nKind regards,\n${p.senderName}`,
  };
}
