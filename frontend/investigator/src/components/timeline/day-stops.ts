/**
 * Where the circles of the row over the chart by day stand, in px. Circles that would touch stand beside each other
 * around the mean of their times, as far apart as on the globe; more than five become one plate there, so no circle
 * stands far from its time. The grouping is pure; `useDayRowPath` says whose circles the row holds.
 */
import { plateLabel } from "../../lib/tooltip-words/paths";
import { useMatches } from "../../store/matches";
import { PITCH } from "../paths/disc-rows";
import { DRAFT_ID } from "../paths/path-geometry";
import { useDayRowStops, usePathSession, useWalkPath } from "../paths/path-session";

/**
 * The id of the path whose circles stand in the row over the chart; null where they stand on the track, and while
 * Matches is open, when only a path being drawn has circles.
 */
export function useDayRowPath(): string | null {
  const stops = useDayRowStops();
  const draft = usePathSession((s) => s.draft);
  const walked = useWalkPath();
  const resting = useMatches((s) => s.active !== null);
  if (stops === null) return null;
  if (draft !== null && draft.stops.length > 0) return DRAFT_ID;
  return resting ? null : (walked?.id ?? null);
}

export const SIZE = 20;
/** How far a decision's sign reaches past its circle on the right. */
const SIGN = 8;
/** The circles that may stand side by side, and the least width of the plate that stands for more. */
const BESIDE = 5;
export const PLATE = 62;
/** The clear space between two circles. */
const CLEAR = PITCH - SIZE;
/** One figure, comma or space of a plate's words and the room beside them, both held above what is drawn. */
const FIGURE = 7;
const PAD = 16;

export interface Group {
  /** The stops in it, by their place in the list. */
  members: number[];
  /** One plate stands for all of them. */
  plate: boolean;
  left: number;
  right: number;
}

/** `marks` are the stops in the order of their places along the row, each with its number in the path. */
export function groupsOf(marks: readonly { x: number; n: number }[], width: number): Group[] {
  const place = (members: number[]): Group => {
    const count = members.length;
    const plate = count > BESIDE;
    const label = plate ? plateLabel(members.map((i) => marks[i].n).sort((a, b) => a - b)) : "";
    const w = plate ? Math.max(PLATE, label.length * FIGURE + PAD) : SIZE + (count - 1) * PITCH;
    const mean = members.reduce((sum, i) => sum + marks[i].x, 0) / count;
    const at = Math.max(Math.min(mean, width - SIGN - w / 2), w / 2);
    return { members, plate, left: at - w / 2, right: at + w / 2 };
  };
  const touch = (a: Group, b: Group): boolean => a.left < b.right + CLEAR && b.left < a.right + CLEAR;
  const out: Group[] = [];
  marks.forEach((_, i) => {
    let g = place([i]);
    for (let at = out.findLastIndex((o) => touch(o, g)); at >= 0; at = out.findLastIndex((o) => touch(o, g)))
      g = place([...out.splice(at, 1)[0].members, ...g.members].sort((a, b) => a - b));
    out.push(g);
  });
  return out;
}

/** The middle of each stop's circle, or of the plate that stands for it, by its place in the list. */
export function placesOf(groups: readonly Group[]): number[] {
  const out: number[] = [];
  for (const g of groups)
    g.members.forEach((i, k) => {
      out[i] = g.plate ? (g.left + g.right) / 2 : g.left + SIZE / 2 + k * PITCH;
    });
  return out;
}
