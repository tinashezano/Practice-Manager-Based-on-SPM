import { describe, expect, it } from "vitest";
import { finalName, houseStyleName, isMonthlyWork, shiftMonthYear, shortMonthPattern, withMonthYear, withPeriodPattern } from "@/lib/name-vars";

describe("monthly headings: 'Monthly Bookkeeping Jan 27'", () => {
  it("adds the month and year when missing", () => {
    expect(withMonthYear("Monthly Bookkeeping", "2027-01-15")).toBe("Monthly Bookkeeping Jan 27");
    expect(withMonthYear("EMP201 Payroll Submission", "2026-12-01")).toBe("EMP201 Payroll Submission Dec 26");
    expect(withMonthYear("Monthly Bookkeeping –", "2026-12-01")).toBe("Monthly Bookkeeping Dec 26");
  });
  it("rewrites other month styles, keeping the month already in the name", () => {
    expect(withMonthYear("Monthly Bookkeeping – December 2026", "2027-01-01")).toBe("Monthly Bookkeeping Dec 26");
    expect(withMonthYear("Monthly Bookkeeping - Nov 2026", "2027-01-01")).toBe("Monthly Bookkeeping Nov 26");
    expect(withMonthYear("EMP201 Payroll Submission – January", "2026-12-20")).toBe("EMP201 Payroll Submission Jan 27");
    expect(withMonthYear("EMP201 Payroll Submission – December", "2027-01-05")).toBe("EMP201 Payroll Submission Dec 26");
  });
  it("leaves names already in the style alone (safe to run again)", () => {
    for (const n of ["Monthly Bookkeeping Jan 27", "Botlhale AI Payroll Dec 26"]) expect(withMonthYear(n, "2026-06-01")).toBe(n);
  });
  it("knows which work is monthly", () => {
    expect(isMonthlyWork("Monthly Bookkeeping")).toBe(true);
    expect(isMonthlyWork("EMP201 Payroll Submission")).toBe(true);
    expect(isMonthlyWork("Management accounts")).toBe(true);
    expect(isMonthlyWork("VAT201 Return")).toBe(false);
    expect(isMonthlyWork("Annual Financial Statements")).toBe(false);
    expect(isMonthlyWork("CIPC Annual Return")).toBe(false);
    expect(isMonthlyWork("Beneficial Ownership")).toBe(false);
    expect(isMonthlyWork("Client catch-up", { freq: "monthly", interval: 1 })).toBe(true);
    expect(isMonthlyWork("Bookkeeping", { freq: "monthly", interval: 2 })).toBe(false);
  });
  it("moves a heading on by whole months", () => {
    expect(shiftMonthYear("EMP201 Payroll Submission Dec 26", 1)).toBe("EMP201 Payroll Submission Jan 27");
    expect(shiftMonthYear("Monthly Bookkeeping – November 2026", 2)).toBe("Monthly Bookkeeping Jan 27");
    expect(shiftMonthYear("Monthly Bookkeeping", 1)).toBeNull();
  });
  it("new recurring projects get the style, using the period they cover", () => {
    const rule = { freq: "monthly", interval: 1 };
    expect(finalName(withPeriodPattern("Monthly Bookkeeping", "monthly"), { date: "2027-02-01", covers: "PREV_MONTH" }, rule)).toBe("Monthly Bookkeeping Jan 27");
    expect(finalName("Monthly Bookkeeping – {{month_name}} {{year}}", { date: "2027-01-01" }, rule)).toBe("Monthly Bookkeeping Jan 27");
    expect(finalName("EMP201 Payroll Submission", { date: "2027-01-01" }, null)).toBe("EMP201 Payroll Submission Jan 27");
    expect(finalName("VAT201 – {{vat_period}}", { date: "2027-01-01" }, { freq: "monthly", interval: 2 })).toBe("VAT201 – Jan–Feb 2027");
    expect(finalName("Annual Financial Statements", { date: "2027-01-01" }, null)).toBe("Annual Financial Statements Dec 26");
  });
  it("old stored patterns move to the short style", () => {
    expect(shortMonthPattern("Monthly Bookkeeping – {{month_name}} {{year}}")).toBe("Monthly Bookkeeping {{month_short}} {{year_short}}");
    expect(shortMonthPattern("Payroll {{month_short}} {{year_short}}")).toBe("Payroll {{month_short}} {{year_short}}");
  });
});

describe("annual headings", () => {
  it("AFS uses the client's year-end month and year", () => {
    expect(houseStyleName("Annual Financial Statements FY2026", { start: "2027-01-10", yearEndMonth: 12 })).toBe("Annual Financial Statements Dec 26");
    expect(houseStyleName("Annual Financial Statements", { start: "2027-01-10", yearEndMonth: 12 })).toBe("Annual Financial Statements Dec 26");
    expect(houseStyleName("Annual Financial Statements – 2026", { start: "2026-03-05", yearEndMonth: 2 })).toBe("Annual Financial Statements Feb 26");
    expect(houseStyleName("Annual Financial Statements", { start: "2026-11-01", due: "2027-06-30", yearEndMonth: 12 })).toBe("Annual Financial Statements Dec 26");
    expect(houseStyleName("Annual Financial Statements Dec 26", { start: "2027-05-01", yearEndMonth: 12 })).toBe("Annual Financial Statements Dec 26");
    expect(houseStyleName("Annual Financial Statement", { start: "2027-01-10", yearEndMonth: null })).toBe("Annual Financial Statement Dec 26");
  });
  it("CIPC annual return uses the month it's due", () => {
    expect(houseStyleName("CIPC Annual Return", { start: "2026-03-01", due: "2026-03-20" })).toBe("CIPC Annual Return Mar 26");
    expect(houseStyleName("CIPC Annual Return – 2026", { start: "2026-03-01" })).toBe("CIPC Annual Return Mar 26");
    expect(houseStyleName("CIPC Annual Returns", { start: "2026-07-01" })).toBe("CIPC Annual Returns Jul 26");
    expect(houseStyleName("CIPC Annual Return Mar 26", { start: "2027-03-01" })).toBe("CIPC Annual Return Mar 26");
  });
  it("new AFS projects from a {{fy}} pattern", () => {
    expect(finalName("Annual Financial Statements {{fy}}", { date: "2027-01-05", covers: "PREV_YEAR", yearEndMonth: 12 }, null)).toBe("Annual Financial Statements Dec 26");
  });
  it("leaves other work alone", () => {
    expect(houseStyleName("Income Tax Return (ITR14)", { start: "2027-01-01" })).toBe("Income Tax Return (ITR14)");
    expect(houseStyleName("Beneficial Ownership", { start: "2027-01-01" })).toBe("Beneficial Ownership");
  });
});
