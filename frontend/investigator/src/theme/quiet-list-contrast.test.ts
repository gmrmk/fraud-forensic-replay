/**
 * The open row of the left list lies on a wash of the text colour, a lighter ground than the panel in the dark
 * theme. A red state word on it is read against that wash, so its ink is measured there, from the two rules the
 * sheet really carries.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COLOR_MODES, THEMES } from "./axes";
import { compositeOver, contrastRatio } from "./legibility";
import { hexToRgb01 } from "./to-rgb";
import { PALETTES, inspectorSurfaceOf } from "./tokens";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, "quiet.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const list = readFileSync(resolve(here, "../components/NarrativeColumns.tsx"), "utf8");

const wash = Number(css.match(/\[data-line\]\[aria-current\] \{ background: rgb\(var\(--text-rgb\) \/ ([\d.]+)\)/)?.[1]);
const mix = css.match(/\[data-line\]\[aria-current\] \[data-state\]\[class\*="alarm"\] \{ color: color-mix\(in srgb, var\(--alarm-on-panel\) (\d+)%, var\(--text\)\)/);
/** The share of the alarm colour in the word's ink: all of it where no rule of the open row says otherwise. */
const share = mix ? Number(mix[1]) / 100 : 1;

describe("Waiting in the light theme", () => {
  it("stands on its yellow: the word, the hourglass and the circle, in an ink that reads on it", () => {
    const yellow = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s, body]) => s.includes('[data-theme="light"]') && body.includes("background: rgb(var(--verdict-wait-rgb))"));
    const where = yellow.map(([, s]) => s).join();
    for (const part of ['[data-tone="wait"]', '[data-word="wait"]', '[data-glyph="hourglass"]', "[data-stop-disc][data-waits]"]) expect(where).toContain(part);
  });
});

describe("the counts of a row of the list", () => {
  it("are written in the greys and the reds of the row's other words, with no plate", () => {
    expect(list).toContain('<span data-counts className="text-muted">');
    const inks = [...css.matchAll(/\[data-counts\] > \[data-tone="(\w+)"\] \{ color: (.+?) !important; \}/g)].map(([, tone, ink]) => [tone, ink]);
    expect(inks).toEqual([["cyan", "inherit"], ["red", "var(--alarm-on-panel)"], ["red", `color-mix(in srgb, var(--alarm-on-panel) ${mix?.[1]}%, var(--text))`]]);
    // The plate is written on the button itself, so each part of it has to be taken off by force.
    for (const part of ["border: 0", "padding: 0", "font-weight: inherit", "line-height: 19px", "background: none"])
      expect(css).toMatch(new RegExp(`\\[data-counts\\] > button \\{[^}]*${part} !important;`));
  });
});

describe("the red state word on the open row of the list", () => {
  it("is still told from the other state words by the class the sheet looks for", () => {
    expect(list).toContain('data-state className={`${alarm ? "text-[color:var(--alarm-on-panel)]"');
  });

  it.each(THEMES.flatMap((t) => COLOR_MODES.map((c) => [t, c] as const)))("reads 4.5 to 1 or more on the row's ground, %s %s", (theme, color) => {
    const p = PALETTES[theme][color];
    const text = hexToRgb01(p.neutral.text);
    const ground = compositeOver(text, wash, inspectorSurfaceOf(p));
    // Two opaque colours mixed in srgb are the one laid over the other at the first one's share.
    const ink = compositeOver(hexToRgb01(p.onPanel.alarm), share, text);
    const reads = contrastRatio(ink, ground);
    expect(reads, `reads ${reads.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
  });
});
