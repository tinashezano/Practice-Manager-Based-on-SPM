import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resendProblem, sendViaResend } from "@/lib/resend";

const env = { ...process.env };
beforeEach(() => {
  process.env.RESEND_API_KEY = "re_test_123";
  process.env.EMAIL_FROM = "Outset Practice Manager <noreply@outsetadvisory.com>";
  delete process.env.EMAIL_REPLY_TO;
  delete process.env.RESEND_API_URL;
});
afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals(); });

describe("Resend", () => {
  it("checks the settings", () => {
    expect(resendProblem()).toBeNull();
    process.env.RESEND_API_KEY = "abc";
    expect(resendProblem()).toMatch(/start with re_/);
    process.env.RESEND_API_KEY = "re_x";
    process.env.EMAIL_FROM = "Outset <not-an-email>";
    expect(resendProblem()).toMatch(/isn't a valid address/);
    delete process.env.EMAIL_FROM;
    expect(resendProblem()).toMatch(/EMAIL_FROM is not set/);
  });

  it("sends from the firm address, under a person's name with replies to them", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const id = await sendViaResend({ to: "jonathan@x.co.za", subject: "Hi", html: "<p>Hi</p>", text: "Hi", fromName: "Natasja Gorases (via Outset)", replyTo: "natasja@outsetadvisory.com" });
    expect(id).toBe("em_1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_123");
    expect(JSON.parse(init.body as string)).toEqual({
      from: "Natasja Gorases (via Outset) <noreply@outsetadvisory.com>",
      to: ["jonathan@x.co.za"], subject: "Hi", html: "<p>Hi</p>", text: "Hi",
      reply_to: "natasja@outsetadvisory.com",
    });
  });

  it("uses the firm name and EMAIL_REPLY_TO for system emails, and reports errors", async () => {
    process.env.EMAIL_REPLY_TO = "admin@outsetadvisory.com";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "em_2" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendViaResend({ to: "a@b.co", subject: "S", html: "h", text: "t" });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.from).toBe("Outset Practice Manager <noreply@outsetadvisory.com>");
    expect(body.reply_to).toBe("admin@outsetadvisory.com");

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "validation_error", message: "The outsetadvisory.com domain is not verified." }), { status: 403 })));
    await expect(sendViaResend({ to: "a@b.co", subject: "S", html: "h", text: "t" })).rejects.toThrow("Resend 403: The outsetadvisory.com domain is not verified.");
  });
});
