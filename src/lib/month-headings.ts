import { db } from "@/lib/db";
import { houseStyleName, isMonthlyWork, shiftMonthYear, shortMonthPattern, withMonthYear } from "@/lib/name-vars";
import { parseRule, type RepeatRule } from "@/lib/recurrence";

// Headings carry their month and year in one house style:
// "Monthly Bookkeeping Jan 27", "EMP201 Payroll Submission Jan 27",
// "Annual Financial Statements Dec 26" (client's year-end),
// "CIPC Annual Return Mar 26" (month it's due).
// Only names change here: no task, date, person or any other field is touched.

const iso = (d: Date) => d.toISOString().slice(0, 10);
const monthsBetween = (a: string, b: string) => Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7)) - (Number(a.slice(0, 4)) * 12 + Number(a.slice(5, 7)));
const MONTH_VAR = /\{\{\s*month_(name|short)\s*\}\}/;

/**
 * Brings every client's monthly projects (and standalone monthly tasks) to the
 * house style. Safe to run any number of times: names already in the style are
 * left alone. Runs at start-up and in the daily job, so it also covers work
 * added for new clients.
 */
export async function applyMonthHeadings() {
  const [projects, templates, tasks] = await Promise.all([
    db.project.findMany({ select: { id: true, name: true, namePattern: true, startDate: true, dueDate: true, createdAt: true, covers: true, repeat: true, template: { select: { repeat: true } }, client: { select: { yearEndMonth: true } } } }),
    db.projectTemplate.findMany({ where: { namePattern: { not: null } }, select: { id: true, name: true, namePattern: true, repeat: true } }),
    // Standalone top-level tasks; tasks inside a project sit under its heading,
    // and lead or automation tasks aren't monthly work.
    db.task.findMany({ where: { parentId: null, projectId: null, dealId: null, automationKey: null }, select: { id: true, title: true, repeat: true, startDate: true, dueDate: true, createdAt: true, client: { select: { yearEndMonth: true } } } }),
  ]);

  const writes = [];
  for (const p of projects) {
    const rule = parseRule(p.repeat) ?? parseRule(p.template?.repeat) ?? (p.namePattern && MONTH_VAR.test(p.namePattern) ? ({ freq: "monthly", interval: 1 } as const) : null);
    const name = houseStyleName(p.name, { start: iso(p.startDate ?? p.createdAt), due: p.dueDate && iso(p.dueDate), covers: p.covers, yearEndMonth: p.client.yearEndMonth, rule });
    const namePattern = p.namePattern && isMonthlyWork(p.name, rule) ? shortMonthPattern(p.namePattern) : p.namePattern;
    if (name !== p.name || namePattern !== p.namePattern) writes.push(db.project.update({ where: { id: p.id }, data: { name, namePattern } }));
  }
  for (const t of templates) {
    if (!isMonthlyWork(t.name, parseRule(t.repeat))) continue;
    const namePattern = shortMonthPattern(t.namePattern!);
    if (namePattern !== t.namePattern) writes.push(db.projectTemplate.update({ where: { id: t.id }, data: { namePattern } }));
  }
  for (const t of tasks) {
    const title = houseStyleName(t.title, { start: iso(t.startDate ?? t.dueDate ?? t.createdAt), due: t.dueDate && iso(t.dueDate), yearEndMonth: t.client?.yearEndMonth, rule: parseRule(t.repeat) });
    if (title !== t.title) writes.push(db.task.update({ where: { id: t.id }, data: { title } }));
  }
  for (let i = 0; i < writes.length; i += 200) await db.$transaction(writes.slice(i, i + 200));
  if (writes.length) console.log(`[names] ${writes.length} heading(s) updated to the house style ("Jan 27").`);
  return writes.length;
}

/** The next occurrence's title: a standalone monthly task moves on a month ("EMP201 Dec 26" → "EMP201 Jan 27"). */
export function nextTaskTitle(
  task: { title: string; parentId: string | null; projectId: string | null; dealId: string | null; automationKey: string | null; startDate: Date | null; dueDate: Date | null; createdAt: Date },
  rule: RepeatRule,
  nextDue: string,
) {
  if (task.parentId || task.projectId || task.dealId || task.automationKey || !isMonthlyWork(task.title, rule)) return task.title;
  const labelled = withMonthYear(task.title, iso(task.startDate ?? task.dueDate ?? task.createdAt));
  const base = iso(task.dueDate ?? task.startDate ?? task.createdAt);
  return shiftMonthYear(labelled, monthsBetween(base, nextDue)) ?? labelled;
}
