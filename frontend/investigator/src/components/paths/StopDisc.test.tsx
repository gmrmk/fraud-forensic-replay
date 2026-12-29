/** The circle of a stop: its number, how its decision and the playhead change its form, and the sign beside it. */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeNote } from "../../lib/notes/test-fixtures";
import type { StopFacts } from "../../lib/trail";
import { StopDisc } from "./StopDisc";

const facts = (over: Partial<StopFacts> = {}): StopFacts => ({ disposition: "none", category: null, pinned: false, notes: [], ...over });
const draw = (props: Partial<Parameters<typeof StopDisc>[0]>) => {
  const { container } = render(<StopDisc n={1} facts={facts()} size="map" {...props} />);
  const el = container.firstElementChild as HTMLElement;
  return { el, sign: el.querySelector("[data-disc-sign] [data-glyph]")?.getAttribute("data-glyph") ?? null };
};
const noted = makeNote({ colour: "r1" });

describe("StopDisc", () => {
  it("holds the stop's number, and a mark outside the path is small and holds none", () => {
    expect(draw({ n: 12 }).el.textContent).toBe("12");
    const { el } = draw({ n: null });
    expect([el.textContent, el.dataset.stopDisc]).toEqual(["", "small"]);
  });

  it("is filled in its decision's colour, else its note's, else the text's", () => {
    expect(draw({}).el.style.background).toBe("var(--text)");
    expect(draw({ facts: facts({ notes: [noted] }) }).el.style.background).toBe("var(--note-r1)");
    expect(draw({ facts: facts({ disposition: "fail", notes: [noted] }) }).el.style.background).toBe("var(--alarm-on-panel)");
    expect(draw({ facts: facts({ disposition: "pass", notes: [noted] }) }).el.style.background).toBe("var(--verdict-pass-on-panel)");
  });

  it("is hollow with a whole ring while it waits, the number in the ring's colour", () => {
    const { el } = draw({ facts: facts({ disposition: "wait", notes: [noted] }) });
    expect(el.style.background).not.toContain("--verdict-wait");
    expect([el.style.borderStyle, el.style.borderColor, el.style.color]).toEqual(["solid", "var(--verdict-wait-on-panel)", "var(--verdict-wait-on-panel)"]);
    // The sheet fills it in yellow in light, by this mark.
    expect([el.dataset.waits, draw({}).el.dataset.waits]).toEqual(["true", undefined]);
  });

  it("is hollow with a dashed ring in its own colour before the playhead has reached it, whatever its decision", () => {
    for (const [disposition, colour] of [["none", "var(--text)"], ["fail", "var(--alarm-on-panel)"], ["wait", "var(--verdict-wait-on-panel)"]] as const) {
      const { el } = draw({ later: true, facts: facts({ disposition }) });
      expect([el.style.borderStyle, el.style.borderColor, el.style.color], disposition).toEqual(["dashed", colour, colour]);
      expect(el.style.background, disposition).not.toBe(colour);
    }
  });

  it("carries the decision's sign on the globe and over the chart, before its time too, and none without a decision", () => {
    expect(draw({ facts: facts({ disposition: "pass" }) }).sign).toBe("check");
    expect(draw({ facts: facts({ disposition: "fail" }), later: true }).sign).toBe("cross");
    expect(draw({ facts: facts({ disposition: "wait" }), size: "day" }).sign).toBe("hourglass");
    expect(draw({}).sign).toBeNull();
  });

  it("shows the sign in every scheme: no sheet of the theme has a rule for it", () => {
    const theme = resolve(dirname(fileURLToPath(import.meta.url)), "../../theme");
    const sheets = readdirSync(theme).filter((f) => f.endsWith(".css")).map((f) => readFileSync(resolve(theme, f), "utf8"));
    expect(sheets.some((s) => s.includes("[data-stop-disc]"))).toBe(true);
    for (const sheet of sheets) expect(sheet).not.toContain("data-disc-sign");
  });

  it("carries no sign where the word or the stop's own plate says the decision: in the list and on the track", () => {
    for (const props of [{ size: "list" }, { size: "list", n: null }, { size: "track" }] as const)
      expect(draw({ facts: facts({ disposition: "fail" }), ...props }).sign, JSON.stringify(props)).toBeNull();
  });

  it("has a second ring while it is pointed at or selected, and takes a dimmed path's strength", () => {
    expect(draw({ on: true }).el.dataset.on).toBe("true");
    expect(draw({}).el.dataset.on).toBeUndefined();
    expect(draw({ opacity: 0.35 }).el.style.opacity).toBe("0.35");
    expect(draw({}).el.style.opacity).toBe("");
  });
});
