import { Download, ShieldCheck } from "lucide-react";
import { Button, Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { backUpNow } from "./actions";

export const metadata = { title: "Backups" };

const REASON: Record<string, string> = { deploy: "Before an update", daily: "Daily", manual: "Taken by hand" };

export default async function BackupsPage() {
  await requirePermission("settings.manage");
  const backups = await db.backup.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, reason: true, sizeBytes: true, counts: true } });
  return (
    <div className="max-w-4xl">
      <PageHeader title="Backups" subtitle="A copy of everything entered in the app, so no update can lose your work." />
      <Card className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex gap-3">
            <ShieldCheck className="mt-0.5 shrink-0 text-success" size={20} />
            <div className="text-sm text-muted">
              <p className="font-medium text-foreground">Your data is kept safe across updates</p>
              <p className="mt-1">Clients, projects, tasks and subtasks (with start and due dates, preparer and reviewer), deals, proposals, onboarding, SOPs, time and settings live in the database, which updates never replace. On top of that:</p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                <li>Every update takes a full backup <strong>before</strong> it changes anything, and stops if the backup fails.</li>
                <li>An update that would delete stored information is refused.</li>
                <li>A backup is also taken every morning. The latest 14 are kept here.</li>
              </ul>
              <p className="mt-2">Download one now and then to keep a copy of your own. Uploaded documents aren&apos;t in these files (they would make each one very large); they stay in the database, which Railway can back up too.</p>
            </div>
          </div>
          <form action={backUpNow}><Button>Back up now</Button></form>
        </div>
      </Card>
      <Card className="p-0">
        {backups.length === 0 ? (
          <p className="p-6 text-sm text-muted">No backups yet. The first is taken with the next update, tomorrow morning, or when you click Back up now.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted">
              <tr><th className="px-4 py-2 font-medium">Taken</th><th className="px-4 py-2 font-medium">Why</th><th className="px-4 py-2 font-medium">Contains</th><th className="px-4 py-2 font-medium">Size</th><th /></tr>
            </thead>
            <tbody>
              {backups.map((b) => {
                const c = b.counts as Record<string, number>;
                return (
                  <tr key={b.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5">{formatDateTime(b.createdAt)}</td>
                    <td className="px-4 py-2.5 text-muted">{REASON[b.reason] ?? b.reason}</td>
                    <td className="px-4 py-2.5 text-muted">{c.Client ?? 0} clients · {c.Project ?? 0} projects · {c.Task ?? 0} tasks</td>
                    <td className="px-4 py-2.5 text-muted">{Math.max(1, Math.round(b.sizeBytes / 1024))} KB</td>
                    <td className="px-4 py-2.5 text-right">
                      <a href={`/api/backups/${b.id}`} className="inline-flex items-center gap-1 text-brand hover:underline"><Download size={14} /> Download</a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
