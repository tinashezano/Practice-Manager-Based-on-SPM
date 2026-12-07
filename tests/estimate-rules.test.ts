import { describe, expect, it } from "vitest";
import { suggestEstimate } from "@/lib/estimate-rules";

describe("suggested estimates", () => {
  it("matches on project and task wording", () => {
    expect(suggestEstimate(["Monthly Bookkeeping Nov 2026"], "Capture transactions")).toBe(180);
    expect(suggestEstimate(["Monthly Bookkeeping Nov 2026"], "Bank reconciliation")).toBe(60);
    expect(suggestEstimate(["VAT201 Return Jan–Feb 2027"], "Submit on eFiling and send payment details to client")).toBe(20);
    expect(suggestEstimate(["Annual Financial Statements 2026"], "Prepare and submit ITR14")).toBe(120);
    expect(suggestEstimate(["AFS 2026"], "Draft financial statements")).toBe(240);
    expect(suggestEstimate(["IRP6 1st Payment 30 Jun 2027"], "Calculate estimated taxable income")).toBe(60);
    expect(suggestEstimate(["CIPC Annual Return Jun 2027"], "Pay CIPC fee")).toBe(10);
    expect(suggestEstimate(["Anything"], "Update Share register")).toBe(20);
  });

  it("leaves unknown work blank", () => {
    expect(suggestEstimate(["Monthly Bookkeeping"], "Call the client about something")).toBeNull();
    expect(suggestEstimate([null], "Capture transactions")).toBeNull();
    expect(suggestEstimate(["Payroll"], "Draft financial statements")).toBeNull();
  });
});
