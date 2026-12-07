import { describe, expect, it } from "vitest";
import { formatPattern, hasVariables, isoWeek, renderName } from "@/lib/name-vars";

describe("dynamic names", () => {
  it("fills month, year and quarter from the date", () => {
    expect(renderName("Monthly Report – {{month_name}} {{year}}", { date: "2026-06-15" })).toBe("Monthly Report – June 2026");
    expect(renderName("{{month_short}}/{{month_number}} {{quarter}}", { date: "2026-11-02" })).toBe("Nov/11 Q4");
  });

  it("the previous month, rolling over the year in January", () => {
    expect(renderName("Report {{month_name_minus_1}}", { date: "2026-06-01" })).toBe("Report May");
    expect(renderName("Report {{month_year_minus_1}}", { date: "2027-01-10" })).toBe("Report December 2026");
    expect(renderName("AFS {{year_minus_1}}", { date: "2026-03-01" })).toBe("AFS 2025");
  });

  it("'covers' shifts every variable to the period the work is about", () => {
    expect(renderName("Bookkeeping {{month_name}} {{year}}", { date: "2027-01-10", covers: "PREV_MONTH" })).toBe("Bookkeeping December 2026");
    expect(renderName("VAT {{quarter}} {{year}}", { date: "2027-01-25", covers: "PREV_QUARTER" })).toBe("VAT Q4 2026");
    expect(renderName("AFS {{year}}", { date: "2026-04-01", covers: "PREV_YEAR" })).toBe("AFS 2025");
    expect(renderName("{{month_name}}", { date: "2026-03-31", covers: "PREV_MONTH" })).toBe("February"); // clamps, no skip
  });

  it("financial year by client year-end, and the SA tax year", () => {
    // February year-end: Mar 2025 – Feb 2026 is FY2026.
    expect(renderName("AFS FY{{fy}}", { date: "2025-03-01", yearEndMonth: 2 })).toBe("AFS FY2026");
    expect(renderName("AFS FY{{fy}}", { date: "2026-02-28", yearEndMonth: 2 })).toBe("AFS FY2026");
    // Prepared in May 2026, covering the previous year → FY2026.
    expect(renderName("AFS FY{{fy}}", { date: "2026-05-15", covers: "PREV_YEAR", yearEndMonth: 2 })).toBe("AFS FY2026");
    expect(renderName("FY{{fy}}", { date: "2026-05-15" })).toBe("FY2026"); // no year-end: calendar year
    expect(renderName("ITR {{tax_year}}", { date: "2026-02-28" })).toBe("ITR 2026");
    expect(renderName("ITR {{tax_year}}", { date: "2026-03-01" })).toBe("ITR 2027");
  });

  it("fills provisional tax due dates for the tax year, moving weekends to Friday", () => {
    const both = "IRP6 {{provisional_1_due}} / {{provisional_2_due}}";
    expect(renderName(both, { date: "2026-03-01" })).toBe("IRP6 31 Aug 2026 / 26 Feb 2027");
    expect(renderName(both, { date: "2027-02-15" })).toBe("IRP6 31 Aug 2026 / 26 Feb 2027");
    expect(renderName(both, { date: "2027-06-01" })).toBe("IRP6 31 Aug 2027 / 29 Feb 2028");
    // 31 Aug 2025 was a Sunday.
    expect(renderName(both, { date: "2025-05-01" })).toBe("IRP6 29 Aug 2025 / 27 Feb 2026");
  });

  it("fills provisional tax due dates for the client's own year of assessment", () => {
    const both = "IRP6 {{provisional_1_due_fy}} / {{provisional_2_due_fy}}";
    // June year-end: year Jul 2026 – Jun 2027 → 31 Dec 2026 (Thu) and 30 Jun 2027 (Wed).
    expect(renderName(both, { date: "2026-07-01", yearEndMonth: 6 })).toBe("IRP6 31 Dec 2026 / 30 Jun 2027");
    expect(renderName(both, { date: "2027-06-30", yearEndMonth: 6 })).toBe("IRP6 31 Dec 2026 / 30 Jun 2027");
    // December year-end (e.g. Botlhale AI): a project in December 2026 → 30 Jun 2026 and 31 Dec 2026.
    expect(renderName(both, { date: "2026-12-07", yearEndMonth: 12 })).toBe("IRP6 30 Jun 2026 / 31 Dec 2026");
    expect(renderName(both, { date: "2027-01-04", yearEndMonth: 12 })).toBe("IRP6 30 Jun 2027 / 31 Dec 2027");
    expect(renderName(both, { date: "2026-03-10", yearEndMonth: 12 })).toBe("IRP6 30 Jun 2026 / 31 Dec 2026");
    // September year-end: Oct 2026 – Sep 2027 → 31 Mar 2027 (Wed), 30 Sep 2027 (Thu).
    expect(renderName(both, { date: "2026-10-01", yearEndMonth: 9 })).toBe("IRP6 31 Mar 2027 / 30 Sep 2027");
    // March year-end: Apr 2026 – Mar 2027; 30 Sep 2026 (Wed), 31 Mar 2027 (Wed).
    expect(renderName(both, { date: "2026-04-01", yearEndMonth: 3 })).toBe("IRP6 30 Sep 2026 / 31 Mar 2027");
    // Weekend: Feb year-end without a client setting falls back to the tax year.
    expect(renderName(both, { date: "2026-03-01" })).toBe("IRP6 31 Aug 2026 / 26 Feb 2027");
  });

  it("fills two-monthly VAT periods ending Feb, Apr, Jun, Aug, Oct, Dec", () => {
    expect(renderName("VAT201 {{vat_period}}", { date: "2026-05-15" })).toBe("VAT201 May–Jun 2026");
    expect(renderName("VAT201 {{vat_period}}", { date: "2026-06-30" })).toBe("VAT201 May–Jun 2026");
    expect(renderName("VAT201 {{vat_period}}", { date: "2026-01-01" })).toBe("VAT201 Jan–Feb 2026");
    expect(renderName("VAT201 {{vat_period}}", { date: "2026-12-31" })).toBe("VAT201 Nov–Dec 2026");
    expect(renderName("VAT {{vat_period_end}}", { date: "2026-03-10" })).toBe("VAT April 2026");
    // Return filed in July covers the period just ended; across the new year too.
    expect(renderName("VAT201 {{vat_period_minus_1}}", { date: "2026-07-01" })).toBe("VAT201 May–Jun 2026");
    expect(renderName("VAT201 {{vat_period_minus_1}}", { date: "2027-01-05" })).toBe("VAT201 Nov–Dec 2026");
    expect(renderName("VAT201 {{vat_period}}", { date: "2026-07-01", covers: "PREV_MONTH" })).toBe("VAT201 May–Jun 2026");
  });

  it("ISO weeks around New Year", () => {
    expect(isoWeek("2026-06-07")).toEqual({ week: 23, year: 2026 });
    expect(isoWeek("2027-01-01")).toEqual({ week: 53, year: 2026 }); // Friday, belongs to 2026's last week
    expect(isoWeek("2024-12-30")).toEqual({ week: 1, year: 2025 });
    expect(renderName("Week {{week_number}}", { date: "2026-12-28" })).toBe("Week 53");
  });

  it("custom date formats", () => {
    expect(renderName("Due {{date_formatted:DD MMM YYYY}}", { date: "2026-06-07" })).toBe("Due 07 Jun 2026");
    expect(formatPattern("2026-06-07", "dddd D MMMM YY")).toBe("Sunday 7 June 26");
    expect(formatPattern("2026-06-07", "YYYY-MM-DD")).toBe("2026-06-07");
  });

  it("client name, unknown variables and detection", () => {
    expect(renderName("{{client}} payroll", { date: "2026-06-07", client: "Mokoena Bakery" })).toBe("Mokoena Bakery payroll");
    expect(renderName("Keep {{nonsense}} as typed", { date: "2026-06-07" })).toBe("Keep {{nonsense}} as typed");
    expect(hasVariables("Report {{ year }}")).toBe(true);
    expect(hasVariables("Report 2026")).toBe(false);
  });
});
