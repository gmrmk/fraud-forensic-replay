/**
 * The pure geometry of the investigator's paths: which saved paths (and the draft) are drawn and how
 * strongly, which stops lie ahead of the playhead, and the globe's line. Where the circles stand is
 * `disc-rows.ts`, and the Timeline's half is `track-geometry.ts`; both read this file, and it reads neither.
 * Everything here is a function of values passed in: stops come as the model's `PathStopView` (the
 * record lookup and the switches already applied), times come from the record's own `RecordInfo.time`,
 * and the playhead is a plain argument (the playhead is the only clock; nothing here reads a store, a
 * map or a wall clock, and no state is kept).
 *
 * What this file does not do: it draws nothing (the circles' markup and the map layers are the globe's
 * parts) and sets no type size.
 */
import { haversineMiles } from "../../lib/entities";
import { greatCircleDensify } from "../../lib/geo";
import type { PathStopView } from "../../lib/marks/select";
import type { CustomPath, RecordRef } from "../../lib/marks/types";

/** A saved path or the draft's id: the draft is never sent to the store (it has no id of its own). */
export const DRAFT_ID = "draft";

/** A path switched to the foreground draws at 1; the others dim while the pointer is on one row. */
export const UNCHOSEN_OPACITY = 0.35;
/** The draft, until it is saved. */
export const DRAFT_OPACITY = 0.6;
/** On the Timeline, a plate whose every stop lies after the playhead (the app's ahead-of-the-playhead dim). */
export const AHEAD_OPACITY = 0.45;

// The thresholds of the data's path (`lib/paths.ts`, where they are private), copied: the globe's line
// bends like the data's ribbon does. A gap of LONG_JUMP_MILES or more follows the great circle with
// PTS_PER_1000_MILES points to a thousand miles (at least MIN_ARC_POINTS between the ends). The data's path
// leaves out a gap under a mile; here every stop has a circle of its own, and two of them half a mile apart
// stand well clear of one another in a city, so a stretch is left out only when its two stops share a place.
export const LONG_JUMP_MILES = 500;
const PTS_PER_1000_MILES = 20;
const MIN_ARC_POINTS = 8;

/** Line widths and dashes. */
export const LINE = {
  globe: { width: 2, casingWidth: 4, dash: [3, 3], hitWidth: 10, opacity: 0.9, casingOpacity: 0.55 },
} as const;

/** A path to draw: the saved path (or the draft as a `CustomPath`-shaped value) and its strength, 0 to 1. */
export interface DrawnPath {
  path: CustomPath;
  op: number;
  /** Another path is lit. The globe draws this one in the one flat grey and does not read `op`. */
  unlit?: true;
}

/** A drawn path with its stops as the model's `pathStops` gives them (the caller resolves them). */
export interface DrawnStops extends DrawnPath {
  stops: PathStopView[];
}

/** The part of the session's draft the drawing reads. */
export interface DraftLike {
  name: string;
  stops: readonly RecordRef[];
}

/**
 * The paths to draw, in order: the saved paths as given (seq order), without the hidden ones, then the
 * draft when it holds a stop. A saved path draws at 1, or at 0.35 while another saved path is chosen (the
 * pointer is on its row); the draft draws at 0.6 whatever is chosen. The draft becomes a `CustomPath`-shaped
 * value with id "draft" and seq 0, used for drawing only. Saved paths are not filtered by scenario: the
 * marks store holds the open scenario's paths only.
 *
 * `view.picked` draws at full and dims the others, unless the pointer is on another row; a picked path
 * that is not a saved one (a path of the data) is drawn after the saved ones. While `view.resting`, no
 * saved or picked path is drawn; the draft is drawn always. The dimmed ones carry `unlit` too: the globe
 * draws them in the unlit grey, the Timeline at 0.35.
 */
export function drawnPaths(
  saved: readonly CustomPath[],
  hidden: readonly string[],
  draft: DraftLike | null,
  chosen: string | null,
  scenario: string,
  view?: { picked: CustomPath | null; resting: boolean },
): DrawnPath[] {
  const resting = view?.resting === true;
  const picked = view?.picked ?? null;
  const lit = chosen ?? picked?.id ?? null;
  const paths = resting ? [] : saved.filter((p) => !hidden.includes(p.id));
  if (!resting && picked && !saved.some((p) => p.id === picked.id)) paths.push(picked);
  const out: DrawnPath[] = paths.map((path) => (lit === null || lit === path.id ? { path, op: 1 } : { path, op: UNCHOSEN_OPACITY, unlit: true }));
  if (draft !== null && draft.stops.length > 0) {
    out.push({ path: { id: DRAFT_ID, scenario, seq: 0, name: draft.name, stops: [...draft.stops] }, op: DRAFT_OPACITY });
  }
  return out;
}

export type LngLat = [number, number];

const lngLatOf = (s: PathStopView): LngLat | null => (s.onGlobe && s.info !== null && s.info.lngLat !== null ? [s.info.lngLat.lng, s.info.lngLat.lat] : null);

/** The stops that have a place on the globe and are shown, in the order given. Each keeps its own point and number. */
export function placed(stops: readonly PathStopView[]): { stop: PathStopView; at: LngLat }[] {
  const out: { stop: PathStopView; at: LngLat }[] = [];
  for (const stop of stops) {
    const at = lngLatOf(stop);
    if (at !== null) out.push({ stop, at });
  }
  return out;
}

/**
 * The points after `a` on the way to `b`: the great circle (without `a`) for a gap of 500 miles or more,
 * `b` alone for a shorter one, nothing for two stops at one place.
 */
export function legPoints(a: LngLat, b: LngLat): LngLat[] {
  // haversineMiles takes [lat, lng]; the map's points are [lng, lat].
  const miles = haversineMiles([a[1], a[0]], [b[1], b[0]]);
  if (miles >= LONG_JUMP_MILES) {
    const between = Math.max(MIN_ARC_POINTS, Math.round((miles / 1000) * PTS_PER_1000_MILES));
    return greatCircleDensify(a, b, between).slice(1);
  }
  return miles > 0 ? [b] : [];
}

/**
 * The globe's line for one path: the points of the stops on the globe (shown and placed), in the stops'
 * order, so a stop with no place or one switched off is skipped and the line runs from the stop before it to
 * the stop after it. A long gap follows the great circle. A line needs two points; one stop gives one point
 * and none gives none, so the caller draws a line only from two. Every longitude is within -180 to 180, so
 * two neighbouring points may lie on either side of the 180 line: `lineFeatures` cuts the line there.
 */
export function globeLine(stops: readonly PathStopView[]): LngLat[] {
  const stopsOnGlobe = placed(stops);
  if (stopsOnGlobe.length === 0) return [];
  const out: LngLat[] = [stopsOnGlobe[0].at];
  for (let i = 1; i < stopsOnGlobe.length; i++) out.push(...legPoints(stopsOnGlobe[i - 1].at, stopsOnGlobe[i].at));
  return out;
}

/** Web Mercator's y for a latitude in degrees, and the latitude for a y: the map draws the step between two points straight on this scale. */
const mercatorY = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latitudeOf = (y: number): number => (Math.atan(Math.exp(y)) * 360) / Math.PI - 90;

/**
 * A line as the pieces the map can draw. Two neighbouring points whose longitudes differ by more than 180
 * degrees lie on either side of the 180 line, and the map would join them the long way, round the world:
 * it places a longitude at lng / 360 + 0.5 of the world's width and does not wrap. There the line is cut.
 * The piece ends on the 180 line on its own side, and the next piece starts on the 180 line on the other
 * side, at one latitude: the latitude where the straight step between the two points meets the 180 line
 * on the map's own vertical scale, so the two pieces are one straight line on the map, between 85.0511
 * degrees south and north, the range the map draws; beyond that the map flattens every latitude to that
 * edge. A line that never crosses comes back as one piece holding the points given. Every longitude stays
 * within -180 to 180.
 */
// shortcut: a stop at exactly 180 or -180 can yield a piece of one place, which the map does not draw; drop such pieces if a story ever holds one.
function cutAt180(points: readonly LngLat[]): LngLat[][] {
  const pieces: LngLat[][] = [[]];
  for (const p of points) {
    const piece = pieces[pieces.length - 1];
    const prev = piece[piece.length - 1];
    if (prev === undefined || Math.abs(p[0] - prev[0]) <= 180) {
      piece.push(p);
      continue;
    }
    const edge = prev[0] < 0 ? -180 : 180; // the 180 line on the side the line leaves from
    const t = (edge - prev[0]) / (p[0] + 2 * edge - prev[0]); // how far along the step the 180 line lies
    const y = mercatorY(prev[1]) + t * (mercatorY(p[1]) - mercatorY(prev[1]));
    // With no one crossing (both points on the 180 line itself, or one at a pole) the cut keeps the latitude it leaves from.
    const lat = Number.isFinite(y) ? latitudeOf(y) : prev[1];
    piece.push([edge, lat]);
    pieces.push([[-edge, lat], p]);
  }
  return pieces;
}

/**
 * Whether a stop lies after the playhead: its record has a time, the playhead's bounds have loaded
 * (`windowed`), and the time is strictly later (a stop at the playhead's own time is reached). A stop with
 * no time, or no record, is never ahead.
 */
export function isAhead(stop: PathStopView, playhead: number, windowed: boolean): boolean {
  const time = stop.info === null ? null : stop.info.time;
  return windowed && time !== null && time > playhead;
}

export interface RunProps {
  role: "run";
  pathId: string;
  op: number;
  /** Only on the features of a path beside the lit one. */
  unlit?: true;
}
export interface SegProps {
  role: "seg";
  pathId: string;
  /** The numbers of the two stops the stretch joins (across a skipped stop, 1 and 3). */
  from: number;
  to: number;
  /** The stop at its end has not happened (see `isAhead`): the stretch is dashed and grey. */
  later: boolean;
  op: number;
  unlit?: true;
}
export type LineFeature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString, RunProps | SegProps>;

/** One feature for a line: a LineString, or the MultiLineString of its pieces when it crosses the 180 line. */
const line = (points: LngLat[], properties: RunProps | SegProps): LineFeature => {
  const pieces = cutAt180(points);
  return {
    type: "Feature",
    geometry: pieces.length === 1 ? { type: "LineString", coordinates: pieces[0] } : { type: "MultiLineString", coordinates: pieces },
    properties,
  };
};

/**
 * The line's features, for one source: for each path with two points or more on the globe, one `run`
 * (the whole line: the casing reads it) and one `seg` for each stretch between two stops on the globe (the
 * whole and the dashed line and the hover's invisible one read them, so a hover can name the two stops). Two
 * stops at one place have no line between them and make no `seg`. Properties are primitives only. A line that
 * crosses the 180 line is cut there (`cutAt180`) and comes as the MultiLineString of its pieces; any other
 * comes as a LineString. An unlit path's features carry `unlit` and full strength: its colour alone sets it back.
 */
export function lineFeatures(items: readonly DrawnStops[], playhead: number, windowed: boolean): LineFeature[] {
  const out: LineFeature[] = [];
  // One source draws its features in their order, so the unlit paths go first and lie under the lit one.
  for (const { path, op, unlit, stops } of [...items.filter((i) => i.unlit), ...items.filter((i) => !i.unlit)]) {
    const whole = globeLine(stops);
    if (whole.length < 2) continue;
    const drawn = unlit ? { op: 1, unlit } : { op };
    out.push(line(whole, { role: "run", pathId: path.id, ...drawn }));
    const here = placed(stops);
    for (let i = 1; i < here.length; i++) {
      const points: LngLat[] = [here[i - 1].at, ...legPoints(here[i - 1].at, here[i].at)];
      if (points.length < 2) continue;
      const { stop } = here[i];
      out.push(line(points, { role: "seg", pathId: path.id, from: here[i - 1].stop.n, to: stop.n, later: isAhead(stop, playhead, windowed), ...drawn }));
    }
  }
  return out;
}


/**
 * One character for each stop with a time: "1" when the stop is after the playhead, else "0" ("0" for all
 * before the bounds load). The drawing reads the playhead only through this string, so it redraws when the
 * playhead crosses a stop's time and not between two crossings.
 */
export function aheadKey(stops: readonly PathStopView[], playhead: number, windowed: boolean): string {
  let key = "";
  for (const stop of stops) {
    if (stop.info === null || stop.info.time === null) continue;
    key += isAhead(stop, playhead, windowed) ? "1" : "0";
  }
  return key;
}
