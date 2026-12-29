/**
 * The two on-panel colours a note can take beside the three of the kinds, --r0-on-panel and --r4-on-panel.
 * Both are built with legibleOnPanel as the three are, and read 4.5 to 1 on the panel and on its floor, bare
 * and with their own tint, in every cell.
 */
import { describe, it, expect } from "vitest";
import { PALETTES, type ThemePalette } from "./tokens";
import { THEMES, COLOR_MODES } from "./axes";
import { contrastRatio, compositeOver } from "./legibility";
import { hexToRgb01 } from "./to-rgb";
import { paletteToCssBlock } from "./css-gen";

const triplet01 = (t: string): [number, number, number] => {
  const [r, g, b] = t.split(/\s+/).map((n) => parseInt(n, 10) / 255);
  return [r, g, b];
};
const CELLS = THEMES.flatMap((t) => COLOR_MODES.map((c) => [t, c] as const));
const cssHex = (block: string, name: string): string | null => new RegExp(`${name}: (#[0-9a-fA-F]{6});`).exec(block)?.[1] ?? null;

describe("note colours: --r0-on-panel and --r4-on-panel", () => {
  it.each(CELLS)("%s %s: both are hex values in the palette", (theme, color) => {
    const op = PALETTES[theme][color].onPanel as unknown as Record<string, string>;
    expect(op.r0).toMatch(/^#[0-9a-f]{6}$/i);
    expect(op.r4).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each(CELLS)("%s %s: both clear 4.5 to 1 on the panel and its floor, bare and tinted", (theme, color) => {
    const p: ThemePalette = PALETTES[theme][color];
    const op = p.onPanel as unknown as Record<string, string>;
    const stops = [p.material.panelBase, p.material.panelFloor].map(triplet01);
    const failures: string[] = [];
    for (const slot of ["r0", "r4"] as const) {
      const fg = hexToRgb01(op[slot]);
      for (const stop of stops) {
        const c = Math.min(contrastRatio(fg, stop), contrastRatio(fg, compositeOver(hexToRgb01(p.ramp[slot]), 0.1, stop)));
        if (c < 4.5) failures.push(`${slot} ${c.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it.each(CELLS)("%s %s: the stylesheet block emits both, on a line of its own", (theme, color) => {
    const p = PALETTES[theme][color];
    const op = p.onPanel as unknown as Record<string, string>;
    const block = paletteToCssBlock(p);
    expect(cssHex(block, "--r0-on-panel")).toBe(op.r0);
    expect(cssHex(block, "--r4-on-panel")).toBe(op.r4);
    // The three existing on-panel variables keep their line, byte for byte.
    expect(block).toContain(`--r1-on-panel: ${p.onPanel.r1}; --r2-on-panel: ${p.onPanel.r2}; --r3-on-panel: ${p.onPanel.r3};`);
  });
});
