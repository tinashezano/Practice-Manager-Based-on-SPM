import { Prisma, type Covers } from "@prisma/client";
import { addDays, parseISODate, todayISO } from "@/lib/dates";
import { db } from "@/lib/db";
import { notify } from "@/lib/notify";
import { defaultPeriodPattern, hasVariables, renderName, type NameContext } from "@/lib/name-vars";
import { nextInSeries, parseRule, periodLabel, type RepeatRule } from "@/lib/recurrence";

/**
 * Creates a project for a client. With a template, its tasks and subtasks are
 * created too, due relative to the start date and assigned to the owner.
 * A repeat rule (given, or the template's) makes it the first of a series
 * and the daily job creates the next one. The project name can use
 * {{variables}} (src/lib/name-vars.ts), filled in for the project's period.
 */
export async function createProjectFromTemplate(p: {
  clientId: string;
  name?: string | null;
  description?: string | null;
  templateId?: string | null;
  ownerId: string | null;
  createdById: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  /** undefined = use the template's rule; null = doesn't repeat. */
  repeat?: RepeatRule | null;
  repeatCount?: number;
  /** Which period names describe; undefined = the template's setting. */
  covers?: Covers;
  /** Use the template's name pattern over `name` when it has one (projects from proposals). */
  preferTemplateName?: boolean;
}) {
  const template = p.templateId
    ? await db.projectTemplate.findUnique({ where: { id: p.templateId }, include: { tasks: { orderBy: { position: "asc" } } } })
    : null;
  const client = await db.client.findUniqueOrThrow({ where: { id: p.clientId }, select: { name: true, yearEndMonth: true } });
  const baseName = (p.preferTemplateName && template?.namePattern) || p.name || template?.namePattern || template?.name;
  if (!baseName) throw new Error("Give the project a name or pick a template");
  const start = p.startDate ?? todayISO();
  if (!parseISODate(start)) throw new Error("Invalid start date");
  const rule = p.repeat === undefined ? parseRule(template?.repeat) : p.repeat;
  const count = p.repeatCount ?? 1;
  // One project per period: a series started mid-month whose rule falls later
  // that same month (e.g. "last working day") starts its next one next month.
  let nextRun = rule ? nextInSeries(rule, start, count) : null;
  while (rule && nextRun && periodLabel(rule, nextRun) === periodLabel(rule, start)) nextRun = nextInSeries(rule, nextRun, count);
  // A recurring project with a plain name gets the period added ("– June 2026").
  const pattern = rule && !hasVariables(baseName) ? `${baseName} – ${defaultPeriodPattern(rule.freq)}` : baseName;
  const covers = p.covers ?? template?.covers ?? "CURRENT";
  const ctx: NameContext = { date: start, covers, yearEndMonth: client.yearEndMonth, client: client.name };
  const name = renderName(pattern, ctx);

  return db.$transaction(async (tx: Prisma.TransactionClient) => {
    const project = await tx.project.create({
      data: {
        clientId: p.clientId,
        name,
        description: p.description ?? template?.description,
        ownerId: p.ownerId,
        templateId: template?.id,
        startDate: parseISODate(start),
        dueDate: parseISODate(p.dueDate ?? null),
        covers,
        namePattern: rule || hasVariables(pattern) ? pattern : null,
        ...(rule ? { repeat: rule, repeatCount: count, nextRunDate: parseISODate(nextRun) } : {}),
      },
    });
    if (template) {
      const due = (offset: number | null) => (offset === null ? null : parseISODate(addDays(start, offset)));
      const ids = new Map<string, string>();
      for (const t of template.tasks.filter((t) => !t.parentId)) {
        const task = await tx.task.create({
          data: {
            title: t.title,
            description: t.description,
            clientId: p.clientId,
            projectId: project.id,
            assigneeId: p.ownerId,
            createdById: p.createdById,
            priority: t.priority,
            estimateMinutes: t.estimateMinutes,
            resourceId: t.resourceId,
            startDate: parseISODate(start),
            dueDate: due(t.dueOffsetDays),
            position: t.position,
          },
        });
        ids.set(t.id, task.id);
      }
      for (const t of template.tasks.filter((t) => t.parentId)) {
        await tx.task.create({
          data: {
            title: t.title,
            clientId: p.clientId,
            projectId: project.id,
            parentId: ids.get(t.parentId!)!,
            assigneeId: p.ownerId,
            createdById: p.createdById,
            priority: t.priority,
            estimateMinutes: t.estimateMinutes,
            resourceId: t.resourceId,
            dueDate: due(t.dueOffsetDays),
            position: t.position,
          },
        });
      }
    }
    return project;
  });
}

/** Most missed periods filled for one series in one go (a year of monthly projects). */
const MAX_CATCH_UP = 12;

/**
 * Starts the next project of every recurring series whose next period has
 * begun, catching up on every missed period (Nov → Dec → …) up to today.
 * The new project takes over the schedule, so stopping a series means
 * clearing the rule on its latest project. Runs from the 06:00 job, when the
 * app starts, and right after a project is created or edited.
 */
export async function startDueRecurringProjects(today = todayISO()) {
  const created: string[] = [];
  for (let round = 0; round < MAX_CATCH_UP; round++) {
    const batch = await startDueRound(today);
    if (!batch.length) break;
    created.push(...batch);
  }
  return created;
}

/** Runs the catch-up if the "Start the next project" automation is on. Never throws. */
export async function catchUpRecurringProjects() {
  try {
    const { getAutomation } = await import("@/lib/automations/settings");
    if (!(await getAutomation("project.recurrence")).enabled) return [];
    return await startDueRecurringProjects();
  } catch (err) {
    console.error("[projects] recurring catch-up failed:", err);
    return [];
  }
}

/** One project per due series. */
async function startDueRound(today: string) {
  const due = await db.project.findMany({
    where: { repeat: { not: Prisma.DbNull }, nextRunDate: { lte: parseISODate(today)! }, client: { status: { not: "INACTIVE" } } },
    include: { tasks: { where: { parentId: null }, include: { subtasks: true } } },
  });
  const created: string[] = [];
  for (const prev of due) {
    const rule = parseRule(prev.repeat);
    const start = prev.nextRunDate!.toISOString().slice(0, 10);
    // Claim it first so a repeated run can't start the same period twice.
    const { count } = await db.project.updateMany({ where: { id: prev.id, nextRunDate: prev.nextRunDate }, data: { repeat: Prisma.DbNull, nextRunDate: null } });
    if (!count || !rule) continue;
    try {
      const next = await createProjectFromTemplate({
        clientId: prev.clientId,
        name: prev.namePattern ?? prev.name,
        covers: prev.covers,
        description: prev.description,
        templateId: prev.templateId,
        ownerId: prev.ownerId,
        createdById: null,
        startDate: start,
        repeat: rule,
        repeatCount: prev.repeatCount + 1,
      });
      // Without a template, repeat the previous project's own tasks.
      if (!prev.templateId && prev.tasks.length) await copyTasks(prev, next.id, start);
      await notify([prev.ownerId], "system", { title: `New project started: ${next.name}`, body: "Created from its repeat schedule.", link: `/clients/${prev.clientId}?project=${next.id}` });
      created.push(next.id);
    } catch (err) {
      // Put the schedule back so tomorrow's run tries again.
      await db.project.update({ where: { id: prev.id }, data: { repeat: rule, nextRunDate: prev.nextRunDate } });
      console.error(`[projects] couldn't start the next "${prev.name}":`, err);
    }
  }
  return created;
}

type WithTasks = Prisma.ProjectGetPayload<{ include: { tasks: { include: { subtasks: true } } } }>;

async function copyTasks(prev: WithTasks, projectId: string, start: string) {
  const prevStart = prev.startDate?.toISOString().slice(0, 10) ?? start;
  const delta = Math.round((parseISODate(start)!.getTime() - parseISODate(prevStart)!.getTime()) / 86_400_000);
  const shift = (d: Date | null) => (d ? parseISODate(addDays(d.toISOString().slice(0, 10), delta)) : null);
  for (const t of prev.tasks) {
    const task = await db.task.create({
      data: {
        title: t.title,
        description: t.description,
        clientId: t.clientId,
        projectId,
        assigneeId: t.assigneeId,
        reviewerId: t.reviewerId,
        priority: t.priority,
        estimateMinutes: t.estimateMinutes,
        resourceId: t.resourceId,
        startDate: shift(t.startDate),
        dueDate: shift(t.dueDate),
        position: t.position,
      },
    });
    if (t.subtasks.length) {
      await db.task.createMany({
        data: t.subtasks.map((st) => ({
          title: st.title,
          clientId: st.clientId,
          projectId,
          parentId: task.id,
          assigneeId: st.assigneeId,
          priority: st.priority,
          estimateMinutes: st.estimateMinutes,
          resourceId: st.resourceId,
          dueDate: shift(st.dueDate),
          position: st.position,
        })),
      });
    }
  }
}
