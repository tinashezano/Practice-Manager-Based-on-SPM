import { CheckCircle2, Mail, TriangleAlert } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { firmSender, resendProblem } from "@/lib/resend";
import { TestEmailButton } from "./test-email-button";

const STATUS_TONE = { SENT: "success", QUEUED: "neutral", SKIPPED: "warning", FAILED: "danger" } as const;

/** Settings → Integrations: firm email via Resend (status, setup steps, test, recent emails). */
export async function EmailSendingCard() {
  const problem = resendProblem();
  const recent = await db.emailMessage.findMany({ orderBy: { createdAt: "desc" }, take: 8, select: { id: true, to: true, subject: true, status: true, error: true, createdAt: true, senderId: true } });
  const senders = new Map((await db.user.findMany({ where: { id: { in: recent.map((e) => e.senderId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <Mail className="mt-0.5 shrink-0 text-brand" size={20} />
          <div>
            <h2 className="text-sm font-semibold">Email sending (Resend)</h2>
            {problem ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-warning"><TriangleAlert size={14} /> Not set up yet: {problem}.</p>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-success"><CheckCircle2 size={14} /> Sending from <strong>{firmSender()}</strong></p>
            )}
            <p className="mt-1 text-sm text-muted">
              Task reminders and team invites come from the firm address, not anyone&apos;s mailbox. Client emails (bookings, proposals, onboarding) still come from the
              responsible person&apos;s Gmail when they&apos;ve connected Google; if they haven&apos;t, from the firm address under their name, with replies going to them.
            </p>
          </div>
        </div>
        {!problem && <TestEmailButton />}
      </div>

      {problem && (
        <ol className="mt-4 list-decimal space-y-1.5 rounded-lg bg-background p-4 pl-8 text-sm">
          <li>Create a free account at <strong>resend.com</strong> and sign in.</li>
          <li><strong>Domains → Add domain</strong>: enter <code>outsetadvisory.com</code> and pick the region closest to you (e.g. Ireland, eu-west-1).</li>
          <li>Resend shows 3–4 DNS records (MX and TXT for SPF on a <code>send</code> host, a TXT for DKIM on <code>resend._domainkey</code>). Add each one, exactly as shown, where outsetadvisory.com&apos;s DNS is managed. Don&apos;t change your existing MX records (they keep your Google Workspace mail working).</li>
          <li>Back in Resend, click <strong>Verify DNS records</strong> and wait for <strong>Verified</strong> (often minutes, up to 72 hours).</li>
          <li><strong>API Keys → Create API key</strong>, permission <strong>Sending access</strong>, domain outsetadvisory.com. Copy it (starts with <code>re_</code>); it&apos;s only shown once.</li>
          <li>In Railway → your app service → <strong>Variables</strong>, add <code>RESEND_API_KEY</code> (the key), <code>EMAIL_FROM</code> = <code>Outset Practice Manager &lt;noreply@outsetadvisory.com&gt;</code> and, optionally, <code>EMAIL_REPLY_TO</code> = an inbox that should get replies. Deploy the changes.</li>
          <li>Come back here and click <strong>Send test email</strong>.</li>
        </ol>
      )}

      <div className="mt-4">
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Recent emails</div>
        {recent.length === 0 ? <p className="text-sm text-muted">No emails yet.</p> : (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {recent.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2">
                <Badge tone={STATUS_TONE[e.status]}>{e.status.toLowerCase()}</Badge>
                <span className="min-w-0 flex-1 truncate">{e.subject}</span>
                <span className="text-xs text-muted">to {e.to}{e.senderId ? ` · from ${senders.get(e.senderId) ?? "a colleague"}` : " · firm address"}</span>
                <span className="text-xs text-muted">{formatDateTime(e.createdAt)}</span>
                {e.error && e.status !== "SENT" && <span className="w-full text-xs text-warning">{e.error}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
