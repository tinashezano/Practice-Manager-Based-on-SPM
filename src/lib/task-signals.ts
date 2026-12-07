import type { Prisma } from "@prisma/client";
import { addDays, parseISODate } from "@/lib/dates";

/**
 * The Helicopter View's signals as task filters (/tasks?signal=overdue), so a
 * number on the dashboard opens exactly the tasks behind it. Same rules as the
 * dashboard counts: top-level tasks, open unless stated.
 */
export const TASK_SIGNALS = {
  overdue: { label: "Overdue tasks", detail: "Past their due date and not done." },
  "at-risk": { label: "Tasks at risk", detail: "Due within 2 days and not started yet." },
  stale: { label: "Open more than 10 days, not started", detail: "Created over 10 days ago and still To do." },
  blocked: { label: "Blocked: waiting on client", detail: "Set to Waiting on client." },
  review: { label: "Review backlog", detail: "Set to In review, waiting for the reviewer." },
  old: { label: "Open more than 60 days", detail: "Created over 60 days ago and still not done." },
  "wip-old": { label: "Value at risk: work older than 60 days", detail: "Unfinished tasks with billable time logged more than 60 days ago, not yet billed." },
} as const;

export type TaskSignal = keyof typeof TASK_SIGNALS;

export const isTaskSignal = (s: string | undefined): s is TaskSignal => !!s && s in TASK_SIGNALS;

export function signalWhere(signal: TaskSignal, today: string): Prisma.TaskWhereInput {
  const day = (n: number) => parseISODate(addDays(today, n))!;
  const open = { status: { not: "DONE" as const } };
  switch (signal) {
    case "overdue":
      return { ...open, dueDate: { lt: day(0) } };
    case "at-risk":
      return { status: "TODO", dueDate: { gte: day(0), lte: day(2) } };
    case "stale":
      return { status: "TODO", createdAt: { lt: day(-10) } };
    case "blocked":
      return { status: "WAITING_ON_CLIENT" };
    case "review":
      return { status: "IN_REVIEW" };
    case "old":
      return { ...open, createdAt: { lt: day(-60) } };
    case "wip-old": {
      const oldTime = { some: { running: false, billable: true, date: { lt: day(-60) } } };
      return { ...open, OR: [{ timeEntries: oldTime }, { subtasks: { some: { timeEntries: oldTime } } }] };
    }
  }
}
