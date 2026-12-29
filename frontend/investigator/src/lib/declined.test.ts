import { describe, expect, it } from "vitest";
import { isDeclined, isRefused, refusedText } from "./declined";

const TEXT = "$580.40 · Heskford Lekki";

describe("a swipe's response code", () => {
  it.each([
    ["a missing code", {}],
    ["a null code", { auth_response_code: null }],
    ["an empty code", { auth_response_code: "" }],
    ["code 00", { auth_response_code: "00" }],
  ])("%s is neither declined nor refused, and its text stays", (_name, row) => {
    expect(isDeclined(row)).toBe(false);
    expect(isRefused(row)).toBe(false);
    expect(refusedText(TEXT, row)).toBe(TEXT);
  });

  it("code 05 is declined and refused, and the word goes straight after the amount", () => {
    const row = { auth_response_code: "05" };
    expect(isDeclined(row)).toBe(true);
    expect(isRefused(row)).toBe(true);
    expect(refusedText(TEXT, row)).toBe("$580.40 declined · Heskford Lekki");
  });
});

describe("a transfer's status", () => {
  it("a sent transfer is not refused", () => {
    expect(isRefused({ status: "sent" })).toBe(false);
    expect(refusedText("$3,800.00 · wire", { status: "sent" })).toBe("$3,800.00 · wire");
  });

  it("a blocked transfer is refused, not declined, and reads blocked", () => {
    const row: { status: string; auth_response_code?: string } = { status: "blocked" };
    expect(isDeclined(row)).toBe(false);
    expect(isRefused(row)).toBe(true);
    expect(refusedText("wire $3,800.00", row)).toBe("wire $3,800.00 blocked");
    expect(refusedText("$3,800.00 · wire", row)).toBe("$3,800.00 blocked · wire");
  });
});

describe("refusedText", () => {
  it("does not say the word twice", () => {
    expect(refusedText("$580.40 declined · X", { auth_response_code: "05" })).toBe("$580.40 declined · X");
    expect(refusedText("$3,800.00 blocked", { status: "blocked" })).toBe("$3,800.00 blocked");
  });

  it("marks the first amount only, and leaves a text with no amount alone", () => {
    expect(refusedText("$1.00 of $2.00", { status: "blocked" })).toBe("$1.00 blocked of $2.00");
    expect(refusedText("wire to payee", { status: "blocked" })).toBe("wire to payee");
  });
});
