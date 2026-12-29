/**
 * The count beside a value on a row of the left list, under the pointer, lies on its own tint over the list's
 * panel. The raw palette colour read about 1.1 there in three colour modes. Each tone's ink is read from the
 * component and measured on that tint in every cell.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COLOR_MODES, THEMES } from "./axes";
import { compositeOver, contrastRatio, type Rgb01 } from "./legibility";
import { hexToRgb01 } from "./to-rgb";
import { PALETTES, type ThemePalette } from "./tokens";

const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../components/pivot/PivotBadge.tsx"), "utf8");
const triplet = (s: string): Rgb01 => s.split(/\s+/).map((n) => parseInt(n, 10) / 255) as unknown as Rgb01;

/** One tone as the component writes it: the tint behind the count, and the ink as a share of a slot over the text colour. */
function toneOf(tone: "cyan" | "red") {
  const style = source.match(new RegExp(`${tone}: \\{ backgroundColor: "rgba\\((\\d+), (\\d+), (\\d+), ([\\d.]+)\\)", color: "color-mix\\(in srgb, var\\(--(r1|alarm)-on-panel\\) (\\d+)%, var\\(--text\\)\\)" \\}`));
  if (!style) throw new Error(`no inline ink for ${tone}`);
  const [, r, g, b, alpha, slot, share] = style;
  return { tint: [Number(r) / 255, Number(g) / 255, Number(b) / 255] as Rgb01, alpha: Number(alpha), slot: slot as "r1" | "alarm", share: Number(share) / 100 };
}

/** The list's surface: the panel, bare and under the wash of a row under the pointer. */
function grounds(p: ThemePalette): Rgb01[] {
  const text = hexToRgb01(p.neutral.text);
  const panel = triplet(p.material.panelBase);
  return [panel, compositeOver([1, 1, 1], 0.05, panel), compositeOver(text, 0.05, panel)];
}

describe("the count beside a row's value, in every theme and colour mode", () => {
  it.each(["cyan", "red"] as const)("%s reads 4.5 or more on its own tint", (tone) => {
    const { tint, alpha, slot, share } = toneOf(tone);
    for (const theme of THEMES) {
      for (const color of COLOR_MODES) {
        const p = PALETTES[theme][color];
        const ink = compositeOver(hexToRgb01(p.onPanel[slot]), share, hexToRgb01(p.neutral.text));
        const low = Math.min(...grounds(p).map((g) => contrastRatio(ink, compositeOver(tint, alpha, g))));
        expect(low, `${theme} ${color} reads ${low.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
