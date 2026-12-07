import type { Prisma, TaskStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { parseISODate, todayISO } from "@/lib/dates";
import { signalWhere, type TaskSignal } from "@/lib/task-signals";

export type TaskFilters = {
  clientId?: string;
  dealId?: string;
  projectId?: string;
  /** user id, or undefined for everyone */
  assigneeId?: string;
  status?: "open" | "done" | "all";
  q?: string;
  /** A Helicopter View signal, e.g. "overdue" (src/lib/task-signals.ts). */
  signal?: TaskSignal;
  /** Only tasks with a due date or start date inside [from, to]. */
  from?: string;
  to?: string;
};

export function taskWhere(f: TaskFilters): Prisma.TaskWhereInput {
  const where: Prisma.TaskWhereInput = { parentId: null };
  if (f.clientId) where.clientId = f.clientId;
  if (f.dealId) where.dealId = f.dealId;
  if (f.projectId) where.projectId = f.projectId;
  if (f.assigneeId) where.assigneeId = f.assigneeId;
  if (f.status === "open" || !f.status) where.status = { not: "DONE" };
  if (f.status === "done") where.status = "DONE";
  if (f.q) where.title = { contains: f.q, mode: "insensitive" };
  // The signal sets its own status rule (e.g. overdue = not done), so it wins over "open".
  if (f.signal) {
    delete where.status;
    where.AND = [signalWhere(f.signal, todayISO())];
  }
  if (f.from && f.to) {
    const from = parseISODate(f.from)!;
    const to = parseISODate(f.to)!;
    where.OR = [{ dueDate: { gte: from, lte: to } }, { startDate: { gte: from, lte: to } }, { startDate: { lt: from }, dueDate: { gt: to } }];
  }
  return where;
}

const userSelect = { select: { id: true, name: true } } as const;

// Only what the list, board, calendar and timeline show; descriptions and
// other long fields load with the task panel.
const rowFields = {
  id: true,
  title: true,
  status: true,
  priority: true,
  dueDate: true,
  startDate: true,
  position: true,
  clientId: true,
  dealId: true,
  projectId: true,
  assigneeId: true,
  repeat: true,
  estimateMinutes: true,
} as const;

export const taskListSelect = {
  ...rowFields,
  client: { select: { id: true, name: true, isInternal: true } },
  deal: { select: { id: true, name: true } },
  project: { select: { id: true, name: true } },
  assignee: userSelect,
  subtasks: {
    orderBy: { position: "asc" },
    select: { ...rowFields, assignee: userSelect },
  },
  _count: { select: { comments: true, attachments: true } },
} satisfies Prisma.TaskSelect;

export type TaskRow = Prisma.TaskGetPayload<{ select: typeof taskListSelect }>;

export async function listTasks(f: TaskFilters, take = 1000) {
  return db.task.findMany({
    where: taskWhere(f),
    select: taskListSelect,
    orderBy: [{ client: { name: "asc" } }, { deal: { name: "asc" } }, { position: "asc" }],
    take,
  });
}

export async function getTaskDetail(id: string) {
  return db.task.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true } },
      deal: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      parent: { select: { id: true, title: true } },
      assignee: userSelect,
      reviewer: userSelect,
      createdBy: userSelect,
      subtasks: { orderBy: { position: "asc" }, include: { assignee: userSelect } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: userSelect } },
      attachments: { orderBy: { createdAt: "asc" }, include: { file: { select: { id: true, name: true, size: true } } } },
      resource: { select: { id: true, title: true, summary: true } },
      timeEntries: { where: { running: false }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 20, include: { user: userSelect } },
    },
  });
}

export type TaskDetail = NonNullable<Awaited<ReturnType<typeof getTaskDetail>>>;

export const OPEN_STATUSES: TaskStatus[] = ["TODO", "IN_PROGRESS", "WAITING_ON_CLIENT", "IN_REVIEW"];
