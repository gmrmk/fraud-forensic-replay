/**
 * The right-click menu is one sheet: each selector starts at the root and stays inside the menu. The box keeps one width but for a list of records, whose rows may
 * grow with a long name, and a pointed decision looks unlike a chosen one.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "quiet-menu.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
const INSIDE = ':root[data-color] [data-tag-menu]';
const ruleFor = (rest: string) => rules.find((r) => r.selector === `${INSIDE} ${rest}`)?.body;

describe("the right-click menu's sheet", () => {
  it("has rules, and each stands inside the menu", () => {
    expect(rules.length).toBeGreaterThan(5);
    expect(rules.flatMap((r) => r.selector.split(/,\s*/)).filter((s) => !s.startsWith(INSIDE))).toEqual([]);
  });

  it("sets no font size under 12 px", () => {
    const sizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((n) => n < 12)).toEqual([]);
  });

  it("holds one width for the box, but lets a list of records take the width its names need", () => {
    expect(ruleFor("> .chrome-zoom:not(:has([data-record-list]))")).toContain("width: 272px !important");
    expect(rules.filter((r) => /\.chrome-zoom/.test(r.selector))).toHaveLength(1);
  });

  it("gives a row of a list a least height and no fixed one, so a long name is not cut", () => {
    const body = ruleFor("[data-record-list] > button");
    expect(body).toContain("min-height: 44px");
    expect(body).not.toMatch(/(?<![\w-])height:/);
  });

  it("pulls Back's arrow to the edge the other rows begin on, for its ink starts inside its own box", () => {
    expect(ruleFor("[data-menu-back] > svg")).toContain("margin-left: -3px");
  });

  it("fills the chosen decision in its own colour", () => {
    for (const [d, ink] of [["pass", "var(--verdict-pass-on-panel)"], ["fail", "var(--alarm-on-panel)"], ["wait", "rgb(var(--verdict-wait-rgb))"]])
      expect(ruleFor(`button[data-disposition="${d}"][aria-checked="true"]`)).toContain(`background: ${ink}`);
  });

  it("fills a pointed decision that is not chosen far lighter than the chosen one", () => {
    expect(ruleFor('button[data-disposition]:not([aria-checked="true"]):hover')).toContain("background: rgb(var(--text-rgb) / 0.05)");
    expect(ruleFor('button[data-disposition][aria-checked="true"]')).toContain("background: rgb(var(--text-rgb) / 0.18)");
  });
});
