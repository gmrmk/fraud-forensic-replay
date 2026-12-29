// frontend/investigator/src/theme/panel-colour.test.ts
//
// What a scheme's colours read on the surfaces they stand on, in all fourteen cells. The surfaces are
// literals, not imports from tokens.ts, so a wrong reference in the build shows as a failed ratio.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PLATE_ALPHA } from "../components/verdict/tone-style";
import { COLOR_MODES, THEMES, type ColorMode, type Theme } from "./axes";
import { inkDistance } from "./kind-ink";
import { compositeOver, contrastRatio } from "./legibility";
import { hexToRgb01 } from "./to-rgb";
import { GREY_PLATE_ALPHA, PALETTES } from "./tokens";

const PANEL: Record<Theme, string> = { dark: "#26272a", light: "#ffffff" };
/** The plate of a globe mark's words in light: the page's ground at 0.9 over black, its darkest. */
const LIGHT_PLATE = "#d2d4d6";
const CELLS = THEMES.flatMap((t) => COLOR_MODES.map((c) => [t, c] as [Theme, ColorMode]));
const ratio = (hex: string, on: string | [number, number, number]) =>
  contrastRatio(hexToRgb01(hex), typeof on === "string" ? hexToRgb01(on) : on);
/** The strip's row of a kind: the kind's colour at a tenth over the panel. */
const row = (theme: Theme, slot: string) => compositeOver(hexToRgb01(slot), 0.1, hexToRgb01(PANEL[theme]));

describe.each(CELLS)("%s %s", (theme, color) => {
  const p = PALETTES[theme][color];
  const o = p.onPanel;

  it("the greys read 6 to 1 on the panel, faint below muted below text", () => {
    expect(ratio(o.textFaint, PANEL[theme])).toBeGreaterThanOrEqual(6);
    expect(ratio(p.neutral.textMuted, PANEL[theme])).toBeGreaterThan(ratio(o.textFaint, PANEL[theme]));
    expect(ratio(p.neutral.text, PANEL[theme])).toBeGreaterThan(ratio(p.neutral.textMuted, PANEL[theme]));
  });

  it("the bar's second lines read 7 to 1, in light 8.6", () => {
    expect(ratio(o.caption, PANEL[theme])).toBeGreaterThanOrEqual(theme === "light" ? 8.6 : 7);
  });

  it("the strip's time and counts read 6 to 1 on every kind's row, each kind's word on its own", () => {
    const slots = { fraud: p.alarm, auth: p.ramp.r1, login: p.ramp.r2, account_event: p.ramp.r3 };
    for (const [kind, slot] of Object.entries(slots)) {
      expect(ratio(o.tickerStatus, row(theme, slot)), kind).toBeGreaterThanOrEqual(6);
      expect(ratio(o.tickerKind[kind as keyof typeof slots], row(theme, slot)), kind).toBeGreaterThanOrEqual(6);
    }
    expect(ratio(o.tickerStatus, row(theme, p.neutral.textFaint)), "place").toBeGreaterThanOrEqual(6);
  });

  it("the chart reads 3 to 1, its colour as a word 6, and a severe day's red stands apart from it", () => {
    expect(ratio(p.chart, PANEL[theme])).toBeGreaterThanOrEqual(3);
    expect(ratio(o.chart, PANEL[theme])).toBeGreaterThanOrEqual(6);
    expect(inkDistance(p.chart, p.alarm, color)).toBeGreaterThan(0.1);
  });

  it("Waiting's word reads 4.5 to 1 on the panel; in light also on its own tone, and 6 on the plate", () => {
    expect(ratio(o.wait, PANEL[theme])).toBeGreaterThanOrEqual(4.5);
    if (theme === "dark") return;
    expect(ratio(o.wait, p.verdict.wait)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(o.wait, LIGHT_PLATE)).toBeGreaterThanOrEqual(6);
  });
});

it("the plate the light words are measured on is the plate that is drawn", () => {
  expect(GREY_PLATE_ALPHA).toBe(PLATE_ALPHA);
});

// ---- who reads them

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

it("the bar's second lines take --caption-on-glass, the story button --text-faint-on-panel, the map's credit text-muted", () => {
  expect(read("../components/timeline/LaneLines.tsx")).toMatch(/data-lane-lines-second[\s\S]{0,200}text-\[color:var\(--caption-on-glass\)\]/);
  expect(read("../components/ScenarioSwitcher.tsx")).toContain("text-[color:var(--text-faint-on-panel)] hover:text-muted");
  expect(read("../components/MapCredit.tsx")).toMatch(/data-map-credit[\s\S]{0,300}text-muted/);
});

it("each kind's row of the strip gives its word that kind's own colour; a place has none", () => {
  const css = read("../index.css");
  const rule = (kind: string) => new RegExp(`\\.event\\.kind-${kind}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  for (const [kind, name] of [["fraud", "fraud"], ["auth", "auth"], ["login", "login"], ["account_event", "account-event"], ["transfer", "auth"]]) {
    expect(rule(kind), kind).toContain(`--kind-label: var(--ticker-kind-${name});`);
  }
  expect(rule("place")).toContain("--kind-token");
  expect(rule("place")).not.toContain("--kind-label");
  expect(css).toMatch(/\.ticker-kind-label\s*\{\s*color: var\(--kind-label, var\(--kind-token, var\(--kind-fallback\)\)\);\s*\}/);
});
