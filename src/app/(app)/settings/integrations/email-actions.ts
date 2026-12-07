"use server";

import { layoutEmail } from "@/lib/email";
import { firmSender, resendProblem, sendViaResend } from "@/lib/resend";
import { requirePermission } from "@/lib/session";

/** Sends a test email from the firm address to the signed-in Director, straight away. */
export async function sendTestEmail(): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  const user = await requirePermission("settings.manage");
  const problem = resendProblem();
  if (problem) return { ok: false, error: problem };
  const to = user.email;
  if (!to) return { ok: false, error: "Your account has no email address" };
  try {
    await sendViaResend({
      to,
      subject: "Test email from Outset Practice Manager",
      html: layoutEmail(`<p>Hi ${user.name.split(" ")[0]},</p><p>Firm email is working. Task reminders and team invites will come from <strong>${firmSender().replace(/</g, "&lt;")}</strong>.</p>`),
      text: `Firm email is working. Task reminders and team invites will come from ${firmSender()}.`,
    });
    return { ok: true, to };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
