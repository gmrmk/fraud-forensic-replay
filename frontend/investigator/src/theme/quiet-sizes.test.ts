/**
 * Nothing on screen is under 12 px. The sheets do that by name, one rule in quiet.css for each size the code
 * writes, so a size added later stays small until it gets a rule. This walks the source for the sizes and the
 * sheets for the rules.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(here, "..");
const UNDER = 12;
const ROOT = ':root[data-color] ';

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
  .map((f) => readFileSync(resolve(SRC, f), "utf8"))
  .join("\n");

const sheets = readdirSync(here).filter((f) => /^quiet.*\.css$/.test(f)).map((f) => readFileSync(resolve(here, f), "utf8")).join("\n");

/** What the sheets give a size of 12 px or more, as each selector reads after the root. */
const enlarged = [...sheets.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, , body]) => Number(/font-size:\s*([\d.]+)px/.exec(body)?.[1] ?? 0) >= UNDER)
  .flatMap(([, selectors]) => {
    const list = selectors.trim();
    const is = /^:root\[data-color\] :is\(([^()]*)\)$/.exec(list);
    return is ? is[1].split(", ") : list.split(", ").map((s) => s.replace(ROOT, ""));
  });

const small = (re: RegExp) => [...new Set([...sources.matchAll(re)].map((m) => m[1]).filter((n) => Number(n.replace(/^.*-\[|px\]$/g, "")) < UNDER))];

describe("the sizes", () => {
  it("has a rule for every size class under 12 px, a prefixed one included", () => {
    const classes = small(/(?<![\w-])((?:[\w-]+:)*text-\[\d+(?:\.\d+)?px\])/g);
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.filter((c) => !enlarged.includes(`.${c.replace(/[:[\].]/g, "\\$&")}`))).toEqual([]);
  });

  it("has a rule for every inline fontSize under 12 px", () => {
    const sizes = small(/fontSize:\s*["']?(\d+(?:\.\d+)?)/g);
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((n) => !enlarged.includes(`[style*="font-size: ${n}px"]`))).toEqual([]);
  });
  // The rule for 10 px gives 13.5, so the count has its own.
  it("holds the count after a value at 12.5 px", () => {
    const rule = `${ROOT}[data-badge] { font-size: 12.5px; }`;
    expect(sheets.indexOf(rule)).toBeGreaterThan(sheets.indexOf(".text-\\[10px\\]"));
  });
});

const rules = [...sheets.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, s, body]) => ({ selector: s.trim(), body }));
const bodyOf = (part: string) => rules.filter((r) => r.selector.includes(part)).map((r) => r.body).join(" ");

describe("the bar and the list", () => {
  it("reserves the longest text of the time left, so the figures beside it stand still", () => {
    expect(sheets).toContain(`${ROOT}[data-time-left]::after { content: "00 h 00 min left"; display: block; height: 0; visibility: hidden; }`);
  });
  it("draws play at the size of the buttons beside it", () => {
    expect(bodyOf('[aria-label="Play"]')).not.toMatch(/width:|height:/);
  });
  it("leaves the name in a switch its own tone", () => {
    const painted = rules.find((r) => r.selector.includes(".uppercase.text-\\[10px\\].tracking-widest") && r.body.includes("color:"));
    expect(painted?.selector).toContain("button[aria-pressed] *");
  });
  it("fades no foot of the list", () => {
    expect(sheets).not.toContain("mask-image");
  });
  it("sets the state of a line without an amount on its first line in a narrow window", () => {
    expect(sheets).toContain(`${ROOT}[data-line]:has(> [data-amount]:empty) > [data-state] { grid-row: 1; }`);
  });
});
