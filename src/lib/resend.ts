// Sending through Resend (resend.com): app emails from the firm's own address
// (e.g. noreply@outsetadvisory.com) instead of anyone's Gmail.
// Railway variables:
//   RESEND_API_KEY   re_… (Resend → API Keys, "Sending access")
//   EMAIL_FROM       e.g. "Outset Practice Manager <noreply@outsetadvisory.com>"
//                    (the domain must be verified in Resend → Domains)
//   EMAIL_REPLY_TO   optional, e.g. admin@outsetadvisory.com

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** The address part of EMAIL_FROM ("Name <a@b.com>" or "a@b.com"). */
function fromAddress(from: string) {
  const m = from.match(/<([^>]+)>\s*$/);
  return (m ? m[1]! : from).trim();
}

/** Why Resend can't be used yet, or null when it's ready. */
export function resendProblem(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!key) return "RESEND_API_KEY is not set";
  if (!key.startsWith("re_")) return "RESEND_API_KEY doesn't look like a Resend key (they start with re_)";
  if (!from) return "EMAIL_FROM is not set (e.g. Outset Practice Manager <noreply@outsetadvisory.com>)";
  if (!EMAIL_RE.test(fromAddress(from))) return `EMAIL_FROM "${from}" isn't a valid address`;
  const reply = process.env.EMAIL_REPLY_TO?.trim();
  if (reply && !EMAIL_RE.test(reply)) return `EMAIL_REPLY_TO "${reply}" isn't a valid address`;
  return null;
}

export const resendConfigured = () => resendProblem() === null;

/** The firm sender as shown to people, e.g. "Outset Practice Manager <noreply@…>". */
export const firmSender = () => process.env.EMAIL_FROM?.trim() ?? "";

/**
 * Sends one email via Resend. `fromName` replaces the display name (the
 * address stays the verified firm one), e.g. "Natasja Gorases (Outset)";
 * `replyTo` sends replies to a person instead of the noreply address.
 */
export async function sendViaResend(m: { to: string; subject: string; html: string; text: string; fromName?: string; replyTo?: string | null }) {
  const problem = resendProblem();
  if (problem) throw new Error(problem);
  const base = firmSender();
  const from = m.fromName ? `${m.fromName.replace(/[<>"]/g, "")} <${fromAddress(base)}>` : base;
  const replyTo = m.replyTo || process.env.EMAIL_REPLY_TO?.trim() || undefined;
  // RESEND_API_URL only for tests (a local stand-in for Resend).
  const res = await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (!res.ok || !body.id) throw new Error(`Resend ${res.status}: ${body.message ?? body.name ?? "unknown error"}`);
  return body.id;
}
