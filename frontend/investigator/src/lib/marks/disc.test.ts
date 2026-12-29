/**
 * The colours of a stop's circle, and that its number reads: on a fill the number is written in the panel's ground, in
 * a hollow circle in the ring's colour on that ground, so one ratio holds for both. Every colour a circle can take is
 * measured in every scheme and theme, by the variables the page's own sheets give it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TONE_STYLE } from "../../components/verdict/tone-style";
import { COLOR_MODES, THEMES, type ColorMode, type Theme } from "../../theme/axes";
import { paletteToCssBlock } from "../../theme/css-gen";
import { compositeOver, contrastRatio, type Rgb01 } from "../../theme/legibility";
import { hexToRgb01 } from "../../theme/to-rgb";
import { PALETTES, tagFillOf } from "../../theme/tokens";
import { makeNote } from "../notes/test-fixtures";
import { COLOUR_SLOTS } from "../notes/types";
import { DISC_GROUND, discColour, stopTint } from "./disc";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f: string) => readFileSync(resolve(SRC, f), "utf8");
const varsIn = (css: string) => [...css.matchAll(/(--[a-z0-9-]+):\s*([^;}]+)[;}]/g)].map((m) => [m[1], m[2].trim()] as const);

/** The variables of one cell: the palette's block, the note colours of index.css, then the default's own over them. */
function cell(theme: Theme, color: ColorMode): Map<string, string> {
  const out = new Map([...varsIn(paletteToCssBlock(PALETTES[theme][color])), ...varsIn(read("index.css")).filter(([k]) => k.startsWith("--note-"))]);
  if (color !== "quiet") return out;
  for (const [, scope, body] of read("theme/quiet.css").matchAll(/:root\[data-color="quiet"\](\[data-theme="light"\])? \{([^}]*)\}/g)) {
    if (scope === undefined || theme === "light") for (const [k, v] of varsIn(`${body}}`)) if (k.startsWith("--note-")) out.set(k, v);
  }
  return out;
}
const hexOf = (css: string, vars: Map<string, string>): string => {
  const name = /^var\((--[a-z0-9-]+)\)$/.exec(css)?.[1];
  return name === undefined ? css : hexOf(vars.get(name) ?? "", vars);
};

const of = (disposition: "none" | "pass" | "fail" | "wait", ...colours: (typeof COLOUR_SLOTS)[number][]) =>
  discColour({ disposition, notes: colours.map((colour) => makeNote({ colour })) });

describe("discColour", () => {
  it("is the decision's colour whatever its note's, else the first note's, else the text's", () => {
    for (const d of ["fail", "pass", "wait"] as const) expect(of(d, "r1")).toBe(TONE_STYLE[d].text);
    expect(of("none", "r1", "r3")).toBe("var(--note-r1)");
    expect(of("none", "muted")).toBe("var(--text-faint-on-panel)");
    expect(of("none")).toBe("var(--text)");
  });

  it.each(THEMES.flatMap((t) => COLOR_MODES.map((c) => [t, c] as const)))("%s %s: a number reads at 4.5 to 1 in every colour", (theme, color) => {
    const vars = cell(theme, color);
    expect(DISC_GROUND).toBe("rgb(var(--panel-base))");
    const [r, g, b] = (vars.get("--panel-base") as string).split(" ").map((n) => Number(n) / 255);
    const low = [of("fail"), of("pass"), of("wait"), of("none"), ...COLOUR_SLOTS.map((slot) => of("none", slot))]
      .map((css) => [css, contrastRatio(hexToRgb01(hexOf(css, vars)), [r, g, b])] as const)
      .filter(([, ratio]) => !(ratio >= 4.5))
      .map(([css, ratio]) => `${css} ${ratio.toFixed(2)}`);
    expect(low).toEqual([]);
  });
});

describe("a row under the pointer", () => {
  it("is tinted with the decision's colour, else the first note's, else not at all", () => {
    const tint = (disposition: "none" | "pass" | "fail" | "wait", ...notes: ReturnType<typeof makeNote>[]) => stopTint({ disposition, notes });
    for (const d of ["fail", "pass", "wait"] as const) expect(tint(d, makeNote({ colour: "r1" }))).toBe(`rgb(var(${TONE_STYLE[d].rgb}))`);
    expect(tint("none", makeNote({ colour: "r1" }))).toBe("var(--note-r1)");
    expect(tint("none")).toBeNull();
  });

  // The shares are read from the sheets and the list, so that a change there is measured here.
  const share = (text: string, form: RegExp) => Number(form.exec(text)?.[1]) / 100;
  const css = read("index.css");
  const list = read("components/yours/YoursList.tsx");
  const red = share(list, /--alarm-on-panel\)_(\d+)%,var\(--text\)/);
  const grey = share(css, /\{ color: color-mix\(in srgb, var\(--text-muted\) (\d+)%, var\(--text\)\); \}/);

  it.each(THEMES.flatMap((t) => COLOR_MODES.map((c) => [t, c] as const)))("%s %s: its coloured word and its greys read at 4.5 to 1 on the tint", (theme, color) => {
    const p = PALETTES[theme][color];
    const vars = cell(theme, color);
    const rgb = (v: string): Rgb01 => {
      const triplet = /^rgb\(var\((--[a-z0-9-]+)\)\)$/.exec(v)?.[1];
      return triplet === undefined ? hexToRgb01(hexOf(v, vars)) : ((vars.get(triplet) as string).split(" ").map((n) => Number(n) / 255) as Rgb01);
    };
    // Two opaque colours mixed in srgb are the one laid over the other at the first one's share.
    const mixed = (ink: string, part: number) => compositeOver(rgb(ink), part, rgb("var(--text)"));
    const ground = (vars.get("--panel-base") as string).split(" ").map((n) => Number(n) / 255) as Rgb01;
    const on = (tint: string) => compositeOver(rgb(tint), tagFillOf(p) / 100, ground);
    const words = (["pass", "fail", "wait"] as const).map((d) => {
      return [`the word ${d}`, contrastRatio(mixed(TONE_STYLE[d].text, d === "fail" ? red : 1), on(stopTint({ disposition: d, notes: [] }) as string))] as const;
    });
    const fraud = contrastRatio(rgb("var(--alarm-on-panel)"), on("rgb(var(--alarm-rgb))"));
    const tints = [...(["pass", "fail", "wait"] as const).map((d) => stopTint({ disposition: d, notes: [] }) as string), ...COLOUR_SLOTS.map((slot) => of("none", slot))];
    const low = [...words, ["the red word of the history", fraud] as const, ...tints.map((v) => [`the greys on ${v}`, contrastRatio(mixed("var(--text-muted)", grey), on(v))] as const)]
      .filter(([, ratio]) => !(ratio >= 4.5))
      .map(([what, ratio]) => `${what} ${ratio.toFixed(2)}`);
    expect(low).toEqual([]);
  });
});
