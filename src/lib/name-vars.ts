// Dynamic names: {{month_name}}, {{year}}, {{fy}}, {{date_formatted:DD MMM YYYY}} …
// in task titles and project names, filled in when each task or project is
// created so search, lists and dashboards show "Monthly Report – May 2026".
// Pure and client-safe (the editors use it for live previews).

export type Covers = "CURRENT" | "PREV_MONTH" | "PREV_QUARTER" | "PREV_YEAR";

export const COVERS_LABELS: Record<Covers, string> = {
  CURRENT: "The period it's in",
  PREV_MONTH: "The previous month",
  PREV_QUARTER: "The previous quarter",
  PREV_YEAR: "The previous year",
};

export type NameContext = {
  /** The task's due date or the project's period start (YYYY-MM-DD). */
  date: string;
  /** Shift the date to the period the work is about (e.g. June's task covers May). */
  covers?: Covers | null;
  /** Client's financial year-end month (1–12); none = December. */
  yearEndMonth?: number | null;
  client?: string | null;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number) => String(n).padStart(2, "0");

/** The same day `k` months earlier/later, clamped to the month's end (31 Mar − 1 month → 28 Feb). */
export function shiftMonths(iso: string, k: number) {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const t = y * 12 + (m - 1) + k;
  const ny = Math.floor(t / 12);
  const nm = (t % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}

const OFFSET: Record<Covers, number> = { CURRENT: 0, PREV_MONTH: -1, PREV_QUARTER: -3, PREV_YEAR: -12 };
export const coveredDate = (date: string, covers?: Covers | null) => shiftMonths(date, OFFSET[covers ?? "CURRENT"]);

/** ISO 8601 week number and its year (week 1 contains the year's first Thursday). */
export function isoWeek(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // Thursday of this week
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { week: Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7), year: d.getUTCFullYear() };
}

/** "DD MMM YYYY" → "07 Jun 2026". Codes: YYYY YY MMMM MMM MM M dddd ddd DD D; anything else is kept. */
export function formatPattern(iso: string, format: string) {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return format.replace(/YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D/g, (t) => {
    switch (t) {
      case "YYYY": return String(y);
      case "YY": return String(y).slice(2);
      case "MMMM": return MONTHS[m - 1]!;
      case "MMM": return MONTHS[m - 1]!.slice(0, 3);
      case "MM": return pad(m);
      case "M": return String(m);
      case "dddd": return DAYS[dow]!;
      case "ddd": return DAYS[dow]!.slice(0, 3);
      case "DD": return pad(d);
      default: return String(d);
    }
  });
}

/**
 * SA two-monthly VAT period (Category A) containing a date: periods end on the
 * last day of February, April, June, August, October and December, so
 * 15 May 2026 is in "May–Jun 2026". Every period sits inside one calendar year.
 */
export function vatPeriod(iso: string) {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  const end = m % 2 === 0 ? m : m + 1;
  const short = (n: number) => MONTHS[n - 1]!.slice(0, 3);
  return { label: `${short(end - 1)}–${short(end)} ${y}`, end: `${MONTHS[end - 1]} ${y}` };
}

/** Moves a Saturday or Sunday back to the Friday before (SARS: pay by the last business day). */
function lastBusinessDay(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  const back = d.getUTCDay() === 6 ? 1 : d.getUTCDay() === 0 ? 2 : 0;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/**
 * Provisional tax due dates for the year of assessment containing a date,
 * ending on the last day of month `yearEnd` (2 = February, the SA tax year):
 * the first six months into the year (31 August for February), the second on
 * the year's last day. Weekends move to the Friday before, e.g. the 2027 tax
 * year: 31 Aug 2026 and 26 Feb 2027; a June year-end: 31 Dec and 30 Jun.
 */
export function provisionalDates(iso: string, yearEnd = 2) {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  const endYear = m > yearEnd ? y + 1 : y;
  const monthEnd = (year: number, month: number) => {
    const t = year * 12 + month - 1;
    const yy = Math.floor(t / 12);
    const mm = (t % 12) + 1;
    return `${yy}-${pad(mm)}-${pad(new Date(Date.UTC(yy, mm, 0)).getUTCDate())}`;
  };
  return {
    first: lastBusinessDay(monthEnd(endYear, yearEnd - 6)),
    second: lastBusinessDay(monthEnd(endYear, yearEnd)),
  };
}

/** The values for a context (after "covers" is applied). */
export function nameValues(ctx: NameContext): Record<string, string> {
  const date = coveredDate(ctx.date, ctx.covers);
  const [y, m] = date.split("-").map(Number) as [number, number];
  const prev = shiftMonths(date, -1);
  const [py, pm] = prev.split("-").map(Number) as [number, number];
  const yearEnd = ctx.yearEndMonth && ctx.yearEndMonth >= 1 && ctx.yearEndMonth <= 12 ? ctx.yearEndMonth : 12;
  return {
    month_name: MONTHS[m - 1]!,
    month_short: MONTHS[m - 1]!.slice(0, 3),
    month_number: pad(m),
    month_name_minus_1: MONTHS[pm - 1]!,
    month_year_minus_1: `${MONTHS[pm - 1]} ${py}`,
    year: String(y),
    year_minus_1: String(y - 1),
    year_short: String(y).slice(2),
    quarter: `Q${Math.ceil(m / 3)}`,
    week_number: String(isoWeek(date).week),
    provisional_1_due: formatPattern(provisionalDates(date).first, "D MMM YYYY"),
    provisional_2_due: formatPattern(provisionalDates(date).second, "D MMM YYYY"),
    // Same, for the client's own year of assessment (February when none is set).
    provisional_1_due_fy: formatPattern(provisionalDates(date, ctx.yearEndMonth ?? 2).first, "D MMM YYYY"),
    provisional_2_due_fy: formatPattern(provisionalDates(date, ctx.yearEndMonth ?? 2).second, "D MMM YYYY"),
    vat_period: vatPeriod(date).label,
    vat_period_end: vatPeriod(date).end,
    vat_period_minus_1: vatPeriod(shiftMonths(date, -2)).label,
    // SA tax year runs 1 March to the end of February, named after the year it ends.
    tax_year: String(m >= 3 ? y + 1 : y),
    // The client's financial year containing the date, named after the year it ends.
    fy: String(m > yearEnd ? y + 1 : y),
    client: ctx.client ?? "",
  };
}

/** Fills {{variables}} in a name. Unknown variables are left as typed. */
export function renderName(pattern: string, ctx: NameContext) {
  const values = nameValues(ctx);
  const date = coveredDate(ctx.date, ctx.covers);
  return pattern
    .replace(/\{\{\s*date_formatted\s*:\s*([^}]+?)\s*\}\}/g, (_, fmt: string) => formatPattern(date, fmt))
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (all, key: string) => (key in values && (key !== "client" || values.client) ? values[key]! : all))
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** The suffix recurring projects get when their name has no variables: "– June 2026", "– 2026", "– 7 Jun 2026". */
export function defaultPeriodPattern(freq: string) {
  return freq === "monthly" ? "{{month_short}} {{year_short}}" : freq === "yearly" ? "{{year}}" : "{{date_formatted:D MMM YYYY}}";
}

/** A recurring name with the period added: "Monthly Bookkeeping {{month_short}} {{year_short}}", "AFS – {{year}}". */
export function withPeriodPattern(base: string, freq: string) {
  return freq === "monthly" ? `${base} ${defaultPeriodPattern(freq)}` : `${base} – ${defaultPeriodPattern(freq)}`;
}

// ---------- "Monthly Bookkeeping Jan 27": month + year in monthly headings ----------

const SHORT = MONTHS.map((m) => m.slice(0, 3));
const MONTH_ALT = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec";
// Month + year (full or short, 2- or 4-digit year), with any dash before it.
const MONTH_YEAR = new RegExp(`(?:\\s*[–—-])?\\s*\\b(${MONTH_ALT})\\.?\\s+'?(\\d{4}|\\d{2})\\b`, "i");
// A full month name with no year after it ("Payroll – December").
const MONTH_ONLY = new RegExp(`(?:\\s*[–—-])?\\s*\\b(${MONTHS.join("|")})\\b(?!\\.?\\s+'?\\d)`);
const monthIndex = (word: string) => SHORT.findIndex((m) => m.toLowerCase() === word.slice(0, 3).toLowerCase());

/** "Jan 27" for a date. */
export function monthYearLabel(iso: string) {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  return `${SHORT[m - 1]} ${String(y).slice(2)}`;
}

/**
 * Work that happens every month and should carry "Jan 27" in its heading:
 * a monthly repeat, or (with no repeat set) a bookkeeping / payroll / EMP201 /
 * management accounts / "monthly" name. VAT (2-monthly), annual and
 * provisional work keep their own period names.
 */
export function isMonthlyWork(name: string, rule?: { freq?: string; interval?: number } | null) {
  if (/\bvat|annual|provisional|year[- ]?end|\bafs\b/i.test(name)) return false;
  if (rule?.freq) return rule.freq === "monthly" && (rule.interval ?? 1) === 1;
  return /book\s*-?keeping|payroll|emp\s*-?201|management accounts|\bmonthly\b/i.test(name);
}

/**
 * The heading in the house style: "Monthly Bookkeeping – December 2026" →
 * "Monthly Bookkeeping Dec 26"; a name with no month gets the month of `iso`
 * added. Running it again changes nothing.
 */
export function withMonthYear(name: string, iso: string) {
  const tidy = (s: string) => s.replace(/\s{2,}/g, " ").trim();
  const my = name.match(MONTH_YEAR);
  if (my) {
    const yy = my[2]!.length === 4 ? my[2]!.slice(2) : my[2]!;
    return tidy(name.replace(MONTH_YEAR, ` ${SHORT[monthIndex(my[1]!)]} ${yy}`));
  }
  const mo = name.match(MONTH_ONLY);
  if (mo) {
    // The year that puts that month closest to the date.
    const [y, m] = iso.split("-").map(Number) as [number, number];
    const k = monthIndex(mo[1]!) + 1;
    const year = [y - 1, y, y + 1].sort((a, b) => Math.abs(a * 12 + k - (y * 12 + m)) - Math.abs(b * 12 + k - (y * 12 + m)))[0]!;
    return tidy(name.replace(MONTH_ONLY, ` ${SHORT[k - 1]} ${String(year).slice(2)}`));
  }
  return tidy(`${name.replace(/\s*[–—-]\s*$/, "")} ${monthYearLabel(iso)}`);
}

/** Moves the month in a heading on by `months` ("EMP201 Dec 26" + 1 → "EMP201 Jan 27"); null if it has none. */
export function shiftMonthYear(name: string, months: number) {
  const my = name.match(MONTH_YEAR);
  if (!my) return null;
  const y = Number(my[2]!.length === 4 ? my[2] : `20${my[2]}`);
  const t = y * 12 + monthIndex(my[1]!) + months;
  return withMonthYear(name.replace(MONTH_YEAR, ""), `${Math.floor(t / 12)}-${pad((t % 12) + 1)}-01`);
}

/** Old monthly patterns to the house style: "X – {{month_name}} {{year}}" → "X {{month_short}} {{year_short}}". */
export function shortMonthPattern(pattern: string) {
  return pattern
    .replace(/(?:\s*[–—-])?\s*\{\{\s*month_name\s*\}\}\s+\{\{\s*year\s*\}\}/g, " {{month_short}} {{year_short}}")
    .replace(/(?:\s*[–—-])?\s*\{\{\s*month_short\s*\}\}\s+\{\{\s*year\s*\}\}/g, " {{month_short}} {{year_short}}")
    .trim();
}

export const hasVariables = (s: string | null | undefined) => !!s && /\{\{[^}]+\}\}/.test(s);

/**
 * For the "Insert variable" menus: the ones that suit project names in the
 * practice. month_number, week_number, client and the individuals' provisional
 * dates (provisional_1_due / _2_due) still fill in where already used, but
 * aren't offered.
 */
export const NAME_VARIABLES: { key: string; label: string; example?: string }[] = [
  { key: "month_name", label: "Month", example: "June" },
  { key: "month_short", label: "Month, short", example: "Jun" },
  { key: "month_name_minus_1", label: "Previous month", example: "May" },
  { key: "month_year_minus_1", label: "Previous month + year", example: "May 2026" },
  { key: "year", label: "Year", example: "2026" },
  { key: "year_minus_1", label: "Previous year", example: "2025" },
  { key: "year_short", label: "Year, short", example: "26" },
  { key: "quarter", label: "Quarter", example: "Q2" },
  { key: "fy", label: "Client's financial year" },
  { key: "tax_year", label: "SA tax year (Mar–Feb)" },
  { key: "vat_period", label: "VAT period, 2-monthly", example: "May–Jun 2026" },
  { key: "vat_period_minus_1", label: "Previous VAT period", example: "Mar–Apr 2026" },
  { key: "vat_period_end", label: "VAT period end", example: "June 2026" },
  { key: "provisional_1_due_fy", label: "Provisional 1st payment (6 months into the client's year)" },
  { key: "provisional_2_due_fy", label: "Provisional 2nd payment (client's year-end)" },
  { key: "date_formatted:DD MMM YYYY", label: "Date, your format", example: "07 Jun 2026" },
];

// ---------- Annual work: "Annual Financial Statements Dec 26", "CIPC Annual Return Mar 26" ----------

// A year on its own: "FY2026", "FY 26", "– 2026".
const YEAR_TOKEN = /(?:\s*[–—-])?\s*\b(?:FY\s?'?(\d{4}|\d{2})|(20\d{2}))\b/i;
const tokenYear = (m: RegExpMatchArray) => 2000 + Number((m[1] ?? m[2]!).slice(-2));
const tidyName = (s: string) => s.replace(/\s{2,}/g, " ").trim();

export const isAnnualFinancials = (name: string) => /annual financial statements?|\bafs\b/i.test(name);
export const isCipcAnnualReturn = (name: string) => /\bannual returns?\b/i.test(name) && !/\b(tax|itr\d*|vat|emp|income)\b/i.test(name);

/**
 * AFS heading with the client's year-end: "Annual Financial Statements FY2026"
 * → "Annual Financial Statements Dec 26" (December year-end). With no year in
 * the name, the latest year-end on or before `iso` is used.
 */
export function withYearEnd(name: string, yearEndMonth: number | null | undefined, iso: string) {
  if (MONTH_YEAR.test(name)) return withMonthYear(name, iso);
  const ye = yearEndMonth && yearEndMonth >= 1 && yearEndMonth <= 12 ? yearEndMonth : 12;
  const tok = name.match(YEAR_TOKEN);
  const [y, m] = iso.split("-").map(Number) as [number, number];
  const year = tok ? tokenYear(tok) : m >= ye ? y : y - 1;
  const label = `${SHORT[ye - 1]} ${String(year).slice(2)}`;
  return tidyName(tok ? name.replace(YEAR_TOKEN, ` ${label}`) : `${name.replace(/\s*[–—-]\s*$/, "")} ${label}`);
}

/** CIPC annual return heading with the month it falls due: "CIPC Annual Return – 2026" → "CIPC Annual Return Mar 26". */
export function withDueMonth(name: string, iso: string) {
  if (MONTH_YEAR.test(name)) return withMonthYear(name, iso);
  const tok = name.match(YEAR_TOKEN);
  if (!tok) return withMonthYear(name, iso);
  const m = Number(iso.slice(5, 7));
  return tidyName(name.replace(YEAR_TOKEN, ` ${SHORT[m - 1]} ${String(tokenYear(tok)).slice(2)}`));
}

/**
 * Any heading in the house style: monthly work by the month it covers, AFS by
 * the client's year-end, CIPC annual returns by the month they're due. Other
 * names are returned unchanged.
 */
export function houseStyleName(
  name: string,
  o: { start: string; due?: string | null; covers?: Covers | null; yearEndMonth?: number | null; rule?: { freq?: string; interval?: number } | null },
) {
  if (isAnnualFinancials(name)) return withYearEnd(name, o.yearEndMonth, o.due ?? o.start);
  if (isCipcAnnualReturn(name)) return withDueMonth(name, o.due ?? o.start);
  if (isMonthlyWork(name, o.rule)) return withMonthYear(name, coveredDate(o.start, o.covers));
  return name;
}

/** The name a project or task gets: variables filled in, then the house style. */
export function finalName(pattern: string, ctx: NameContext, rule?: { freq?: string; interval?: number } | null) {
  return houseStyleName(renderName(pattern, ctx), { start: ctx.date, covers: ctx.covers, yearEndMonth: ctx.yearEndMonth, rule });
}
