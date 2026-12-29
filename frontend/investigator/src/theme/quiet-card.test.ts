/**
 * The record's card is one sheet: each selector starts at the root and stays inside a window. The held mark is filled in its tone with its word in the
 * panel's colour, which each tone is set to be read against.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COLOR_MODES, THEMES } from "./axes";
import { contrastRatio } from "./legibility";
import { hexToRgb01 } from "./to-rgb";
import { PALETTES } from "./tokens";

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "quiet-card.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
const INSIDE = ':root[data-color] [data-window-frame]';

describe("the record's card", () => {
  it("has rules, and each stands inside a window", () => {
    expect(rules.length).toBeGreaterThan(5);
    expect(rules.map((r) => r.selector).filter((s) => !s.startsWith(INSIDE) || /,\s*(?!\[data)[^)]*$/.test(s))).toEqual([]);
  });

  it.each([
    ["pass", "var(--verdict-pass-on-panel)", "rgb(var(--panel-base))"],
    ["fail", "var(--alarm-on-panel)", "rgb(var(--panel-base))"],
    ["wait", "rgb(var(--verdict-wait-rgb))", "#17191b"],
  ])("fills the held %s in its tone, with a word that reads on it", (mark, tone, word) => {
    const held = rules.find((r) => r.selector.endsWith(`button[data-disposition="${mark}"][aria-pressed="true"]`));
    expect(held?.body).toContain(`background: ${tone} !important`);
    expect(held?.body).toContain(` color: ${word} !important`);
  });

  it("the dark word on the yellow reads at 4.5 to 1 in every scheme", () => {
    for (const theme of THEMES) for (const color of COLOR_MODES) expect(contrastRatio(hexToRgb01("#17191b"), hexToRgb01(PALETTES[theme][color].verdict.wait)), `${theme} ${color}`).toBeGreaterThan(4.5);
  });

  it("draws no ring around the field: its shade and its cursor show where the words go", () => {
    const ring = rules.filter((r) => r.selector.includes("[data-note-editor]") && /(outline|box-shadow): none/.test(r.body));
    expect(ring.map((r) => r.selector.replace(INSIDE, "").trim())).toEqual(["[data-card] [data-note-editor]:focus-within", "[data-card] [data-note-editor] .ProseMirror:focus-visible"]);
  });

  it("sets nothing under 12 px", () => {
    const sizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(sizes.filter((n) => n < 12)).toEqual([]);
  });
});
