import { z } from "zod";
import { addDays, formatDate, startOfWeek } from "@/lib/dates";
import { saHolidays } from "@/lib/holidays";

// Repeat rules for tasks and job templates, like ClickUp's "Recurring":
// daily / weekly on chosen days / monthly on a day, the last (working) day or
// e.g. the 2nd Tuesday / yearly / N days after completion, every N periods,
// ending never, on a date or after N times. Pure date maths, client-safe.

const weekday = z.number().int().min(1).max(7); // 1 = Monday … 7 = Sunday

export const monthDaySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("day"), day: z.number().int().min(1).max(31) }),
  z.object({ type: z.literal("last") }),
  z.object({ type: z.literal("lastWorking") }),
  z.object({ type: z.literal("nth"), n: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]), weekday }),
]);

export const repeatSchema = z.object({
  freq: z.enum(["daily", "weekly", "monthly", "yearly", "afterDays"]),
  interval: z.number().int().min(1).max(365),
  weekdays: z.array(weekday).max(7).optional(),
  monthDay: monthDaySchema.optional(),
  month: z.number().int().min(1).max(12).optional(),
  ends: z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("never") }),
      z.object({ type: z.literal("on"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
      z.object({ type: z.literal("after"), count: z.number().int().min(1).max(999) }),
    ])
    .default({ type: "never" }),
});

export type RepeatRule = z.infer<typeof repeatSchema>;
export type MonthDay = z.infer<typeof monthDaySchema>;

/** Reads stored JSON; anything invalid counts as "doesn't repeat". */
export function parseRule(raw: unknown): RepeatRule | null {
  const r = repeatSchema.safeParse(raw);
  return r.success ? r.data : null;
}

// ---------- Date helpers ----------

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
/** 1 = Monday … 7 = Sunday. */
export const isoWeekday = (iso: string) => ((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const holidayCache = new Map<number, Set<string>>();
function isHoliday(iso: string) {
  const y = Number(iso.slice(0, 4));
  if (!holidayCache.has(y)) holidayCache.set(y, new Set(saHolidays(y).map((h) => h.date)));
  return holidayCache.get(y)!.has(iso);
}
const isWorkingDay = (iso: string) => isoWeekday(iso) <= 5 && !isHoliday(iso);

/** The date a month-day option lands on in a given month (m is 1–12). */
export function dayInMonth(y: number, m: number, opt: MonthDay): string {
  const last = lastDayOf(y, m);
  switch (opt.type) {
    case "day":
      return ymd(y, m, Math.min(opt.day, last));
    case "last":
      return ymd(y, m, last);
    case "lastWorking": {
      let d = ymd(y, m, last);
      while (!isWorkingDay(d)) d = addDays(d, -1);
      return d;
    }
    case "nth": {
      if (opt.n === -1) {
        let d = ymd(y, m, last);
        while (isoWeekday(d) !== opt.weekday) d = addDays(d, -1);
        return d;
      }
      let d = ymd(y, m, 1);
      while (isoWeekday(d) !== opt.weekday) d = addDays(d, 1);
      return addDays(d, (opt.n - 1) * 7);
    }
  }
}

function addMonths(y: number, m: number, k: number): [number, number] {
  const t = y * 12 + (m - 1) + k;
  return [Math.floor(t / 12), (t % 12) + 1];
}

/**
 * The next date after `anchor` (YYYY-MM-DD) for a rule, ignoring how it ends.
 * For "days after", the anchor is the completion date.
 */
export function nextDate(rule: RepeatRule, anchor: string): string {
  switch (rule.freq) {
    case "daily":
    case "afterDays":
      return addDays(anchor, rule.interval);
    case "weekly": {
      const days = rule.weekdays?.length ? rule.weekdays : [isoWeekday(anchor)];
      const base = startOfWeek(anchor);
      for (let d = addDays(anchor, 1), i = 0; i < 7 * rule.interval + 7; d = addDays(d, 1), i++) {
        const weeks = Math.round((new Date(`${startOfWeek(d)}T00:00:00Z`).getTime() - new Date(`${base}T00:00:00Z`).getTime()) / (7 * 86_400_000));
        if (weeks % rule.interval === 0 && days.includes(isoWeekday(d))) return d;
      }
      return addDays(anchor, 7 * rule.interval);
    }
    case "monthly":
    case "yearly": {
      const [y, m, d] = parts(anchor);
      const step = rule.freq === "yearly" ? 12 * rule.interval : rule.interval;
      const opt = rule.monthDay ?? { type: "day", day: d };
      // Yearly rules can name their month; otherwise the anchor's month.
      let [cy, cm] = rule.freq === "yearly" && rule.month ? [y, rule.month] : [y, m];
      for (let i = 0; i < 50; i++) {
        const candidate = dayInMonth(cy, cm, opt);
        if (candidate > anchor) return candidate;
        [cy, cm] = addMonths(cy, cm, step);
      }
      return addDays(anchor, 30 * step);
    }
  }
}

/**
 * The next occurrence for a series, or null when it has ended. `occurrence`
 * is which one the current item is (1 = the first). `notBefore` skips dates
 * already in the past (a weekly task finished three weeks late moves on to
 * the next upcoming week rather than creating overdue copies).
 */
export function nextInSeries(rule: RepeatRule, anchor: string, occurrence: number, notBefore?: string): string | null {
  if (rule.ends.type === "after" && occurrence >= rule.ends.count) return null;
  let next = nextDate(rule, anchor);
  if (notBefore && rule.freq !== "afterDays") for (let i = 0; next < notBefore && i < 500; i++) next = nextDate(rule, next);
  if (rule.ends.type === "on" && next > rule.ends.date) return null;
  return next;
}

// ---------- Presets and words ----------

export type Preset = "none" | "daily" | "weekly" | "monthly" | "yearly" | "afterDays" | "custom";

/** The dropdown's quick choices, based on the task's due date (or today). */
export function presetRule(preset: Exclude<Preset, "none" | "custom">, anchor: string, afterDays = 1): RepeatRule {
  const [, m, d] = parts(anchor);
  switch (preset) {
    case "daily":
      return { freq: "daily", interval: 1, ends: { type: "never" } };
    case "weekly":
      return { freq: "weekly", interval: 1, weekdays: [isoWeekday(anchor)], ends: { type: "never" } };
    case "monthly":
      return { freq: "monthly", interval: 1, monthDay: { type: "day", day: d }, ends: { type: "never" } };
    case "yearly":
      return { freq: "yearly", interval: 1, month: m, monthDay: { type: "day", day: d }, ends: { type: "never" } };
    case "afterDays":
      return { freq: "afterDays", interval: afterDays, ends: { type: "never" } };
  }
}

/** Which dropdown entry a rule matches (anything more specific is "custom"). */
export function presetOf(rule: RepeatRule | null, anchor: string): Preset {
  if (!rule) return "none";
  if (rule.freq === "afterDays") return "afterDays";
  if (rule.ends.type !== "never") return "custom";
  for (const p of ["daily", "weekly", "monthly", "yearly"] as const) {
    if (JSON.stringify(presetRule(p, anchor)) === JSON.stringify({ ...rule, ends: { type: "never" } })) return p;
  }
  return "custom";
}

export const WEEKDAY_SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAY_LONG = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ORD = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const NTH: Record<string, string> = { "1": "first", "2": "second", "3": "third", "4": "fourth", "-1": "last" };

function monthDayWords(opt: MonthDay | undefined) {
  if (!opt) return "";
  if (opt.type === "day") return `on the ${ORD(opt.day)}`;
  if (opt.type === "last") return "on the last day";
  if (opt.type === "lastWorking") return "on the last working day";
  return `on the ${NTH[String(opt.n)]} ${WEEKDAY_LONG[opt.weekday]}`;
}

/** "Every 2 weeks on Mon, Thu · 6 times" */
export function describeRule(rule: RepeatRule | null): string {
  if (!rule) return "Doesn't repeat";
  const n = rule.interval;
  const every = (one: string, many: string) => (n === 1 ? `Every ${one}` : `Every ${n} ${many}`);
  let text: string;
  switch (rule.freq) {
    case "daily":
      text = n === 1 ? "Daily" : every("day", "days");
      break;
    case "afterDays":
      text = `${n} day${n === 1 ? "" : "s"} after completion`;
      break;
    case "weekly":
      text = `${n === 1 ? "Weekly" : every("week", "weeks")}${rule.weekdays?.length ? ` on ${[...rule.weekdays].sort().map((d) => WEEKDAY_SHORT[d]).join(", ")}` : ""}`;
      break;
    case "monthly":
      text = `${n === 1 ? "Monthly" : every("month", "months")} ${monthDayWords(rule.monthDay)}`.trim();
      break;
    case "yearly":
      text = `${n === 1 ? "Yearly" : every("year", "years")}${rule.month ? ` in ${MONTHS[rule.month]}` : ""} ${monthDayWords(rule.monthDay)}`.trim();
      break;
  }
  if (rule.ends.type === "on") text += ` · until ${formatDate(rule.ends.date, { day: "numeric", month: "short", year: "numeric" })}`;
  if (rule.ends.type === "after") text += ` · ${rule.ends.count} time${rule.ends.count === 1 ? "" : "s"}`;
  return text;
}

/** A short name for one period of a recurring project: "January 2027", "2027", "7 Dec 2026". */
export function periodLabel(rule: RepeatRule, start: string) {
  if (rule.freq === "monthly") return formatDate(start, { month: "long", year: "numeric" });
  if (rule.freq === "yearly") return start.slice(0, 4);
  return formatDate(start, { day: "numeric", month: "short", year: "numeric" });
}
