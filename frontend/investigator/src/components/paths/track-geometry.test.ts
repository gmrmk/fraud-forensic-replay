/**
 * The Timeline's half of the paths' geometry: where a stop stands on the track, which plates join and where the line
 * leaves a gap.
 */
import { describe, expect, it } from "vitest";
import { makePath } from "../../lib/notes/test-fixtures";
import { DRAFT_ID, DRAFT_OPACITY } from "./path-geometry";
import { IDA, IDB, item, stop, type StopOpts } from "./test-support";
import {
  TRACK_LINE,
  TRACK_PLATE,
  gapDots,
  joinTimelinePlates,
  stopKeysOf,
  timelineGeometry,
  timelinePlateWidth,
  type TimelinePlate,
} from "./track-geometry";

const LANES: Record<string, number> = { auth: 20, login: 80 };
/** The caller's lane rule: a kind's lane, else the track's middle. */
const laneOf = (kind: string): number => LANES[kind === "fraud" ? "auth" : kind] ?? 50;

describe("timelineGeometry", () => {
  const WIN_MIN = 1000;
  const SPAN = 4000;
  const at = (t: number, o: StopOpts = {}) => ({ time: t, ...o });

  it("places a stop at (time - windowMin) / span * 100 across and at its kind's lane down", () => {
    const stops = [stop(1, at(1000)), stop(2, at(3000, { kind: "login" })), stop(3, at(5000))];
    const [tp] = timelineGeometry([item(IDA, "Path 1", stops)], WIN_MIN, SPAN, laneOf);
    expect(tp.points).toEqual([
      { x: 0, y: 20 },
      { x: 50, y: 80 },
      { x: 100, y: 20 },
    ]);
    expect(tp.plates.map((p) => [p.n, p.x, p.y])).toEqual([
      [1, 0, 20],
      [2, 50, 80],
      [3, 100, 20],
    ]);
    expect(tp.pathId).toBe(IDA);
    expect(tp.pathName).toBe("Path 1");
  });

  it("takes the lane of the record's own drawn kind, so a fraud transaction reads the lane the caller gives fraud", () => {
    const [tp] = timelineGeometry([item(IDA, "Path 1", [stop(1, at(2000, { kind: "fraud" })), stop(2, at(3000, { kind: "magnitude_kind" }))])], WIN_MIN, SPAN, laneOf);
    expect(tp.points.map((p) => p.y)).toEqual([20, 50]);
  });

  it("keeps a stop outside the window in the line but gives it no plate (the line is clipped by its box)", () => {
    const stops = [stop(1, at(500)), stop(2, at(3000)), stop(3, at(6000))];
    const [tp] = timelineGeometry([item(IDA, "Path 1", stops)], WIN_MIN, SPAN, laneOf);
    expect(tp.points.map((p) => p.x)).toEqual([-12.5, 50, 125]);
    expect(tp.plates.map((p) => p.n)).toEqual([2]);
  });

  it("leaves out a stop with no time, one not shown and one not found, and keeps the numbers of the others", () => {
    const stops = [stop(1, at(1000)), stop(2, { time: null }), stop(3, at(2000, { shown: false })), stop(4, { found: false }), stop(5, at(3000))];
    const [tp] = timelineGeometry([item(IDA, "Path 1", stops)], WIN_MIN, SPAN, laneOf);
    expect(tp.points).toHaveLength(2);
    expect(tp.plates.map((p) => p.n)).toEqual([1, 5]);
  });

  it("stacks the plates of one record in two paths by slot, upward 18 px for each, in the order given", () => {
    const one = item(IDA, "Path 1", [stop(1, at(2000)), stop(2, at(3000))]);
    const two = item(IDB, "Path 2", [stop(1, at(2000)), stop(2, at(2500))]);
    const draft = item(DRAFT_ID, "Path 3", [stop(1, at(2000))], DRAFT_OPACITY);
    const [pa, pb, pd] = timelineGeometry([one, two, draft], WIN_MIN, SPAN, laneOf);
    expect(pa.plates.map((p) => [p.slot, p.offsetY])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(pb.plates.map((p) => [p.slot, p.offsetY])).toEqual([
      [1, -18],
      [0, 0],
    ]);
    expect([pd.plates[0].slot, pd.plates[0].offsetY, pd.op]).toEqual([2, -36, DRAFT_OPACITY]);
  });

  it("carries what a plate's words and press need: the stop, the path's name and size and its strength", () => {
    const stops = [stop(1, at(2000)), stop(2, at(3000))];
    const [tp] = timelineGeometry([item(IDA, "Path 1", stops, 0.35)], WIN_MIN, SPAN, laneOf);
    expect(tp.op).toBe(0.35);
    expect(tp.total).toBe(2);
    expect(tp.plates[0]).toMatchObject({ pathId: IDA, pathName: "Path 1", total: 2, op: 0.35, n: 1, stop: stops[0] });
    expect(new Set(tp.plates.map((p) => p.key)).size).toBe(2);
  });

  it("gives the line's x range, or null with no stop on the Timeline", () => {
    const [tp, empty] = timelineGeometry(
      [item(IDA, "Path 1", [stop(1, at(500)), stop(2, at(3000))]), item(IDB, "Path 2", [stop(1, { time: null })])],
      WIN_MIN,
      SPAN,
      laneOf,
    );
    expect(tp.xRange).toEqual({ min: -12.5, max: 50 });
    expect(empty.xRange).toBeNull();
    expect(empty.points).toEqual([]);
  });

  it("draws nothing before the window has a span", () => {
    const items = [item(IDA, "Path 1", [stop(1, at(2000)), stop(2, at(3000))])];
    expect(timelineGeometry(items, 1000, 0, laneOf)).toEqual([]);
    expect(timelineGeometry(items, 1000, -5, laneOf)).toEqual([]);
    expect(timelineGeometry([], 1000, 4000, laneOf)).toEqual([]);
  });
});

describe("gapDots and stopKeysOf", () => {
  const ticks = [
    { id: "rec-1", kind: "auth", pct: 10 },
    { id: "other-1", kind: "auth", pct: 30 },
    { id: "other-2", kind: "login", pct: 60 },
    { id: "rec-2", kind: "fraud", pct: 50 },
    { id: "other-3", kind: "login", pct: 95 },
    { id: "other-4", kind: "auth", pct: 5 },
  ];
  const keys = stopKeysOf(makePath({ stops: [{ kind: "auth", id: "rec-1" }, { kind: "auth", id: "rec-2" }] }));

  it("holds one canonical key for each stop of the path", () => {
    expect([...keys].sort()).toEqual(["auth:rec-1", "auth:rec-2"]);
    expect(stopKeysOf(makePath({ stops: [{ kind: "fraud", id: "x" }] })).has("auth:x")).toBe(true);
  });

  it("gives a point for each tick that is not one of the path's stops and lies between its first and last stop", () => {
    expect(gapDots(ticks, keys, laneOf, 10, 60)).toEqual([
      { x: 30, y: 20 },
      { x: 60, y: 80 },
    ]);
  });

  it("matches a tick of kind fraud to a stop saved as auth, and leaves out the ticks outside the range", () => {
    const dots = gapDots(ticks, keys, laneOf, 0, 100);
    expect(dots.map((d) => d.x).sort((a, b) => a - b)).toEqual([5, 30, 60, 95]);
    expect(gapDots(ticks, keys, laneOf, 70, 90)).toEqual([]);
  });

  it("includes a tick standing at an end of the range that is not a stop", () => {
    expect(gapDots([{ id: "other", kind: "auth", pct: 10 }], keys, laneOf, 10, 20)).toEqual([{ x: 10, y: 20 }]);
  });
});

describe("the Timeline line's casing and the plates' measures", () => {
  it("holds a casing wider than the dashed line, 3.5 px", () => {
    expect(TRACK_LINE.casingWidth).toBe(3.5);
    expect(TRACK_LINE.casingWidth).toBeGreaterThan(TRACK_LINE.width);
  });

  it("estimates a plate's width from the drawn parts: border, padding and the figures, the pill wider padded", () => {
    expect(timelinePlateWidth([1])).toBe(16);
    expect(timelinePlateWidth([12])).toBe(21);
    expect(timelinePlateWidth([1, 2])).toBe(39);
    expect(timelinePlateWidth([3, 4, 5, 6])).toBe(54);
    // Never under the circle's own 16 px.
    expect(timelinePlateWidth([])).toBe(TRACK_PLATE.size);
  });
});

/** One Timeline plate as `timelineGeometry` would give it, built by hand (x in percent, y in percent of the track). */
function tplate(n: number, x: number, o: { y?: number; offsetY?: number; pathId?: string } = {}): TimelinePlate {
  const { y = 25, offsetY = 0, pathId = IDA } = o;
  return { key: `${pathId}|${n}`, pathId, pathName: "Path 1", total: 4, op: 1, n, stop: stop(n), x, y, slot: 0, offsetY };
}
/** A group's box across, in px from the track's left: the right edge hangs `nudge` left of the first member's point and the box grows right by `grow`. */
const boxOf = (g: { x: number; grow: number; nums: number[] }, width: number) => {
  const right = (g.x * width) / 100 - TRACK_PLATE.nudge + g.grow;
  return { left: right - timelinePlateWidth(g.nums), right };
};

describe("joinTimelinePlates", () => {
  const T100 = { width: 100, height: 32 };

  it("joins nothing before the track is measured: one group for each plate, with the plate's own key, number and place", () => {
    const plates = [tplate(1, 0), tplate(2, 10), tplate(3, 20, { y: 75, offsetY: -18 })];
    for (const track of [{ width: 0, height: 32 }, { width: 100, height: 0 }]) {
      const groups = joinTimelinePlates(plates, track);
      expect(groups.map((g) => g.key)).toEqual(plates.map((p) => p.key));
      expect(groups.map((g) => g.nums)).toEqual([[1], [2], [3]]);
      expect(groups.map((g) => [g.x, g.y, g.offsetY, g.grow])).toEqual([
        [0, 25, 0, 0],
        [10, 25, 0, 0],
        [20, 75, -18, 0],
      ]);
      expect(groups.map((g) => g.stops)).toEqual(plates.map((p) => [p.stop]));
    }
  });

  it("joins four plates ten percent apart on a track 100 px wide into one, standing where plate 1 stands", () => {
    const plates = [tplate(1, 0), tplate(2, 10), tplate(3, 20), tplate(4, 30)];
    const groups = joinTimelinePlates(plates, T100);
    expect(groups).toHaveLength(1);
    const g = groups[0];
    expect(g.nums).toEqual([1, 2, 3, 4]);
    expect(g.stops.map((s) => s.n)).toEqual([1, 2, 3, 4]);
    expect(g.key).toBe(`${IDA}|1+2+3+4`);
    expect([g.pathId, g.pathName, g.total, g.op]).toEqual([IDA, "Path 1", 4, 1]);
    // The first member's place: a joined plate never stands further left than plate 1 does alone.
    expect([g.x, g.y, g.offsetY]).toEqual([0, 25, 0]);
    expect(boxOf(g, 100).left).toBe(-3 - timelinePlateWidth([1]));
  });

  it("keeps the four plates apart on a track 300 px wide", () => {
    const plates = [tplate(1, 0), tplate(2, 10), tplate(3, 20), tplate(4, 30)];
    const groups = joinTimelinePlates(plates, { width: 300, height: 32 });
    expect(groups.map((g) => g.nums)).toEqual([[1], [2], [3], [4]]);
    expect(groups.map((g) => g.key)).toEqual(plates.map((p) => p.key));
    expect(groups.every((g) => g.grow === 0)).toBe(true);
  });

  it("joins transitively: a plate that touches only a neighbour joins that neighbour's group", () => {
    // Boxes on a 100 px track are 16 px wide, right edge x - 3. A left 0, B left 15.5 (touches A), C left 21.5 (touches B, not A).
    const a = tplate(1, 19);
    const b = tplate(2, 34.5);
    const c = tplate(3, 40.5);
    expect(boxOf({ x: a.x, grow: 0, nums: [1] }, 100).left).toBe(0);
    expect(joinTimelinePlates([a, c], T100).map((g) => g.nums)).toEqual([[1], [3]]);
    expect(joinTimelinePlates([a, b, c], T100).map((g) => g.nums)).toEqual([[1, 2, 3]]);
  });

  it("joins again when a group that has grown to the right comes to touch another plate", () => {
    // A left 0, B left 10 (touches A). The group [1, 2] is 39 wide, so it reaches 39. C left 32: under the group, 6 from B alone.
    const a = tplate(1, 19);
    const b = tplate(2, 29);
    const c = tplate(3, 51);
    expect(boxOf({ x: c.x, grow: 0, nums: [3] }, 100)).toEqual({ left: 32, right: 48 });
    expect(joinTimelinePlates([b, c], T100).map((g) => g.nums)).toEqual([[2], [3]]);
    expect(joinTimelinePlates([a, b, c], T100).map((g) => g.nums)).toEqual([[1, 2, 3]]);
  });

  it("keeps two plates apart where their rings only touch, a gap of exactly 4 px, and joins them under it", () => {
    // Two plates of 16 px each: right edges 47 and 67, the second's left edge is 51.
    expect(joinTimelinePlates([tplate(1, 50), tplate(2, 70)], T100).map((g) => g.nums)).toEqual([[1], [2]]);
    expect(joinTimelinePlates([tplate(1, 50), tplate(2, 69.9)], T100).map((g) => g.nums)).toEqual([[1, 2]]);
  });

  it("measures the vertical gap too: equal x on lanes 20 and 80 percent stay apart on a 40 px track and join on a 32 px one", () => {
    const plates = [tplate(1, 50, { y: 20 }), tplate(2, 50, { y: 80 })];
    expect(joinTimelinePlates(plates, { width: 100, height: 40 }).map((g) => g.nums)).toEqual([[1], [2]]);
    expect(joinTimelinePlates(plates, { width: 100, height: 32 }).map((g) => g.nums)).toEqual([[1, 2]]);
  });

  it("joins two stops on lanes 18 px apart, where the ring of one circle lies over the other", () => {
    // 16 px circles 18 px down from each other leave 2 px: less than the two rings of 2 px.
    const plates = (below: number) => [tplate(1, 50, { y: 30 }), tplate(2, 51, { y: 30 + (below / 32) * 100 })];
    expect(joinTimelinePlates(plates(18), { width: 100, height: 32 }).map((g) => g.nums)).toEqual([[1, 2]]);
    expect(joinTimelinePlates(plates(21), { width: 100, height: 32 }).map((g) => g.nums)).toEqual([[1], [2]]);
  });

  it("sorts the members by x, then by number, after every merge, whatever order the plates came in", () => {
    // Plates given out of order, and two at equal x: the numbers still read ascending.
    const plates = [tplate(3, 50), tplate(1, 50), tplate(2, 52)];
    const [g, ...rest] = joinTimelinePlates(plates, T100);
    expect(rest).toEqual([]);
    expect(g.nums).toEqual([1, 2, 3]);
    expect(g.stops.map((s) => s.n)).toEqual([1, 2, 3]);
    // The first member is the leftmost, and on equal x the lowest number: plate 1.
    expect(g.x).toBe(50);
    expect(g.key).toBe(`${IDA}|1+2+3`);
  });

  it("joins four plates in two pairs into two pills, [1, 2] and [3, 4], 6.4 px apart", () => {
    // Right edges of the plates on a track 400 px wide: 181.27, 183.09, 226.67 and 228.51 (x = (right + 3) / 4).
    const W = 400;
    const at = (right: number) => ((right + TRACK_PLATE.nudge) * 100) / W;
    const plates = [tplate(1, at(181.27)), tplate(2, at(183.09)), tplate(3, at(226.67)), tplate(4, at(228.51))];
    const groups = joinTimelinePlates(plates, { width: W, height: 32 });
    expect(groups.map((g) => g.nums)).toEqual([[1, 2], [3, 4]]);
    const [one, two] = groups.map((g) => boxOf(g, W));
    // Each pill keeps the left edge its first circle has alone and grows right.
    expect(one.left).toBeCloseTo(181.27 - 16, 6);
    expect(one.right).toBeCloseTo(165.27 + 39, 6);
    expect(two.left).toBeCloseTo(226.67 - 16, 6);
    expect(two.right).toBeCloseTo(210.67 + 39, 6);
    expect(two.left - one.right).toBeCloseTo(6.4, 6);
    expect(groups.map((g) => g.grow)).toEqual([23, 23]);
  });

  it("at the end of the track, where the clock's tab lies over the top lane, a plate hangs under its dot and stays inside the track", () => {
    const W = 900;
    const at = (y: number) => joinTimelinePlates([tplate(1, 50, { y }), tplate(4, 98, { y }), tplate(5, 98.5, { y }), tplate(6, 99, { y })], { width: W, height: 32 });
    const [one, last] = at(25);
    expect([one.nums, one.below]).toEqual([[1], false]);
    expect([last.nums, last.below]).toEqual([[4, 5, 6], true]);
    // Without the end it would grow 38 px, 17 of them past it.
    expect([last.grow, boxOf(last, W).right]).toEqual([21, W]);
    // A plate on a lower lane reaches no tab, and the tab reaches 165 px back from the end, to 735 px here.
    expect(at(80).map((g) => g.below)).toEqual([false, false]);
    const below = (right: number) => joinTimelinePlates([tplate(1, ((right + TRACK_PLATE.nudge) * 100) / W)], { width: W, height: 32 })[0].below;
    expect([below(734), below(736)]).toEqual([false, true]);
  });

  it("never joins plates of different paths in the one call's result: it takes one path's plates", () => {
    // The function joins what it is given; the caller gives one path at a time. Two paths at one place stay in two calls.
    const first = joinTimelinePlates([tplate(1, 50, { pathId: IDA }), tplate(2, 50, { pathId: IDA })], T100);
    const second = joinTimelinePlates([tplate(1, 50, { pathId: IDB })], T100);
    expect(first.map((g) => g.pathId)).toEqual([IDA]);
    expect(second.map((g) => g.pathId)).toEqual([IDB]);
  });
});
