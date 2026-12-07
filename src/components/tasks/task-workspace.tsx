import Link from "next/link";
import { db } from "@/lib/db";
import { addDays, monthGridRange, startOfWeek, TIMELINE_DAYS, todayISO } from "@/lib/dates";
import { can } from "@/lib/permissions";
import type { requireUser } from "@/lib/session";
import { canEditTask } from "@/lib/task-access";
import { isTaskSignal, TASK_SIGNALS, type TaskSignal } from "@/lib/task-signals";
import { getTaskDetail, listTasks, taskListSelect, taskWhere, type TaskFilters } from "@/lib/task-queries";
import { runningTimer } from "@/lib/time";
import { NewTaskButton } from "./new-task-button";
import { ShowMore } from "./show-more";
import { TaskBoard } from "./task-board";
import { TaskCalendar } from "./task-calendar";
import { TaskList } from "./task-list";
import { TaskPanel } from "./task-panel";
import { TaskTimeline } from "./task-timeline";
import { TaskToolbar } from "./task-toolbar";

export type TaskSearchParams = Record<string, string | string[] | undefined>;

const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

/**
 * The full task experience (toolbar, four views, side panel), driven by URL
 * params. Used on /tasks and, locked to one client, on the client page.
 */
export async function TaskWorkspace({
  user,
  searchParams,
  clientId,
  dealId,
  header,
}: {
  user: Awaited<ReturnType<typeof requireUser>>;
  searchParams: TaskSearchParams;
  /** Lock the workspace to a single client. */
  clientId?: string;
  /** Lock the workspace to a single lead (deal). */
  dealId?: string;
  header?: (newTaskButton: React.ReactNode) => React.ReactNode;
}) {
  const view = str(searchParams.view) ?? "list";
  const assigneeParam = str(searchParams.assignee);
  // ?status=overdue is the Overdue choice in the status menu (same as ?signal=overdue).
  const overdueStatus = str(searchParams.status) === "overdue";
  const status = (overdueStatus ? "open" : (str(searchParams.status) ?? "open")) as TaskFilters["status"];
  const filters: TaskFilters = {
    clientId: dealId ? undefined : (clientId ?? str(searchParams.client)),
    dealId,
    projectId: str(searchParams.project),
    assigneeId: assigneeParam === "me" ? user.id : assigneeParam,
    status,
    q: str(searchParams.q),
    signal: overdueStatus ? "overdue" : isTaskSignal(str(searchParams.signal)) ? (str(searchParams.signal) as TaskSignal) : undefined,
  };
  const today = todayISO();

  // Started now, awaited after the tasks, so both run at the same time.
  const lookups = Promise.all([
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.client.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, name: true }, orderBy: [{ isInternal: "desc" }, { name: "asc" }] }),
    db.project.findMany({ where: { status: { not: "COMPLETED" } }, select: { id: true, name: true, clientId: true }, orderBy: { name: "asc" } }),
    db.resource.findMany({ where: { status: "PUBLISHED" }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
  ]);

  // Long lists are slow to send and render, so views show the first `limit`
  // tasks with "Show more" (the board and list), or a cap (calendar, timeline).
  const limitParam = Number(str(searchParams.limit));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(1000, Math.floor(limitParam)) : 200;

  const taskId = str(searchParams.task);
  const panelData = taskId
    ? Promise.all([getTaskDetail(taskId), runningTimer(user.id), db.timeEntry.aggregate({ where: { taskId, running: false }, _sum: { minutes: true } }), canEditTask(user, taskId)])
    : null;
  // Both are awaited below; this only stops an early error elsewhere leaving
  // them as unhandled rejections (which would crash the Node process).
  lookups.catch(() => {});
  panelData?.catch(() => {});

  let body: React.ReactNode;
  if (view === "calendar") {
    const monthParam = str(searchParams.month);
    const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : today.slice(0, 7);
    const { start, end } = monthGridRange(month);
    const [tasks, unscheduled] = await Promise.all([
      listTasks({ ...filters, from: start, to: end }, 600),
      db.task.findMany({ where: { ...taskWhere({ ...filters, status: "open" }), dueDate: null }, select: taskListSelect, take: 100 }),
    ]);
    body = <TaskCalendar tasks={tasks.filter((t) => t.dueDate)} unscheduled={unscheduled} month={month} />;
  } else if (view === "timeline") {
    const fromParam = str(searchParams.from);
    const from = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : addDays(startOfWeek(today), -7);
    const range = { ...filters, from, to: addDays(from, TIMELINE_DAYS - 1) };
    const [tasks, total, undated] = await Promise.all([
      listTasks(range, limit),
      db.task.count({ where: taskWhere(range) }),
      db.task.count({ where: { ...taskWhere(filters), startDate: null, dueDate: null } }),
    ]);
    body = (
      <>
        <TaskTimeline tasks={tasks} from={from} undated={undated} />
        <ShowMore shown={tasks.length} total={total} limit={limit} />
      </>
    );
  } else {
    const [tasks, total] = await Promise.all([listTasks(filters, limit), db.task.count({ where: taskWhere(filters) })]);
    body = (
      <>
        {view === "board" ? <TaskBoard tasks={tasks} showDone={status !== "open"} /> : <TaskList tasks={tasks} showClients={!clientId && !dealId} emptyText={dealId ? "No tasks for this lead yet." : undefined} />}
        <ShowMore shown={tasks.length} total={total} limit={limit} />
      </>
    );
  }

  const [staff, clients, projects, resources] = await lookups;
  let panel: React.ReactNode = null;
  const [detail, running, logged, canEdit] = (await panelData) ?? [null, null, null, false];
  if (detail) {
    const manager = can(user.role, "tasks.manageAll");
    const canDelete = manager || detail.createdById === user.id || (!!detail.parent && (await canEditTask(user, detail.parent.id)));
    panel = (
      <TaskPanel
        task={detail}
        staff={staff}
        projects={projects.filter((p) => p.clientId === detail.clientId)}
        resources={resources.map((r) => ({ id: r.id, name: r.title }))}
        running={running?.startedAt ? { startedAt: running.startedAt.toISOString(), taskId: running.taskId, label: running.task?.title ?? "General time" } : null}
        loggedMinutes={logged?._sum.minutes ?? 0}
        canEdit={canEdit}
        canDelete={canDelete}
      />
    );
  }

  const newTask = (
    <NewTaskButton clients={clients} projects={projects} staff={staff} currentUserId={user.id} defaultClientId={clientId ?? filters.clientId} />
  );

  return (
    <>
      {header?.(newTask)}
      <TaskToolbar clients={clients} staff={staff} showClientFilter={!clientId && !dealId} />
      {filters.signal && <SignalBanner signal={filters.signal} searchParams={searchParams} count={db.task.count({ where: taskWhere(filters) })} people={staff} clients={clients} filters={filters} canHelicopter={can(user.role, "financials.view")} />}
      {body}
      {panel}
    </>
  );
}

/** "Showing: Overdue tasks · 15 tasks · for Natasja · Clear" above a drill-down from the Helicopter View. */
async function SignalBanner({ signal, searchParams, count, people, clients, filters, canHelicopter }: {
  signal: TaskSignal;
  searchParams: TaskSearchParams;
  count: Promise<number>;
  people: { id: string; name: string }[];
  clients: { id: string; name: string }[];
  filters: TaskFilters;
  canHelicopter: boolean;
}) {
  const s = TASK_SIGNALS[signal];
  const n = await count;
  const clear = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) if (typeof v === "string" && k !== "signal" && k !== "limit" && !(k === "status" && v === "overdue")) clear.set(k, v);
  const who = filters.assigneeId ? people.find((p) => p.id === filters.assigneeId)?.name : null;
  const client = filters.clientId ? clients.find((c) => c.id === filters.clientId)?.name : null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-brand/30 bg-brand-soft px-4 py-2.5 text-sm">
      <span className="font-semibold text-brand">Showing: {s.label}</span>
      <span className="text-muted">
        {n} task{n === 1 ? "" : "s"}
        {client && ` · ${client}`}
        {who && ` · ${who}`} · {s.detail}
      </span>
      <span className="ml-auto flex gap-3 text-xs">
        {canHelicopter && <Link href="/overview/helicopter" className="text-muted hover:text-foreground">Back to Helicopter View</Link>}
        <Link href={`?${clear.toString()}`} className="font-medium text-brand hover:underline">Show all open tasks</Link>
      </span>
    </div>
  );
}
