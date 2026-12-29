// frontend/investigator/src/lib/head-edge.ts
// The two pure rules of the head, the pieces of the bar
// that go with the playhead. Both are functions of the playhead and of numbers handed in; neither
// reads a clock, the DOM or a lane model. A lane is known here only by its grid.

/** One lane's bucket grid: the step of its buckets and where its first bucket starts. */
export interface BucketGrid {
  step: number;
  firstBucketStart: number;
}

/**
 * Where the faint part starts: the latest end, over the grids, of the bucket that holds
 * the playhead on that grid. A bucket is `t <= playhead < t + step`, so a playhead exactly on a
 * bucket's start is in that bucket and the edge is a step on. A grid whose step is not above zero
 * is skipped, and with no grid the edge is the playhead.
 */
export function headEdge(playhead: number, grids: readonly BucketGrid[]): number {
  let edge = playhead;
  let found = false;
  for (const { step, firstBucketStart } of grids) {
    if (!(step > 0)) continue;
    const end = firstBucketStart + (Math.floor((playhead - firstBucketStart) / step) + 1) * step;
    if (!found || end > edge) edge = end;
    found = true;
  }
  return edge;
}

/** The advance of one character of the face the bar's figures use, in em, as measured. */
export const FIGURE_ADVANCE_EM = 0.632;

/** A number's box beside the line, in px: its padding on each side and its gap from the line. */
export const FIGURE_PAD_PX = 3;
export const FIGURE_GAP_PX = 3;
/** The letters of a number at the line, in px. */
const FIGURE_LARGEST_PX = 12.5;
/** The characters of the widest number the stories hold ("4,133.57", "22 of 30"). */
export const FIGURE_CHARS = 8;

/** The most room a number of so many characters takes beside the line, in px. */
export function figureWidthPx(chars: number): number {
  return chars * FIGURE_ADVANCE_EM * FIGURE_LARGEST_PX + 2 * FIGURE_PAD_PX + FIGURE_GAP_PX;
}

export type FigureSide = "left" | "right";

/**
 * Which side of the line a number stands on: right, over what has not happened yet, and left where the
 * plot's right end leaves no room. It is a rule of the line's place alone, and every number keeps the
 * room of the widest one, so all of them turn at one place and together, once on the way to the end. A
 * number wider than that turns as soon as its own width asks for it, so its end is never cut. While the
 * plot's width is unknown (0) the end waits, so a number is never moved by a width nobody has read.
 */
export function figureSide(linePx: number, plotPx: number, chars: number): FigureSide {
  return plotPx > 0 && linePx + figureWidthPx(Math.max(chars, FIGURE_CHARS)) > plotPx ? "left" : "right";
}
