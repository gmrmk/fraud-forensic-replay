/**
 * The circle of a stop: its colours. One function for every place a circle stands (the globe, the list, the bar), so
 * a stop has one colour everywhere.
 */
import { colourCss } from "../notes/colours";
import type { StopFacts } from "../trail";

/** What a hollow circle is filled with, what stands round every circle, and what a number on a fill is written in. */
export const DISC_GROUND = "rgb(var(--panel-base))";

/** The decisions' colours, as their words have them. */
const DECIDED = { pass: "var(--verdict-pass-on-panel)", fail: "var(--alarm-on-panel)", wait: "var(--verdict-wait-on-panel)" } as const;

/** The same as fills: in a light theme the word for Waiting is dark, and its yellow stands here. */
const FILLED = { pass: "rgb(var(--verdict-pass-rgb))", fail: "rgb(var(--alarm-rgb))", wait: "rgb(var(--verdict-wait-rgb))" } as const;

/** The colour a stop's row takes under the pointer: the decision's, else its first note's, else none. */
export function stopTint({ disposition, notes }: Pick<StopFacts, "disposition" | "notes">): string | null {
  if (disposition !== "none") return FILLED[disposition];
  return notes.length > 0 ? colourCss(notes[0].colour) : null;
}

/** The decision's colour, else the colour of the record's first note, else the text's. */
export function discColour({ disposition, notes }: Pick<StopFacts, "disposition" | "notes">): string {
  if (disposition !== "none") return DECIDED[disposition];
  return (notes.length > 0 ? colourCss(notes[0].colour) : null) ?? "var(--text)";
}
