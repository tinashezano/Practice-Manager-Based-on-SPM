"use server";

import { ClientStatus, EntityType, Prisma, ProjectStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseISODate, toISODate, todayISO } from "@/lib/dates";
import { catchUpRecurringProjects, createProjectFromTemplate } from "@/lib/projects";
import { houseStyleName, withPeriodPattern } from "@/lib/name-vars";
import { nextInSeries, periodLabel, repeatSchema } from "@/lib/recurrence";
import { db } from "@/lib/db";
import { emitEvent } from "@/lib/events";
import { notify } from "@/lib/notify";
import { requirePermission } from "@/lib/session";

export type FormState = { error?: string };

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const opt = z.preprocess(blank, z.string().trim().max(500).nullable().optional());

const clientSchema = z.object({
  name: z.string().trim().min(2, "Enter the client's name").max(200),
  entityType: z.nativeEnum(EntityType),
  status: z.nativeEnum(ClientStatus).optional(),
  registrationNumber: opt,
  taxNumber: opt,
  vatNumber: opt,
  yearEndMonth: z.preprocess(blank, z.coerce.number().int().min(1).max(12).nullable().optional()),
  email: z.preprocess(blank, z.string().trim().email("Enter a valid email").nullable().optional()),
  phone: opt,
  address: opt,
  notes: z.preprocess(blank, z.string().max(10_000).nullable().optional()),
  ownerId: z.preprocess(blank, z.string().nullable().optional()),
});

export async function saveClient(clientId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission("clients.manage");
  const parsed = clientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };

  let id = clientId;
  if (id) {
    await db.client.update({ where: { id }, data: parsed.data });
  } else {
    const client = await db.client.create({ data: { ...parsed.data, ownerId: parsed.data.ownerId ?? actor.id } });
    id = client.id;
    await emitEvent("client.created", { clientId: id, source: "manual" }, { actorId: actor.id });
    await notify([client.ownerId], actor.id, { title: `You're the owner of new client ${client.name}`, link: `/clients/${id}` });
  }
  revalidatePath("/", "layout");
  redirect(`/clients/${id}`);
}

const contactSchema = z.object({
  clientId: z.string(),
  name: z.string().trim().min(2, "Enter the contact's name").max(200),
  email: z.preprocess(blank, z.string().trim().email("Enter a valid email").nullable().optional()),
  phone: opt,
  position: opt,
  isPrimary: z.preprocess((v) => v === "on", z.boolean()),
});

export async function addContact(_: FormState, formData: FormData): Promise<FormState> {
  await requirePermission("clients.manage");
  const parsed = contactSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { clientId, ...data } = parsed.data;
  if (data.isPrimary) await db.clientContact.updateMany({ where: { clientId }, data: { isPrimary: false } });
  const isFirst = (await db.clientContact.count({ where: { clientId } })) === 0;
  await db.clientContact.create({ data: { ...data, clientId, isPrimary: data.isPrimary || isFirst } });
  revalidatePath(`/clients/${clientId}`);
  return {};
}

export async function removeContact(formData: FormData) {
  await requirePermission("clients.manage");
  const contact = await db.clientContact.delete({ where: { id: String(formData.get("contactId")) } });
  revalidatePath(`/clients/${contact.clientId}`);
}

const projectSchema = z.object({
  clientId: z.string(),
  name: z.preprocess(blank, z.string().trim().max(200).nullable().optional()),
  templateId: z.preprocess(blank, z.string().nullable().optional()),
  ownerId: z.preprocess(blank, z.string().nullable().optional()),
  startDate: z.preprocess(blank, z.string().nullable().optional()),
  dueDate: z.preprocess(blank, z.string().nullable().optional()),
  // The repeat picker posts its rule as JSON ("" = doesn't repeat).
  repeat: z.preprocess(
    (v) => {
      if (typeof v !== "string" || !v) return null;
      try {
        return JSON.parse(v);
      } catch {
        return "invalid";
      }
    },
    repeatSchema.refine((r) => r.freq !== "afterDays", { message: "Projects repeat on a schedule" }).nullable(),
  ),
});

/**
 * Creates a project. With a template, its tasks and subtasks are created too,
 * due relative to the start date and assigned to the project owner.
 */
export async function createProject(_: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission("clients.manage");
  const parsed = projectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { clientId, templateId, ownerId } = parsed.data;

  const owner = ownerId ?? actor.id;
  let project;
  try {
    project = await createProjectFromTemplate({
      clientId,
      name: parsed.data.name,
      templateId,
      ownerId: owner,
      createdById: actor.id,
      startDate: parsed.data.startDate ?? todayISO(),
      dueDate: parsed.data.dueDate ?? null,
      repeat: parsed.data.repeat,
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Couldn't create the project" };
  }

  await notify([owner], actor.id, { title: `New project assigned to you: ${project.name}`, link: `/clients/${clientId}?project=${project.id}` });
  // A series started in the past gets its missed periods straight away.
  if (parsed.data.repeat !== null) await catchUpRecurringProjects();
  revalidatePath("/", "layout");
  return {};
}

const editProjectSchema = z.object({
  projectId: z.string(),
  name: z.string().trim().min(2, "Give the project a name").max(200),
  description: z.string().trim().max(5000).nullable(),
  ownerId: z.string().nullable(),
  status: z.nativeEnum(ProjectStatus),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date"),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  repeat: repeatSchema.refine((r) => r.freq !== "afterDays", { message: "Projects repeat on a schedule" }).nullable(),
  /** Name for the next projects in a recurring series ({{variables}} allowed). */
  namePattern: z.string().trim().max(200).nullable(),
  reassignTasks: z.boolean(),
});

/** Edits a project: details, owner (optionally handing over its open tasks) and repeat schedule. */
export async function updateProject(input: z.input<typeof editProjectSchema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requirePermission("clients.manage");
  const parsed = editProjectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const d = parsed.data;
  const before = await db.project.findUnique({ where: { id: d.projectId } });
  if (!before) return { ok: false, error: "Project not found" };
  const client = await db.client.findUnique({ where: { id: before.clientId }, select: { yearEndMonth: true } });
  if (d.dueDate && d.dueDate < d.startDate) return { ok: false, error: "The due date can't be before the start date" };
  if (d.ownerId && !(await db.user.findFirst({ where: { id: d.ownerId, active: true } }))) return { ok: false, error: "Choose an active team member as owner" };

  // Repeat: keep the next start unless the schedule or start changed. A next
  // start that's already past is created as soon as this is saved.
  let repeatData: Prisma.ProjectUpdateInput = { repeat: Prisma.DbNull, nextRunDate: null };
  if (d.repeat) {
    const sameRule = JSON.stringify(d.repeat) === JSON.stringify(before.repeat) && toISODate(before.startDate) === d.startDate;
    let next = sameRule && before.nextRunDate ? toISODate(before.nextRunDate) : nextInSeries(d.repeat, d.startDate, before.repeatCount);
    while (next && !sameRule && periodLabel(d.repeat, next) === periodLabel(d.repeat, d.startDate)) next = nextInSeries(d.repeat, next, before.repeatCount);
    const pattern = d.namePattern || before.namePattern || withPeriodPattern(d.name, d.repeat.freq);
    repeatData = { repeat: d.repeat, nextRunDate: parseISODate(next), namePattern: pattern };
  }

  await db.project.update({
    where: { id: d.projectId },
    data: {
      // Headings in the house style: "Monthly Bookkeeping Jan 27", "Annual Financial Statements Dec 26".
      name: houseStyleName(d.name, { start: d.startDate, due: d.dueDate || null, covers: before.covers, yearEndMonth: client?.yearEndMonth, rule: d.repeat }),
      description: d.description || null,
      owner: d.ownerId ? { connect: { id: d.ownerId } } : { disconnect: true },
      status: d.status,
      startDate: parseISODate(d.startDate),
      dueDate: parseISODate(d.dueDate),
      ...repeatData,
    },
  });

  if (d.ownerId && d.ownerId !== before.ownerId) {
    if (d.reassignTasks) {
      // Open tasks the previous owner had (or nobody had) on this project move to the new owner.
      await db.task.updateMany({
        where: { projectId: d.projectId, status: { not: "DONE" }, OR: [{ assigneeId: before.ownerId }, { assigneeId: null }] },
        data: { assigneeId: d.ownerId },
      });
    }
    await notify([d.ownerId], actor.id, { title: `You now own the project ${d.name}`, link: `/clients/${before.clientId}?project=${d.projectId}` });
  }
  if (d.repeat) await catchUpRecurringProjects();
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Stops a recurring project's series: no further projects are created. */
export async function stopProjectRepeat(formData: FormData) {
  await requirePermission("clients.manage");
  const project = await db.project.update({ where: { id: String(formData.get("projectId")) }, data: { repeat: Prisma.DbNull, nextRunDate: null } });
  revalidatePath(`/clients/${project.clientId}`);
}

export async function setProjectStatus(formData: FormData) {
  await requirePermission("clients.manage");
  const status = z.nativeEnum(ProjectStatus).parse(formData.get("status"));
  const project = await db.project.update({ where: { id: String(formData.get("projectId")) }, data: { status } });
  revalidatePath("/", "layout");
  revalidatePath(`/clients/${project.clientId}`);
}
