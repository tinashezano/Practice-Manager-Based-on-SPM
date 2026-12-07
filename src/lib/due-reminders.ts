import { appUrl } from "@/lib/app-url";
import { isWeekday } from "@/lib/capacity";
import { addDays, formatDate, parseISODate, todayISO } from "@/lib/dates";
import { db } from "@/lib/db";
import { dueTasksEmail, queueEmail } from "@/lib/email";
import { googleConfigured } from "@/lib/google";
import { holidayMap } from "@/lib/holidays";
import { notify } from "@/lib/notify";
import { resendConfigured } from "@/lib/resend";
import { taskHome } from "@/lib/task-meta";

// Morning reminder: each team member gets one email (and one notification)
// listing their overdue tasks and those due today or in the next working
// day(s). Runs from the daily 06:00 job, on working days only.

const SUBJECT_PREFIX = "Your tasks for ";

/** The date `n` working days after `from` (weekends and public holidays skipped). */
export function workingDaysAhead(from: string, n: number, holidays: Map<string, string>) {
  let d = from;
  for (let left = n; left > 0; ) {
    d = addDays(d, 1);
    if (isWeekday(d) && !holidays.has(d)) left--;
  }
  return d;
}

export async function sendDueReminders(daysAhead: number, today = todayISO()) {
  const holidays = holidayMap(today, addDays(today, 30));
  if (!isWeekday(today) || holidays.has(today)) return { sent: 0, notified: 0 };
  const horizon = workingDaysAhead(today, Math.max(0, daysAhead), holidays);
  const todayD = parseISODate(today)!;

  const tasks = await db.task.findMany({
    where: { status: { not: "DONE" }, assigneeId: { not: null }, assignee: { active: true }, dueDate: { lte: parseISODate(horizon)! } },
    select: { id: true, title: true, dueDate: true, assigneeId: true, client: { select: { id: true, name: true } }, deal: { select: { id: true, name: true } } },
    orderBy: [{ dueDate: "asc" }, { title: "asc" }],
  });
  if (!tasks.length) return { sent: 0, notified: 0 };

  const byUser = new Map<string, typeof tasks>();
  for (const t of tasks) {
    const list = byUser.get(t.assigneeId!);
    if (list) list.push(t);
    else byUser.set(t.assigneeId!, [t]);
  }
  const users = await db.user.findMany({ where: { id: { in: [...byUser.keys()] } }, select: { id: true, name: true, email: true } });

  // From the firm address (Resend) when it's set up, so reminders never come
  // from a colleague's mailbox. Otherwise the old way: the person's own Gmail,
  // else a Director's; with no Gmail at all, in-app only (no daily "not sent" alerts).
  const firm = resendConfigured();
  const connections = firm ? [] : googleConfigured() ? await db.googleConnection.findMany({ where: { scopes: { contains: "gmail.send" }, user: { active: true } }, select: { userId: true, user: { select: { role: true } } } }) : [];
  const connected = new Set(connections.map((c) => c.userId));
  const directorSender = connections.find((c) => c.user.role === "DIRECTOR")?.userId ?? null;

  const dateLabel = formatDate(today, { weekday: "short", day: "numeric", month: "short" });
  const subjectDay = `${SUBJECT_PREFIX}${dateLabel}`;
  const startOfToday = new Date(`${today}T00:00:00+02:00`);
  let sent = 0;
  let notified = 0;

  for (const u of users) {
    const mine = byUser.get(u.id)!;
    const toItem = (t: (typeof mine)[number]) => ({ title: t.title, where: taskHome(t).name, due: formatDate(t.dueDate!, { weekday: "short", day: "numeric", month: "short" }), url: appUrl(`/tasks?assignee=me&task=${t.id}`) });
    const overdue = mine.filter((t) => t.dueDate! < todayD).map(toItem);
    const dueToday = mine.filter((t) => t.dueDate!.getTime() === todayD.getTime()).map(toItem);
    const upcoming = mine.filter((t) => t.dueDate! > todayD).map(toItem);
    const summary = [overdue.length && `${overdue.length} overdue`, dueToday.length && `${dueToday.length} due today`, upcoming.length && `${upcoming.length} due soon`].filter(Boolean).join(", ");

    // Already reminded today (e.g. the job ran twice)? Skip.
    const already = await db.notification.findFirst({ where: { userId: u.id, title: subjectDay, createdAt: { gte: startOfToday } }, select: { id: true } });
    if (already) continue;

    await notify([u.id], "system", { title: subjectDay, body: summary, link: "/tasks?assignee=me" });
    notified++;

    const sender = firm ? null : connected.has(u.id) ? u.id : directorSender;
    if (firm || sender) {
      const mail = dueTasksEmail({ name: u.name, dateLabel, summary, overdue, dueToday, upcoming, tasksUrl: appUrl("/tasks?assignee=me") });
      await queueEmail({ to: u.email, subject: `${subjectDay}: ${summary}`, html: mail.html, text: mail.text, senderId: sender });
      sent++;
    }
  }
  return { sent, notified };
}
