import { describe, expect, it } from "vitest";
import { workingDaysAhead } from "@/lib/due-reminders";
import { holidayMap } from "@/lib/holidays";

describe("due reminder window", () => {
  const h = holidayMap("2026-01-01", "2026-12-31");

  it("looks ahead the next working day", () => {
    expect(workingDaysAhead("2026-11-18", 1, h)).toBe("2026-11-19"); // Wed → Thu
    expect(workingDaysAhead("2026-11-20", 1, h)).toBe("2026-11-23"); // Fri → Mon
    expect(workingDaysAhead("2026-11-18", 0, h)).toBe("2026-11-18"); // today only
  });

  it("skips public holidays", () => {
    expect(workingDaysAhead("2026-12-24", 1, h)).toBe("2026-12-28"); // Christmas, Day of Goodwill, weekend
  });
});
