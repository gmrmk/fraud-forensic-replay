/**
 * The plate's fitted inks (mark-ink.ts): the dim opacity is the least that still reads the target, a
 * part that cannot reach the target keeps full opacity, and the plate's inks are none at rest for a
 * plate with no decision. The ratios of the drawn plate are in MarkPlate.contrast.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { DIM_TARGET, OPEN_GLYPH_TARGET, dimOpacity, plateInk } from "./mark-ink";
import { PALETTES } from "../../theme/tokens";
import { COLOR_MODES, THEMES } from "../../theme/axes";
import type { Disposition } from "../../lib/marks/types";

type Rgb01 = [number, number, number];

const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: Rgb01) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: Rgb01, b: Rgb01) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const over = (ink: Rgb01, alpha: number, under: Rgb01) =>
  ink.map((c, i) => Math.round((c * alpha + under[i] * (1 - alpha)) * 255) / 255) as Rgb01;

const DARK_FILL: Rgb01 = [19 / 255, 20 / 255, 22 / 255];
const LIGHT_INK: Rgb01 = [244 / 255, 244 / 255, 244 / 255];

describe("dimOpacity", () => {
  it("is the least opacity at which the part still reads the target", () => {
    const a = dimOpacity(LIGHT_INK, DARK_FILL);
    expect(a).toBeLessThan(1);
    expect(ratio(over(LIGHT_INK, a, DARK_FILL), DARK_FILL)).toBeGreaterThanOrEqual(DIM_TARGET);
    expect(ratio(over(LIGHT_INK, a - 0.01, DARK_FILL), DARK_FILL)).toBeLessThan(DIM_TARGET);
  });

  it("keeps full opacity for a part that does not read the target at full opacity", () => {
    expect(dimOpacity([0.2, 0.2, 0.2], DARK_FILL, 4)).toBe(1);
  });

  it("a harder target needs a higher opacity", () => {
    expect(dimOpacity(LIGHT_INK, DARK_FILL, 6)).toBeGreaterThan(dimOpacity(LIGHT_INK, DARK_FILL, 3));
  });
});

describe("plateInk", () => {
  it("fits no glyph colour at rest and a hex on the inverted plate", () => {
    expect(plateInk("dark", "neon", "pass", false).glyph).toBeNull();
    expect(plateInk("dark", "neon", "pass", true).glyph).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("a plate with no decision has no glyph colour and a decision opacity of 1", () => {
    expect(plateInk("light", "neon", "none", true)).toMatchObject({ glyph: null, decision: 1 });
  });

  it("the inverted glyph reads its target over the text colour", () => {
    const text: Rgb01 = LIGHT_INK; // the dark theme's text colour: the ground of the inverted plate
    const hex = plateInk("dark", "neon", "pass", true).glyph as string;
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb01;
    expect(ratio(rgb, text)).toBeGreaterThanOrEqual(OPEN_GLYPH_TARGET);
  });

  it("the targets sit between the 3 to 1 floor and the 4.5 a part clears at rest", () => {
    expect(DIM_TARGET).toBeGreaterThan(3);
    expect(DIM_TARGET).toBeLessThan(4.5);
    expect(OPEN_GLYPH_TARGET).toBeGreaterThanOrEqual(4.5);
  });
});

const CELLS = THEMES.flatMap((theme) => COLOR_MODES.map((color) => [theme, color] as const));
const DISPOSITIONS: Disposition[] = ["none", "pass", "fail", "wait"];
const rgb01 = (hex: string): Rgb01 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb01;

describe("pileCount", () => {
  it.each(CELLS)("at rest in %s %s: the least opacity at which --text-muted still reads 4.0 over the rest ground", (theme, color) => {
    const { neutral } = PALETTES[theme][color];
    const bg = rgb01(neutral.bg);
    const muted = rgb01(neutral.textMuted);
    const a = plateInk(theme, color, "none", false).pileCount;
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThanOrEqual(1);
    if (a < 1) {
      expect(ratio(over(muted, a, bg), bg)).toBeGreaterThanOrEqual(DIM_TARGET);
      expect(ratio(over(muted, a - 0.01, bg), bg)).toBeLessThan(DIM_TARGET);
    } else {
      // Full opacity only where the muted ink does not read above the target at all.
      expect(ratio(muted, bg)).toBeLessThanOrEqual(DIM_TARGET);
    }
  });

  it.each(CELLS)("on the open plate in %s %s it equals plain, whatever the decision", (theme, color) => {
    for (const d of DISPOSITIONS) {
      const k = plateInk(theme, color, d, true);
      expect(k.pileCount, d).toBe(k.plain);
    }
  });

  it("does not depend on the disposition at rest", () => {
    for (const [theme, color] of CELLS) {
      const base = plateInk(theme, color, "none", false).pileCount;
      for (const d of DISPOSITIONS) expect(plateInk(theme, color, d, false).pileCount, `${theme}/${color}/${d}`).toBe(base);
    }
  });
});
