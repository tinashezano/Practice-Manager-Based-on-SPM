import { describe, expect, it } from "vitest";
import { describeRule, nextDate, nextInSeries, presetOf, presetRule, type RepeatRule } from "@/lib/recurrence";

const r = (x: Partial<RepeatRule> & Pick<RepeatRule, "freq">): RepeatRule => ({ interval: 1, ends: { type: "never" }, ...x });

describe("repeat rules", () => {
  it("daily, every N days and days after completion", () => {
    expect(nextDate(r({ freq: "daily" }), "2026-12-07")).toBe("2026-12-08");
    expect(nextDate(r({ freq: "daily", interval: 3 }), "2026-12-30")).toBe("2027-01-02");
    expect(nextDate(r({ freq: "afterDays", interval: 5 }), "2026-12-07")).toBe("2026-12-12");
  });

  it("weekly on chosen days, every N weeks", () => {
    const monThu = r({ freq: "weekly", weekdays: [1, 4] });
    expect(nextDate(monThu, "2026-12-07")).toBe("2026-12-10"); // Mon → Thu
    expect(nextDate(monThu, "2026-12-10")).toBe("2026-12-14"); // Thu → next Mon
    const fortnightly = r({ freq: "weekly", interval: 2, weekdays: [5] });
    expect(nextDate(fortnightly, "2026-12-11")).toBe("2026-12-25");
    expect(nextDate(r({ freq: "weekly", interval: 2 }), "2026-12-07")).toBe("2026-12-21"); // same weekday
  });

  it("monthly on a day, without drifting after short months", () => {
    const on31 = r({ freq: "monthly", monthDay: { type: "day", day: 31 } });
    expect(nextDate(on31, "2026-01-31")).toBe("2026-02-28");
    expect(nextDate(on31, "2026-02-28")).toBe("2026-03-31");
    expect(nextDate(r({ freq: "monthly", monthDay: { type: "day", day: 25 } }), "2026-12-07")).toBe("2026-12-25"); // later this month
    expect(nextDate(r({ freq: "monthly", interval: 2, monthDay: { type: "day", day: 25 } }), "2026-12-25")).toBe("2027-02-25");
    expect(nextDate(r({ freq: "monthly", interval: 3 }), "2026-11-30")).toBe("2027-02-28");
  });

  it("last day, last working day and nth weekday", () => {
    expect(nextDate(r({ freq: "monthly", monthDay: { type: "last" } }), "2026-01-31")).toBe("2026-02-28");
    // 31 Jan 2027 is a Sunday → Friday 29th; Dec 2026 ends on Thursday 31st.
    expect(nextDate(r({ freq: "monthly", monthDay: { type: "lastWorking" } }), "2026-12-31")).toBe("2027-01-29");
    expect(nextDate(r({ freq: "monthly", monthDay: { type: "nth", n: 2, weekday: 2 } }), "2026-12-08")).toBe("2027-01-12"); // 2nd Tuesday
    expect(nextDate(r({ freq: "monthly", monthDay: { type: "nth", n: -1, weekday: 5 } }), "2026-12-01")).toBe("2026-12-25"); // last Friday
  });

  it("yearly, including a set month and leap days", () => {
    expect(nextDate(r({ freq: "yearly", month: 2, monthDay: { type: "day", day: 28 } }), "2026-12-07")).toBe("2027-02-28");
    expect(nextDate(r({ freq: "yearly", monthDay: { type: "day", day: 29 } }), "2028-02-29")).toBe("2029-02-28");
  });

  it("ends after N times or on a date, and skips past dates", () => {
    const weekly = r({ freq: "weekly", ends: { type: "after", count: 3 } });
    expect(nextInSeries(weekly, "2026-12-07", 2)).toBe("2026-12-14");
    expect(nextInSeries(weekly, "2026-12-14", 3)).toBeNull();
    const until = r({ freq: "monthly", ends: { type: "on", date: "2027-01-31" } });
    expect(nextInSeries(until, "2026-12-15", 1)).toBe("2027-01-15");
    expect(nextInSeries(until, "2027-01-15", 2)).toBeNull();
    expect(nextInSeries(r({ freq: "weekly" }), "2026-11-02", 1, "2026-12-07")).toBe("2026-12-07");
  });

  it("presets and labels", () => {
    expect(presetOf(presetRule("monthly", "2026-12-25"), "2026-12-25")).toBe("monthly");
    expect(presetOf(r({ freq: "weekly", weekdays: [1, 3] }), "2026-12-07")).toBe("custom");
    expect(presetOf(null, "2026-12-07")).toBe("none");
    expect(describeRule(r({ freq: "weekly", interval: 2, weekdays: [4, 1] }))).toBe("Every 2 weeks on Mon, Thu");
    expect(describeRule(r({ freq: "monthly", monthDay: { type: "lastWorking" }, ends: { type: "after", count: 12 } }))).toBe("Monthly on the last working day · 12 times");
    expect(describeRule(r({ freq: "afterDays", interval: 3 }))).toBe("3 days after completion");
  });
});

import { formatZAR } from "@/lib/deal-meta";

describe("formatZAR", () => {
  it("formats rands with South African spacing", () => {
    expect(formatZAR(4_800_000)).toBe("R 48 000");
    expect(formatZAR(0)).toBe("R 0");
    expect(formatZAR(123_456_789)).toBe("R 1 234 568");
  });
});
