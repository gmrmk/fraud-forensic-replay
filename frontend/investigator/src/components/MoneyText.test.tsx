import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MoneyText } from "./MoneyText";

afterEach(cleanup);

const draw = (text: string, row: object) => render(<MoneyText text={text} row={row} />).container;
const struck = (c: HTMLElement) => [...c.querySelectorAll("s")].map((e) => e.textContent);
const dim = (c: HTMLElement) => [...c.querySelectorAll("span.text-muted")].map((e) => e.textContent);

describe("MoneyText", () => {
  it.each([{ auth_response_code: "00" }, { auth_response_code: "" }, { status: "sent" }])("prints the text as it is for %o", (row) => {
    expect(draw("$580.40 · Heskford Lekki", row).innerHTML).toBe("$580.40 · Heskford Lekki");
  });

  it("strikes and dims a declined amount and says declined after it", () => {
    const c = draw("$580.40 · Heskford Lekki", { auth_response_code: "05" });
    expect(c.textContent).toBe("$580.40 declined · Heskford Lekki");
    expect(struck(c)).toEqual(["$580.40"]);
    expect(c.querySelector("s")!.className).toContain("text-muted");
    expect(dim(c)).toEqual([" declined"]);
  });

  it("strikes a blocked amount and adds no word", () => {
    const c = draw("$3,800.00 · wire", { status: "blocked" });
    expect(c.textContent).toBe("$3,800.00 · wire");
    expect(struck(c)).toEqual(["$3,800.00"]);
    expect(dim(c)).toEqual([]);
  });

  it.each([
    ["declined", { auth_response_code: "05" }],
    ["blocked", { status: "blocked" }],
  ])("shows a %s that the text holds already once, dimmed", (word, row) => {
    const c = draw(`$580.40 ${word} · X`, row);
    expect(c.textContent).toBe(`$580.40 ${word} · X`);
    expect(struck(c)).toEqual(["$580.40"]);
    expect(dim(c)).toEqual([` ${word}`]);
  });
});
