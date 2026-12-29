/**
 * Where the circles of the investigator's paths stand on the globe. A circle stands on its record's place. Stops of one
 * path that would lie on one another on the screen stand in a row: the one whose line goes to another place keeps the
 * point, and the row grows away from that place. No two rows touch.
 *
 * A row is laid out as steps in px from the place of the one circle that keeps the point, so it holds still while the
 * globe turns and is laid out again only when the zoom or a panel changes what fits.
 *
 * Pure: the caller passes the projection and the boxes of the panels. No store, no map and no clock is read here.
 */
import { recordKey } from "../../lib/marks/types";
import type { PathStopView } from "../../lib/marks/select";
import { legPoints, placed, type DrawnStops, type LngLat } from "./path-geometry";

export interface XY {
  x: number;
  y: number;
}
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** A place on the screen; `far` when it lies behind the globe. */
export type Project = (p: LngLat) => XY & { far: boolean };

/** From one circle's middle to the next in a row. */
export const PITCH = 26;
/** The largest circle. Two that are nearer than this lie on one another. */
export const SIZE = 22;
/** The most circles a folded row holds; a longer one shows one less and a button. */
const ROW_MAX = 4;
const PER_LINE = 8;
/** The button's width: that of "47 more", the widest, with its padding. */
const MORE_WIDTH = 68;
/** What a circle and the sign at its lower edge take under its middle, with a little air. */
const UNDER = 21;
/** Where a tag hangs under its point, and about how high it is. */
export const TAG_GAP = 7;
const TAG_HEIGHT = 22;

export interface Disc {
  /** The path and the record: the same as long as the stop is drawn. */
  key: string;
  stop: PathStopView;
  dx: number;
  dy: number;
  /** The side on which the stop before it stands, when the two are neighbours in the row; else 0. */
  link: -1 | 0 | 1;
}
export interface Row {
  key: string;
  pathId: string;
  /** The place of the circle that keeps the point; every step is counted from there. */
  at: { lng: number; lat: number };
  /** By number. */
  discs: Disc[];
  /** The button of a long row, the way it grows and the stops it leaves out (none when the row is unfolded). */
  more: { dx: number; dy: number; side: -1 | 1; stops: PathStopView[] } | null;
  open: boolean;
  far: boolean;
}

/** What stands over the map: the window's box, the panels and windows, and the part of the map no panel covers. */
export interface Room {
  view: Box;
  covers: readonly Box[];
  free: Box;
}
export interface RowOptions {
  /** The key of the row that was unfolded. */
  open?: string | null;
  /** The key of the stop that holds the focus: a folded row never hides it. */
  held?: string | null;
  room?: Room | null;
}

interface Placed {
  key: string;
  stop: PathStopView;
  at: LngLat;
  xy: XY & { far: boolean };
  /** Its index among the path's stops that have a place. */
  i: number;
}

export const hits = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
/** The least move that brings a stretch inside another; one that is too long keeps its beginning in sight. */
const into = (from: number, to: number, min: number, max: number): number => (from < min || to - from > max - min ? min - from : Math.min(0, max - to));

/** The middles of all a row draws on the screen: its circles, and its button as circles side by side. */
export function pointsOf(row: Row, project: Project): XY[] {
  const { x, y } = project([row.at.lng, row.at.lat]);
  const { more } = row;
  return [
    ...row.discs.map((d) => ({ x: x + d.dx, y: y + d.dy })),
    ...(more ? [0, 1, 2].map((k) => ({ x: x + more.dx + more.side * k * ((MORE_WIDTH - SIZE) / 2), y: y + more.dy })) : []),
  ];
}

export const touch = (a: readonly XY[], b: readonly XY[]): boolean => a.some((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < SIZE));

export function rowBox(row: Row, project: Project): Box {
  const points = pointsOf(row, project);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const half = PITCH / 2;
  return { left: Math.min(...xs) - half, right: Math.max(...xs) + half, top: Math.min(...ys) - half, bottom: Math.max(...ys) + half };
}

/** The part of the map that no panel covers: each panel, the largest first, takes off the side whose loss leaves most. */
export function openMap(view: Box, panels: readonly Box[]): Box {
  const area = (b: Box): number => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
  return [...panels]
    .sort((a, b) => area(b) - area(a))
    .reduce((free, p) => {
      if (!hits(free, p)) return free;
      return [{ ...free, left: p.right }, { ...free, right: p.left }, { ...free, top: p.bottom }, { ...free, bottom: p.top }].reduce((best, b) => (area(b) > area(best) ? b : best));
    }, view);
}

/** The stops of one path that share a row, by number. */
function groupsOf(stops: readonly Placed[]): Placed[][] {
  const groups: Placed[][] = [];
  for (const s of stops) {
    const off = ([g]: Placed[]): number => (g.xy.far === s.xy.far ? Math.hypot(g.xy.x - s.xy.x, g.xy.y - s.xy.y) : Infinity);
    const [home] = groups.filter((g) => off(g) < SIZE).sort((a, b) => off(a) - off(b));
    if (home) home.push(s);
    else groups.push([s]);
  }
  // A row needs more room than its places do. A stop less than half a circle off its end would stand crooked beside it, so it joins.
  const beside = (a: Placed, b: Placed): boolean => a.xy.far === b.xy.far && Math.abs(a.xy.x - b.xy.x) < PITCH * 1.5 && Math.abs(a.xy.y - b.xy.y) < SIZE;
  for (let i = 0; i < groups.length; i++) {
    const k = groups.findIndex((g, j) => j !== i && groups[i].length > 1 && g.length + groups[i].length <= ROW_MAX && g.some((a) => groups[i].some((b) => beside(a, b))));
    if (k < 0) continue;
    groups[Math.min(i, k)] = [...groups[i], ...groups[k]].sort((a, b) => a.i - b.i);
    groups.splice(Math.max(i, k), 1);
    i = -1;
  }
  return groups;
}

/** Which way the line from one stop to another leaves on the screen. The other can lie behind the globe, so it is read a little along the line. */
function wayOf(from: Placed, to: Placed, project: Project): -1 | 1 {
  let x = to.xy.x;
  for (const p of legPoints(from.at, to.at)) {
    const q = project(p);
    if (q.far !== from.xy.far || Math.hypot(q.x - from.xy.x, q.y - from.xy.y) < PITCH) continue;
    x = q.x;
    break;
  }
  return x < from.xy.x ? -1 : 1;
}

function rowOf(group: readonly Placed[], stops: readonly Placed[], pathId: string, project: Project, o: RowOptions): Row {
  const last = group.length - 1;
  const inGroup = new Set(group.map((s) => s.i));
  // The stops with a line to another place, each with the side away from that place.
  const ends = group.flatMap((s, k) =>
    [stops[s.i - 1], stops[s.i + 1]].flatMap((to) => (to === undefined || inGroup.has(to.i) ? [] : [{ k, side: -wayOf(s, to, project) as -1 | 1 }])),
  );
  // One from which the numbers run up to the right comes first; one inside the row cannot hold its end.
  const end = ends.find((e) => e.k === (e.side > 0 ? 0 : last)) ?? ends.findLast((e) => e.k === 0 || e.k === last);
  const side: -1 | 1 = end?.side ?? ends.at(-1)?.side ?? 1;
  const first = end ? end.k === 0 : side > 0;
  const key = group[0].key;
  const long = group.length > ROW_MAX;

  const folded = (grow: -1 | 1, out: readonly Placed[]): Row => {
    const shown = long ? out.slice(0, ROW_MAX - 1) : out;
    const discs = shown.map((s, k) => ({ s, dx: k === 0 ? 0 : grow * k * PITCH, dy: 0 }));
    const rest = out.slice(shown.length).sort((a, b) => a.i - b.i);
    return finish(out[0], discs, long ? { dx: grow * shown.length * PITCH, dy: 0, side: grow, stops: rest.map((s) => s.stop) } : null, false);
  };
  const finish = (holder: Placed, discs: { s: Placed; dx: number; dy: number }[], more: Row["more"], open: boolean): Row => {
    const by = [...discs].sort((a, b) => a.s.i - b.s.i);
    return {
      key,
      pathId,
      at: { lng: holder.at[0], lat: holder.at[1] },
      discs: by.map(({ s, dx, dy }, k) => {
        const before = by[k - 1];
        const link = before && before.s.i === s.i - 1 && before.dy === dy ? (Math.sign(before.dx - dx) as -1 | 1) : 0;
        return { key: s.key, stop: s.stop, dx, dy, link };
      }),
      more,
      open,
      far: holder.xy.far,
    };
  };

  const outward = first ? [...group] : [...group].reverse();
  const row = folded(side, outward);
  if (long && (o.open === key || (o.held != null && !row.discs.some((d) => d.key === o.held) && inKeys(group, o.held)))) {
    // Unfolded it reads like lines of text, from left to right and down, and the end that kept the point stays near it.
    const width = side < 0 ? Math.min(group.length, PER_LINE) - 1 : 0;
    const discs = group.map((s, k) => ({ s, dx: ((k % PER_LINE) - width) * PITCH, dy: Math.floor(k / PER_LINE) * PITCH }));
    const { dx, dy } = discs[last];
    const full = last % PER_LINE > PER_LINE - 4;
    const open = finish(outward[0], discs, full ? { dx: discs[0].dx, dy: dy + PITCH, side: 1, stops: [] } : { dx: dx + PITCH, dy, side: 1, stops: [] }, true);
    if (!o.room) return open;
    const b = rowBox(open, project);
    const { free } = o.room;
    return moved(open, Math.round(into(b.left, b.right, free.left + 8, free.right - 8)), Math.round(into(b.top, b.bottom, free.top + 8, free.bottom - 8)));
  }
  const { room } = o;
  if (!room || row.far) return row;
  const covered = (r: Row): boolean => {
    const b = rowBox(r, project);
    return b.left < room.view.left || b.right > room.view.right || room.covers.some((c) => hits(b, c));
  };
  if (group.length === 1 || !covered(row)) return row;
  // On the other side the line runs under the row, so the row is turned round and the line comes out at its end.
  const other = folded(-side as -1 | 1, [...outward].reverse());
  return covered(other) ? row : other;
}

const inKeys = (group: readonly Placed[], key: string): boolean => group.some((s) => s.key === key);

const moved = (row: Row, dx: number, dy: number): Row =>
  dx === 0 && dy === 0
    ? row
    : { ...row, discs: row.discs.map((d) => ({ ...d, dx: d.dx + dx, dy: d.dy + dy })), more: row.more && { ...row.more, dx: row.more.dx + dx, dy: row.more.dy + dy } };

/**
 * Rows that touch are moved by whole lines. Within a path the row with the most stops keeps its place, and another first
 * tries the side it already leans to. A row that touches one of an earlier path only ever goes down, under it.
 */
function apart(rows: readonly Row[], order: readonly string[], project: Project): Row[] {
  const out = [...rows];
  const taken: { points: XY[]; pathId: string }[] = [];
  const size = (r: Row): number => r.discs.length + (r.more?.stops.length ?? 0);
  const turns = rows.map((_, i) => i).sort((a, b) => order.indexOf(rows[a].pathId) - order.indexOf(rows[b].pathId) || size(rows[b]) - size(rows[a]) || a - b);
  for (const i of turns) {
    if (rows[i].far) continue;
    let points = pointsOf(rows[i], project);
    const first = taken.filter((t) => touch(points, t.points));
    if (first.length > 0) {
      const down = first.some((t) => t.pathId !== rows[i].pathId);
      const way = points[0].y < first[0].points[0].y ? -1 : 1;
      for (let n = 1; ; n++) {
        const lines = down ? n : way * (n % 2 === 1 ? (n + 1) / 2 : -n / 2);
        const next = moved(rows[i], 0, lines * PITCH);
        const at = pointsOf(next, project);
        if (taken.some((t) => touch(at, t.points))) continue;
        out[i] = next;
        points = at;
        break;
      }
    }
    taken.push({ points, pathId: rows[i].pathId });
  }
  return out;
}

/** The rows of all the paths drawn, in the paths' order. */
export function rowsOf(items: readonly DrawnStops[], project: Project, o: RowOptions = {}): Row[] {
  const rows = items.flatMap(({ path, stops }) => {
    const here = placed(stops).map<Placed>(({ stop, at }, i) => ({ key: `${path.id}|${recordKey(stop.record)}`, stop, at, xy: project(at), i }));
    return groupsOf(here).map((g) => rowOf(g, here, path.id, project, o));
  });
  return apart(rows, items.map((i) => i.path.id), project);
}

/**
 * How much lower a tag hangs so that it is clear of the circles at its place and of their signs. `places` are the points
 * the tag speaks for, its own first; 0 when no circle stands on one of them.
 */
export function dropUnder(places: readonly XY[], halfWidth: number, rows: readonly Row[], project: Project): number {
  const points = rows.filter((r) => !r.far).flatMap((r) => pointsOf(r, project));
  const near = PITCH / 2;
  if (!places.some((t) => points.some((p) => Math.abs(p.x - t.x) < near && Math.abs(p.y - t.y) < near))) return 0;
  const [tag] = places;
  const start = tag.y + TAG_GAP;
  const below = points.filter((p) => Math.abs(p.x - tag.x) < halfWidth + near).sort((a, b) => a.y - b.y);
  let top = start;
  for (const p of below) if (p.y + UNDER > top && p.y - near < top + TAG_HEIGHT) top = p.y + UNDER;
  return Math.round(top - start);
}
