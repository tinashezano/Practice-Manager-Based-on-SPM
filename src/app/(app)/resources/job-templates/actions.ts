"use server";

import { Covers, Prisma, Priority } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { finalName, hasVariables, withPeriodPattern } from "@/lib/name-vars";
import { parseRule, repeatSchema } from "@/lib/recurrence";
import { requirePermission } from "@/lib/session";

type Result = { ok: true } | { ok: false; error: string };

const done = (templateId: string): Result => {
  revalidatePath(`/resources/job-templates/${templateId}`);
  revalidatePath("/resources/job-templates");
  return { ok: true };
};

export async function createTemplate(fd: FormData) {
  await requirePermission("resources.edit");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 3) return;
  const existing = await db.projectTemplate.findUnique({ where: { name } });
  const t = existing ?? (await db.projectTemplate.create({ data: { name } }));
  redirect(`/resources/job-templates/${t.id}`);
}

export async function updateTemplate(id: string, input: { name: string; description: string }): Promise<Result> {
  await requirePermission("resources.edit");
  const name = input.name.trim();
  if (name.length < 3) return { ok: false, error: "Name the template" };
  const clash = await db.projectTemplate.findUnique({ where: { name } });
  if (clash && clash.id !== id) return { ok: false, error: "Another template already has that name" };
  await db.projectTemplate.update({ where: { id }, data: { name, description: input.description.trim() || null } });
  return done(id);
}

/** How projects started from this template repeat (null = one-off). Existing projects keep their own schedule. */
export async function setTemplateRepeat(id: string, repeat: unknown): Promise<Result> {
  await requirePermission("resources.edit");
  const rule = repeat === null ? null : repeatSchema.safeParse(repeat);
  if (rule && !rule.success) return { ok: false, error: "That repeat setting isn't valid" };
  if (rule?.success && rule.data.freq === "afterDays") return { ok: false, error: "Projects repeat on a schedule; choose daily, weekly, monthly or yearly" };
  await db.projectTemplate.update({ where: { id }, data: { repeat: rule?.success ? rule.data : Prisma.DbNull } });
  return done(id);
}

/** The project name pattern ({{variables}} allowed; empty = the template name) and which period names describe. */
export async function setTemplateNaming(id: string, input: { namePattern: string; covers: Covers }): Promise<Result> {
  await requirePermission("resources.edit");
  const namePattern = input.namePattern.trim().slice(0, 200) || null;
  const covers = z.nativeEnum(Covers).parse(input.covers);
  await db.projectTemplate.update({ where: { id }, data: { namePattern, covers } });
  return done(id);
}

/** Re-applies the template's project name to its open projects (normally changes only affect projects started afterwards). */
export async function renameOpenFromTemplate(id: string): Promise<Result & { renamed?: number }> {
  await requirePermission("resources.edit");
  const t = await db.projectTemplate.findUniqueOrThrow({ where: { id } });
  const projects = await db.project.findMany({
    where: { templateId: id, status: { not: "COMPLETED" } },
    include: { client: { select: { name: true, yearEndMonth: true } } },
  });
  let renamed = 0;
  for (const p of projects) {
    if (!t.namePattern) break;
    const ctx = { date: (p.startDate ?? p.createdAt).toISOString().slice(0, 10), covers: t.covers, yearEndMonth: p.client.yearEndMonth, client: p.client.name };
    const rule = parseRule(p.repeat);
    const pattern = rule && !hasVariables(t.namePattern) ? withPeriodPattern(t.namePattern, rule.freq) : t.namePattern;
    await db.project.update({ where: { id: p.id }, data: { name: finalName(pattern, ctx, rule ?? parseRule(t.repeat)), namePattern: pattern, covers: t.covers } });
    renamed++;
  }
  revalidatePath("/", "layout");
  return { ok: true, renamed };
}

export async function deleteTemplate(id: string): Promise<Result> {
  await requirePermission("resources.edit");
  await db.projectTemplate.delete({ where: { id } });
  revalidatePath("/resources/job-templates");
  redirect("/resources/job-templates");
}

export async function addTemplateTask(templateId: string, parentId: string | null): Promise<Result> {
  await requirePermission("resources.edit");
  const position = await db.templateTask.count({ where: { templateId, parentId } });
  const parent = parentId ? await db.templateTask.findUnique({ where: { id: parentId } }) : null;
  await db.templateTask.create({ data: { templateId, parentId, title: parentId ? "New subtask" : "New task", position, dueOffsetDays: parent?.dueOffsetDays ?? 0 } });
  return done(templateId);
}

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(5000).nullable(),
    dueOffsetDays: z.number().int().min(0).max(365).nullable(),
    estimateMinutes: z.number().int().min(0).max(100_000).nullable(),
    priority: z.nativeEnum(Priority),
    resourceId: z.string().min(1).nullable(),
  })
  .partial();

export async function updateTemplateTask(id: string, patch: z.input<typeof patchSchema>): Promise<Result> {
  await requirePermission("resources.edit");
  const parsed = patchSchema.safeParse(patch);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const t = await db.templateTask.update({ where: { id }, data: parsed.data });
  return done(t.templateId);
}

export async function moveTemplateTask(id: string, direction: -1 | 1): Promise<Result> {
  await requirePermission("resources.edit");
  const t = await db.templateTask.findUniqueOrThrow({ where: { id } });
  const siblings = await db.templateTask.findMany({ where: { templateId: t.templateId, parentId: t.parentId }, orderBy: { position: "asc" } });
  const i = siblings.findIndex((s) => s.id === id);
  const j = i + direction;
  if (j < 0 || j >= siblings.length) return { ok: true };
  [siblings[i], siblings[j]] = [siblings[j]!, siblings[i]!];
  await db.$transaction(siblings.map((s, n) => db.templateTask.update({ where: { id: s.id }, data: { position: n } })));
  return done(t.templateId);
}

export async function deleteTemplateTask(id: string): Promise<Result> {
  await requirePermission("resources.edit");
  const t = await db.templateTask.delete({ where: { id } });
  return done(t.templateId);
}

/**
 * Fills in suggested hours (src/lib/estimate-rules.ts) wherever there's no
 * estimate yet: job-template tasks and open project tasks/subtasks. Never
 * changes an estimate someone entered.
 */
export async function fillSuggestedEstimates(): Promise<{ tasks: number; templates: number }> {
  await requirePermission("resources.edit");
  const { suggestEstimate } = await import("@/lib/estimate-rules");
  const tplTasks = await db.templateTask.findMany({ where: { estimateMinutes: null }, select: { id: true, title: true, template: { select: { name: true, namePattern: true } } } });
  const tasks = await db.task.findMany({ where: { estimateMinutes: null, status: { not: "DONE" }, projectId: { not: null } }, select: { id: true, title: true, project: { select: { name: true } } } });
  // One update per suggested value rather than one per row: a firm with a
  // few thousand tasks would otherwise wait on thousands of round trips.
  const group = <T extends { id: string }>(rows: T[], minutes: (r: T) => number | null) => {
    const by = new Map<number, string[]>();
    for (const r of rows) {
      const m = minutes(r);
      if (m) by.set(m, [...(by.get(m) ?? []), r.id]);
    }
    return [...by];
  };
  let templates = 0;
  let filled = 0;
  for (const [m, ids] of group(tplTasks, (t) => suggestEstimate([t.template.name, t.template.namePattern], t.title))) {
    templates += (await db.templateTask.updateMany({ where: { id: { in: ids }, estimateMinutes: null }, data: { estimateMinutes: m } })).count;
  }
  for (const [m, ids] of group(tasks, (t) => suggestEstimate([t.project?.name], t.title))) {
    filled += (await db.task.updateMany({ where: { id: { in: ids }, estimateMinutes: null }, data: { estimateMinutes: m } })).count;
  }
  revalidatePath("/", "layout");
  return { tasks: filled, templates };
}
