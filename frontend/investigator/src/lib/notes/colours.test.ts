import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { COLOUR_CSS, colourCss, colourSlot } from "./colours";
import { COLOUR_SLOTS } from "./types";

describe("colours: a slot name becomes CSS only through one fixed table", () => {
  it("the table names the six slots and nothing else", () => {
    expect(Object.keys(COLOUR_CSS).sort()).toEqual([...COLOUR_SLOTS].sort());
  });
  it("maps each ramp slot to its note variable, and muted to the faint grey", () => {
    expect(COLOUR_CSS).toEqual({
      r0: "var(--note-r0)",
      r1: "var(--note-r1)",
      r2: "var(--note-r2)",
      r3: "var(--note-r3)",
      r4: "var(--note-r4)",
      muted: "var(--text-faint-on-panel)",
    });
  });
  it("every value is a bare var() reference: no url, no hex, no free text", () => {
    for (const v of Object.values(COLOUR_CSS)) expect(v).toMatch(/^var\(--[a-z0-9-]+\)$/);
  });
  it("index.css gives each note variable the on-panel variable of the palette on the root", () => {
    const css = readFileSync(resolve(__dirname, "../../index.css"), "utf8");
    for (const i of [0, 1, 2, 3, 4]) expect(css).toContain(`--note-r${i}: var(--r${i}-on-panel);`);
  });
  it("returns the table value for a slot", () => {
    for (const s of COLOUR_SLOTS) expect(colourCss(s)).toBe(COLOUR_CSS[s]);
    expect(colourSlot("r2")).toBe("r2");
  });
  it("returns null for anything else, including names an object inherits", () => {
    for (const v of ["url(https://x.test/a.png)", "#fff", "red", "R1", "", "constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", 5, null, undefined, {}, ["r1"]]) {
      expect(colourSlot(v)).toBeNull();
      expect(colourCss(v)).toBeNull();
    }
  });
});
