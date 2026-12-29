/**
 * The Timeline's half of the investigator's paths: the line through the stops on the track, its numbered plates
 * and the gaps it leaves round other dots. Pure functions of values passed in, as `path-geometry.ts` is: no store,
 * no element, no clock but the playhead's value.
 *
 * Plates of one path whose rings would overlap, measured on a track whose size the caller
 * gives, join into one (`joinTimelinePlates`); plates of two paths never join.
 */
import type { PathStopView } from "../../lib/marks/select";
import { recordKey, type CustomPath } from "../../lib/marks/types";
import { plateLabel } from "../../lib/tooltip-words/paths";
import type { DrawnStops } from "./path-geometry";

// The circle's box on the track, in px. Its bottom-right corner sits `nudge` up and left of the dot's centre; a second
// path's circle steps up by `slotStep`. A circle that stands for several stops is a pill of the same height.
// `padX`, `pillPad` and `border` are StopDisc's and StopPlate's own. `figure` is one 12 px figure, comma or space, an
// estimate held above the drawn width: an estimate over the truth makes circles join a fraction early, never late.
// `tab` is how far the clock's tab reaches back from the track's end when the playhead stands there.
export const TRACK_PLATE = { size: 16, padX: 1.5, pillPad: 3, nudge: 3, slotStep: 18, border: 1.5, figure: 7.5, tab: 165 } as const;

/** The line's width, dashes and the gap a data dot keeps from it, in px. */
// `casingWidth` is the unbroken line in the Timeline panel's own tint that the dashes ride on, so a dash
// reads against the tint and not against the lane line or a dot's glow under it.
export const TRACK_LINE = { width: 1.5, dash: "6 2", opacity: 0.85, gapRadius: 4, casingWidth: 3.5 } as const;

/** A point of the Timeline's track, in percent of its box: x across the window, y down the lanes. */
export interface TrackPoint {
  x: number;
  y: number;
}

/** One numbered plate on the Timeline's track: one stop (stops are not merged here). */
export interface TimelinePlate {
  /** Unique among the plates drawn: the path and the stop's number. */
  key: string;
  pathId: string;
  pathName: string;
  total: number;
  op: number;
  n: number;
  /** The stop, for the plate's words and a press (`info.match`) and for `isAhead`. */
  stop: PathStopView;
  x: number;
  y: number;
  /** 0 for the first path with a plate at this point of the track, then 1, 2, in the order the paths came. */
  slot: number;
  /** The plate's lift in px, from the dot: negative, a step up for each slot. */
  offsetY: number;
}

/** One path on the track: its line's points (every stop with a time) and the plates inside the window. */
export interface TimelinePath {
  pathId: string;
  pathName: string;
  total: number;
  op: number;
  /** Every shown stop with a time, in the stops' order; x may lie outside 0 to 100 (the line is clipped by its box). */
  points: TrackPoint[];
  /** The lowest and highest x of `points`, or null with none. */
  xRange: { min: number; max: number } | null;
  plates: TimelinePlate[];
}

/**
 * The Timeline's geometry for the paths to draw. A shown stop with a time is a point of the line at
 * x = (time - windowMin) / span * 100 and y = the lane of its drawn kind (`laneOf`, the dot's own rule: a
 * kind with no lane takes the track's middle). A plate is drawn only for a stop whose x lies in the window,
 * 0 to 100. A plate of another path at the
 * same point of the track steps up by a slot (a deliberate limit: a plate hides the dot of a record that
 * stands exactly beneath another path's plate). Each stop keeps its own plate here; the caller joins the
 * ones that touch (`joinTimelinePlates`), since that needs the track's size in px. With no span (the
 * playhead's window has not loaded) nothing is drawn.
 */
export function timelineGeometry(
  items: readonly DrawnStops[],
  windowMin: number,
  span: number,
  laneOf: (kind: string) => number,
): TimelinePath[] {
  if (!(span > 0)) return [];
  const out: TimelinePath[] = [];
  const taken = new Map<string, number>(); // point -> how many earlier paths drew a plate there
  for (const { path, op, stops } of items) {
    const points: TrackPoint[] = [];
    const drawn: { stop: PathStopView; x: number; y: number }[] = [];
    for (const stop of stops) {
      if (!stop.onTimeline || stop.info === null || stop.info.time === null) continue;
      const x = ((stop.info.time - windowMin) / span) * 100;
      const y = laneOf(stop.info.draw.kind);
      points.push({ x, y });
      if (x >= 0 && x <= 100) drawn.push({ stop, x, y });
    }
    const plates: TimelinePlate[] = drawn.map(({ stop, x, y }) => {
      const slot = taken.get(`${x},${y}`) ?? 0;
      return {
        key: `${path.id}|${stop.n}`,
        pathId: path.id,
        pathName: path.name,
        total: path.stops.length,
        op,
        n: stop.n,
        stop,
        x,
        y,
        slot,
        offsetY: slot === 0 ? 0 : -TRACK_PLATE.slotStep * slot,
      };
    });
    for (const point of new Set(drawn.map((d) => `${d.x},${d.y}`))) taken.set(point, (taken.get(point) ?? 0) + 1);
    const xs = points.map((p) => p.x);
    out.push({
      pathId: path.id,
      pathName: path.name,
      total: path.stops.length,
      op,
      points,
      xRange: xs.length === 0 ? null : { min: Math.min(...xs), max: Math.max(...xs) },
      plates,
    });
  }
  return out;
}

/**
 * The width of a circle or a pill on the track in px, estimated from its parts: the border on both sides, the
 * padding on both sides (a pill's is wider) and one figure's width for each character of its label (a figure, a
 * comma or a space), never under the circle's own size.
 */
export function timelinePlateWidth(nums: readonly number[]): number {
  const m = TRACK_PLATE;
  return Math.max(m.size, 2 * m.border + 2 * (nums.length > 1 ? m.pillPad : m.padX) + plateLabel(nums).length * m.figure);
}

/** One plate on the track after the join: one or more plates of one path that would touch. */
export interface TimelineGroup {
  /** The plate's own key for a single plate, else `<pathId>|<the numbers joined by "+">`. */
  key: string;
  pathId: string;
  pathName: string;
  total: number;
  op: number;
  /** The stop numbers it reads, ascending. */
  nums: number[];
  /** Those stops, in the same order (a press goes to the first, the lowest number). */
  stops: PathStopView[];
  /** Where it stands: the place of its first member, the leftmost (on equal x the lowest number), where a single plate stands alone. */
  x: number;
  y: number;
  offsetY: number;
  /** How far the joined plate reaches to the right of that first member's own plate, in px (0 for a single plate). */
  grow: number;
  /** It hangs under its dot and not above it, because the clock's tab lies there at the end of the track. */
  below: boolean;
}

/** A group's box in px from the track's top left. */
interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The members of a group in join order: by x, then by number. */
const byPlace = (a: TimelinePlate, b: TimelinePlate): number => a.x - b.x || a.n - b.n;

/**
 * What a group of plates is: its numbers (ascending), how far it grows to the
 * right of its first member's own plate, and its box. The box keeps the left edge its first member has on
 * its own (the right edge hangs `nudge` left of the member's point, as a single plate's does) and reaches
 * right as far as the group's estimated width, so a joined plate never stands further left than a single
 * plate does; at the track's end it stops there and reaches left instead. The vertical place is the first
 * member's (a deliberate limit: members on other lanes are judged by the first member's lane). A plate that
 * would stand under the clock's tab, which lies over the end of the track while the playhead is there, hangs
 * below its dot. That goes by the place alone, so no plate moves in play; a track under two tabs wide has no such end.
 */
function shapeOf(members: readonly TimelinePlate[], track: { width: number; height: number }) {
  const m = TRACK_PLATE;
  const first = members[0];
  const nums = members.map((p) => p.n).sort((a, b) => a - b);
  const width = timelinePlateWidth(nums);
  const own = (first.x * track.width) / 100 - m.nudge; // the right edge of the first member's own plate
  const grow = Math.min(width - timelinePlateWidth([first.n]), track.width - own);
  const right = own + grow;
  const dot = (first.y * track.height) / 100;
  const off = m.nudge - first.offsetY;
  const below = track.width > 2 * m.tab && right > track.width - m.tab && dot - off - m.size < 0;
  const top = below ? dot + off : dot - off - m.size;
  const box: Box = { left: right - width, right, top, bottom: top + m.size };
  return { nums, grow, below, box };
}

// Each circle wears a 2 px ring in the ground's tint (StopDisc's and StopPlate's own shadow), so two boxes under
// 4 px apart have one circle's ring lying over the other.
const RINGS_PX = 4;

/** Whether two boxes come within `RINGS_PX` of each other on both axes (a gap of exactly `RINGS_PX` is apart). */
const touch = (a: Box, b: Box): boolean =>
  a.left < b.right + RINGS_PX && b.left < a.right + RINGS_PX && a.top < b.bottom + RINGS_PX && b.top < a.bottom + RINGS_PX;

/**
 * Joins the plates of ONE path that touch on a track of the given size in px (the caller gives one path's
 * plates at a time, so plates of two paths never join). Each plate starts as a group of its own, in the order
 * given. Until the track has a width and a height (it is not measured yet) that is the result. After that the
 * first pair of groups, in the groups' order, whose boxes touch is merged (the later group into the earlier,
 * the members sorted again by x, then by number) and the search starts again from the start, so a group that
 * has grown and now touches another merges again. A plate of one stop comes out with its own key and place.
 * Quadratic in the number of plates, which a path caps (`MARK_LIMITS`): a deliberate limit.
 */
export function joinTimelinePlates(
  plates: readonly TimelinePlate[],
  track: { width: number; height: number },
): TimelineGroup[] {
  const groups: TimelinePlate[][] = plates.map((p) => [p]);
  if (track.width > 0 && track.height > 0) {
    for (let again = true; again; ) {
      again = false;
      const boxes = groups.map((g) => shapeOf(g, track).box);
      for (let i = 0; i < groups.length && !again; i++) {
        for (let j = i + 1; j < groups.length && !again; j++) {
          if (!touch(boxes[i], boxes[j])) continue;
          groups[i] = [...groups[i], ...groups[j]].sort(byPlace);
          groups.splice(j, 1);
          again = true;
        }
      }
    }
  }
  return groups.map((members) => {
    const first = members[0];
    const { nums, grow, below } = shapeOf(members, track);
    const byNumber = [...members].sort((a, b) => a.n - b.n);
    return {
      key: members.length === 1 ? first.key : `${first.pathId}|${nums.join("+")}`,
      pathId: first.pathId,
      pathName: first.pathName,
      total: first.total,
      op: first.op,
      nums,
      stops: byNumber.map((p) => p.stop),
      x: first.x,
      y: first.y,
      offsetY: first.offsetY,
      grow,
      below,
    };
  });
}

/** The canonical record keys of a path's stops: what `gapDots` leaves out. */
export function stopKeysOf(path: CustomPath): Set<string> {
  return new Set(path.stops.map(recordKey));
}

/**
 * The data dots a path's line should leave a gap round: each tick that is not one of the path's stops and
 * lies between the path's first and last stop (`xMin` to `xMax`, ends included). A tick's kind may be
 * "fraud" where the stop is saved as "auth": both compare by `recordKey`. The gap itself is a circle of
 * `TRACK_LINE.gapRadius` px, drawn by the Timeline part.
 */
export function gapDots(
  ticks: readonly { id: string; kind: string; pct: number }[],
  stopKeys: ReadonlySet<string>,
  laneOf: (kind: string) => number,
  xMin: number,
  xMax: number,
): TrackPoint[] {
  const out: TrackPoint[] = [];
  for (const t of ticks) {
    if (t.pct < xMin || t.pct > xMax || stopKeys.has(recordKey({ kind: t.kind, id: t.id }))) continue;
    out.push({ x: t.pct, y: laneOf(t.kind) });
  }
  return out;
}
