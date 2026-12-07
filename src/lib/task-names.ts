import type { Covers } from "@prisma/client";
import { toISODate, todayISO } from "@/lib/dates";
import { db } from "@/lib/db";
import { hasVariables, renderName } from "@/lib/name-vars";

/**
 * Fills a task title's {{variables}} for its date (due date, else start date,
 * else today) and client. Returns the title to store and the pattern to keep
 * (null when the title has no variables).
 */
export async function taskTitle(text: string, t: { clientId: string | null; dueDate?: Date | null; startDate?: Date | null; covers?: Covers | null }) {
  if (!hasVariables(text)) return { title: text, titlePattern: null };
  const client = t.clientId ? await db.client.findUnique({ where: { id: t.clientId }, select: { name: true, yearEndMonth: true } }) : null;
  const date = toISODate(t.dueDate ?? t.startDate) || todayISO();
  return { title: renderName(text, { date, covers: t.covers, yearEndMonth: client?.yearEndMonth, client: client?.name }) || text, titlePattern: text };
}
