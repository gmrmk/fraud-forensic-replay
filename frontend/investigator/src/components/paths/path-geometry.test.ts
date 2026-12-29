/**
 * The pure geometry of the investigator's paths: which paths are drawn and how strongly, and the globe's
 * line (the circles are disc-rows.test.ts, the Timeline's half track-geometry.test.ts). Stops are built by hand as the model's
 * `PathStopView` (no store, no lookup, no map). Coordinates are asymmetric on purpose (longitude and
 * latitude differ everywhere), so a swapped pair fails a test.
 */
import { describe, expect, it } from "vitest";
import { haversineMiles } from "../../lib/entities";
import { greatCircleDensify } from "../../lib/geo";
import type { PathStopView } from "../../lib/marks/select";
import { makePath as path } from "../../lib/notes/test-fixtures";
import {
  aheadKey,
  AHEAD_OPACITY,
  DRAFT_ID,
  DRAFT_OPACITY,
  LONG_JUMP_MILES,
  UNCHOSEN_OPACITY,
  drawnPaths,
  globeLine,
  isAhead,
  lineFeatures as featuresAt,
  type DrawnPath,
  type LineFeature,
} from "./path-geometry";
import { HOUSTON, IDA, IDB, item, stop } from "./test-support";

const KATY = { lng: -95.82, lat: 29.79 };
const DALLAS = { lng: -96.8, lat: 32.78 };
const OKC = { lng: -97.52, lat: 35.47 };
const LA = { lng: -118.24, lat: 34.05 };
const KC = { lng: -94.58, lat: 39.1 };

describe("drawnPaths with a picked path", () => {
  const p1 = path({ id: "p-1", seq: 1 });
  const p2 = path({ id: "p-2", seq: 2 });
  const data = path({ id: "data:auth:x", seq: 0 });
  const draft = { name: "Draft", stops: [{ kind: "auth", id: "a" }] };
  const seen = (d: DrawnPath[]) => d.map((x) => [x.path.id, x.op]);

  it("draws a path of the data after the saved ones, at full, and dims them", () => {
    const out = drawnPaths([p1, p2], [], null, null, "card-fraud", { picked: data, resting: false });
    expect(seen(out)).toEqual([["p-1", UNCHOSEN_OPACITY], ["p-2", UNCHOSEN_OPACITY], ["data:auth:x", 1]]);
    expect(out[2].path).toBe(data);
  });

  it("draws a picked saved path once, in its place", () => {
    const out = drawnPaths([p1, p2], [], null, null, "card-fraud", { picked: p2, resting: false });
    expect(seen(out)).toEqual([["p-1", UNCHOSEN_OPACITY], ["p-2", 1]]);
  });

  it("lets the row under the pointer go before the picked path", () => {
    const out = drawnPaths([p1, p2], [], null, "p-1", "card-fraud", { picked: p2, resting: false });
    expect(seen(out)).toEqual([["p-1", 1], ["p-2", UNCHOSEN_OPACITY]]);
  });

  it("marks every saved path beside the lit one as unlit, never the lit one or the draft", () => {
    const unlit = (d: DrawnPath[]) => d.map((x) => [x.path.id, x.unlit === true]);
    expect(unlit(drawnPaths([p1, p2], [], draft, null, "card-fraud", { picked: data, resting: false }))).toEqual([
      ["p-1", true], ["p-2", true], ["data:auth:x", false], [DRAFT_ID, false],
    ]);
    expect(unlit(drawnPaths([p1, p2], [], null, "p-1", "card-fraud"))).toEqual([["p-1", false], ["p-2", true]]);
    expect(unlit(drawnPaths([p1, p2], [], draft, null, "card-fraud")).some(([, off]) => off)).toBe(false);
  });

  it("draws no saved or picked path while resting, and the draft all the same", () => {
    const out = drawnPaths([p1, p2], [], draft, null, "card-fraud", { picked: data, resting: true });
    expect(seen(out)).toEqual([[DRAFT_ID, DRAFT_OPACITY]]);
    expect(drawnPaths([p1], [], null, null, "card-fraud", { picked: null, resting: true })).toEqual([]);
  });

  it("is as before with nothing picked and not resting", () => {
    const args = [[p1, p2], [p2.id], draft, null, "card-fraud"] as const;
    expect(drawnPaths(...args, { picked: null, resting: false })).toEqual(drawnPaths(...args));
  });
});

describe("drawnPaths", () => {
  const p1 = path({ id: "path-1".padEnd(37, "0"), seq: 1, name: "Path 1" });
  const p2 = path({ id: "path-2".padEnd(37, "0"), seq: 2, name: "Path 2" });
  const p3 = path({ id: "path-3".padEnd(37, "0"), seq: 3, name: "Path 3" });
  const ids = (d: DrawnPath[]) => d.map((x) => x.path.id);

  it("keeps the saved paths in the order given, each at full strength, with nothing chosen", () => {
    const out = drawnPaths([p1, p2, p3], [], null, null, "card-fraud");
    expect(ids(out)).toEqual([p1.id, p2.id, p3.id]);
    expect(out.map((x) => x.op)).toEqual([1, 1, 1]);
  });

  it("drops every hidden id", () => {
    expect(ids(drawnPaths([p1, p2, p3], [p2.id], null, null, "card-fraud"))).toEqual([p1.id, p3.id]);
    expect(drawnPaths([p1], [p1.id], null, null, "card-fraud")).toEqual([]);
  });

  it("draws the chosen path at full and every other saved path at 0.35", () => {
    const out = drawnPaths([p1, p2, p3], [], null, p2.id, "card-fraud");
    expect(out.map((x) => x.op)).toEqual([UNCHOSEN_OPACITY, 1, UNCHOSEN_OPACITY]);
    expect(UNCHOSEN_OPACITY).toBe(0.35);
  });

  it("dims the others even when the chosen path is hidden, and a chosen id no path holds dims all", () => {
    expect(drawnPaths([p1, p2], [p2.id], null, p2.id, "card-fraud").map((x) => x.op)).toEqual([UNCHOSEN_OPACITY]);
    expect(drawnPaths([p1], [], null, "path-gone", "card-fraud").map((x) => x.op)).toEqual([UNCHOSEN_OPACITY]);
  });

  it("appends the draft last, as a path with id draft and seq 0, at 0.6, when it holds a stop", () => {
    const draft = { name: "Path 4", stops: [{ kind: "auth", id: "tx-1" }] };
    const out = drawnPaths([p1, p2], [], draft, null, "card-fraud");
    expect(ids(out)).toEqual([p1.id, p2.id, DRAFT_ID]);
    const last = out[2];
    expect(last.op).toBe(DRAFT_OPACITY);
    expect(DRAFT_OPACITY).toBe(0.6);
    expect(last.path).toEqual({ id: "draft", scenario: "card-fraud", seq: 0, name: "Path 4", stops: draft.stops });
  });

  it("leaves the draft out with no stop, and keeps it at 0.6 whatever is chosen", () => {
    expect(drawnPaths([p1], [], { name: "Path 2", stops: [] }, null, "card-fraud")).toHaveLength(1);
    const draft = { name: "Path 2", stops: [{ kind: "auth", id: "tx-1" }] };
    const out = drawnPaths([p1], [], draft, p1.id, "card-fraud");
    expect(out.map((x) => x.op)).toEqual([1, DRAFT_OPACITY]);
  });

  it("does not share the draft's stops array with the drawn path", () => {
    const stops = [{ kind: "auth", id: "tx-1" }];
    const out = drawnPaths([], [], { name: "Path 1", stops }, null, "card-fraud");
    stops.push({ kind: "auth", id: "tx-2" });
    expect(out[0].path.stops).toHaveLength(1);
  });
});

describe("globeLine", () => {
  const pt = (c: { lng: number; lat: number }): [number, number] => [c.lng, c.lat];

  it("takes only the stops on the globe, in the stops' order: 1, 3, 4 when stop 2 has no place", () => {
    const stops = [stop(1, { at: HOUSTON }), stop(2, { at: null }), stop(3, { at: KATY }), stop(4, { at: DALLAS })];
    expect(globeLine(stops)).toEqual([pt(HOUSTON), pt(KATY), pt(DALLAS)]);
  });

  it("skips a stop that is not shown, or not found, exactly as it skips one with no place", () => {
    const stops = [stop(1, { at: HOUSTON }), stop(2, { at: OKC, shown: false }), stop(3, { at: DALLAS })];
    expect(globeLine(stops)).toEqual([pt(HOUSTON), pt(DALLAS)]);
    expect(globeLine([stop(1, { at: HOUSTON }), stop(2, { found: false }), stop(3, { at: DALLAS })])).toEqual([pt(HOUSTON), pt(DALLAS)]);
  });

  it("follows the order given, not the numbers' order", () => {
    const stops = [stop(1, { at: DALLAS }), stop(2, { at: HOUSTON })];
    expect(globeLine(stops)).toEqual([pt(DALLAS), pt(HOUSTON)]);
  });

  it("draws a gap under 500 miles as one straight step", () => {
    const miles = haversineMiles([HOUSTON.lat, HOUSTON.lng], [OKC.lat, OKC.lng]);
    expect(miles).toBeGreaterThan(300);
    expect(miles).toBeLessThan(LONG_JUMP_MILES);
    expect(globeLine([stop(1, { at: HOUSTON }), stop(2, { at: OKC })])).toEqual([pt(HOUSTON), pt(OKC)]);
  });

  it("densifies a gap of 500 miles or more along the great circle, max(8, round(miles / 1000 * 20)) points between", () => {
    const miles = haversineMiles([HOUSTON.lat, HOUSTON.lng], [LA.lat, LA.lng]);
    expect(miles).toBeGreaterThanOrEqual(LONG_JUMP_MILES);
    const inner = Math.max(8, Math.round((miles / 1000) * 20));
    const line = globeLine([stop(1, { at: HOUSTON }), stop(2, { at: LA })]);
    expect(line).toEqual(greatCircleDensify(pt(HOUSTON), pt(LA), inner));
    expect(line).toHaveLength(inner + 2);
  });

  it("densifies the shortest long gap too (about 640 miles); the floor of 8 never binds above 400 miles, so it is a safeguard only", () => {
    const miles = haversineMiles([HOUSTON.lat, HOUSTON.lng], [KC.lat, KC.lng]);
    expect(miles).toBeGreaterThanOrEqual(LONG_JUMP_MILES);
    const line = globeLine([stop(1, { at: HOUSTON }), stop(2, { at: KC })]);
    expect(line).toEqual(greatCircleDensify(pt(HOUSTON), pt(KC), Math.round((miles / 1000) * 20)));
  });

  it("runs through a stop a few streets away, and adds no second point for two stops at one place", () => {
    const near = { lng: HOUSTON.lng + 0.0005, lat: HOUSTON.lat + 0.0003 };
    expect(haversineMiles([HOUSTON.lat, HOUSTON.lng], [near.lat, near.lng])).toBeLessThan(0.05);
    expect(globeLine([stop(1, { at: HOUSTON }), stop(2, { at: near }), stop(3, { at: KATY })])).toEqual([pt(HOUSTON), pt(near), pt(KATY)]);
    expect(globeLine([stop(1, { at: HOUSTON }), stop(2, { at: { ...HOUSTON } }), stop(3, { at: KATY })])).toEqual([pt(HOUSTON), pt(KATY)]);
    expect(globeLine([stop(1, { at: HOUSTON }), stop(2, { at: { ...HOUSTON } })])).toEqual([pt(HOUSTON)]);
  });

  it("measures a gap from the last stop that is on the globe, across a skipped one", () => {
    const stops = [stop(1, { at: HOUSTON }), stop(2, { at: null }), stop(3, { at: LA })];
    expect(globeLine(stops)).toEqual(globeLine([stop(1, { at: HOUSTON }), stop(2, { at: LA })]));
  });

  it("gives one point for one stop on the globe, and none for none", () => {
    expect(globeLine([stop(1, { at: HOUSTON }), stop(2, { at: null })])).toEqual([pt(HOUSTON)]);
    expect(globeLine([stop(1, { at: null }), stop(2, { shown: false })])).toEqual([]);
    expect(globeLine([])).toEqual([]);
  });

  it("holds the thresholds of the data's path, as constants", () => {
    expect(LONG_JUMP_MILES).toBe(500);
    expect(AHEAD_OPACITY).toBe(0.45);
  });
});

describe("isAhead", () => {
  it("is true for a stop strictly later than the playhead, and only once the bounds are loaded", () => {
    expect(isAhead(stop(1, { time: 2001 }), 2000, true)).toBe(true);
    expect(isAhead(stop(1, { time: 2000 }), 2000, true)).toBe(false);
    expect(isAhead(stop(1, { time: 2001 }), 2000, false)).toBe(false);
    expect(isAhead(stop(1, { time: null }), 0, true)).toBe(false);
    expect(isAhead(stop(1, { found: false }), 0, true)).toBe(false);
  });
});

describe("lineFeatures", () => {
  const lineFeatures = (items: Parameters<typeof featuresAt>[0]) => featuresAt(items, 0, false);
  const stops = [stop(1, { at: HOUSTON }), stop(2, { at: null }), stop(3, { at: KATY }), stop(4, { at: DALLAS })];

  it("gives one run feature for each path with two points or more, for the casing", () => {
    const features = lineFeatures([item(IDA, "Path 1", stops, 0.35)]);
    const runs = features.filter((f) => f.properties.role === "run");
    expect(runs).toHaveLength(1);
    expect(runs[0].geometry.coordinates).toEqual(globeLine(stops));
    expect(runs[0].properties).toEqual({ role: "run", pathId: IDA, op: 0.35 });
  });

  it("gives one seg feature for each stretch between two stops on the globe, named by the stops it joins", () => {
    const segs = lineFeatures([item(IDA, "Path 1", stops)]).filter((f) => f.properties.role === "seg");
    expect(segs.map((f) => f.properties)).toEqual([
      { role: "seg", pathId: IDA, from: 1, to: 3, later: false, op: 1 },
      { role: "seg", pathId: IDA, from: 3, to: 4, later: false, op: 1 },
    ]);
    expect(segs[0].geometry.coordinates).toEqual([
      [HOUSTON.lng, HOUSTON.lat],
      [KATY.lng, KATY.lat],
    ]);
  });

  it("follows the great circle in a seg across a long gap, the same points as the run", () => {
    const pair = [stop(1, { at: HOUSTON }), stop(2, { at: LA })];
    const features = lineFeatures([item(IDA, "Path 1", pair)]);
    const run = features.find((f) => f.properties.role === "run");
    const seg = features.find((f) => f.properties.role === "seg");
    expect(seg?.geometry.coordinates).toEqual(run?.geometry.coordinates);
    expect(run?.geometry.coordinates.length).toBeGreaterThan(20);
  });

  it("a stretch is later when the stop at its end has not happened: it is whole once the clock stands at that stop", () => {
    const later = (playhead: number, windowed = true) =>
      featuresAt([item(IDA, "Path 1", stops)], playhead, windowed).flatMap((f) => (f.properties.role === "seg" ? [f.properties.later] : []));
    expect(later(1000)).toEqual([true, true]);
    expect(later(2999)).toEqual([true, true]);
    expect(later(3000)).toEqual([false, true]);
    expect(later(4000)).toEqual([false, false]);
    expect(later(0, false)).toEqual([false, false]);
    // A stop without a time has no later of its own.
    const untimed = featuresAt([item(IDA, "Path 1", [stop(1, { at: HOUSTON }), stop(2, { at: DALLAS, time: null })])], 0, true);
    expect(untimed[1].properties).toMatchObject({ role: "seg", later: false });
  });

  it("makes no feature of fewer than two points: one stop on the globe, or two at one place", () => {
    expect(lineFeatures([item(IDA, "Path 1", [stop(1, { at: HOUSTON }), stop(2, { at: null })])])).toEqual([]);
    expect(lineFeatures([item(IDA, "Path 1", [stop(1, { at: HOUSTON }), stop(2, { at: { ...HOUSTON } })])])).toEqual([]);
  });

  it("two stops at one place have no seg between them, and the run stays whole", () => {
    const features = lineFeatures([item(IDA, "Path 1", [stop(1, { at: HOUSTON }), stop(2, { at: { ...HOUSTON } }), stop(3, { at: DALLAS })])]);
    expect(features.filter((f) => f.properties.role === "run")).toHaveLength(1);
    expect(features.filter((f) => f.properties.role === "seg").map((f) => f.properties)).toEqual([
      { role: "seg", pathId: IDA, from: 2, to: 3, later: false, op: 1 },
    ]);
  });

  it("gives an unlit path's features at full strength, marked, and under those of the lit paths", () => {
    const pair = [stop(1, { at: HOUSTON }), stop(2, { at: DALLAS })];
    const features = lineFeatures([item(IDA, "Path 1", pair), { ...item(IDB, "Path 2", pair, 0.35), unlit: true }]);
    expect(features.map((f) => [f.properties.pathId, f.properties.role, f.properties.op, f.properties.unlit])).toEqual([
      [IDB, "run", 1, true], [IDB, "seg", 1, true], [IDA, "run", 1, undefined], [IDA, "seg", 1, undefined],
    ]);
  });

  it("keeps the paths apart, each with its own run, in the order given", () => {
    const a = item(IDA, "Path 1", [stop(1, { at: HOUSTON }), stop(2, { at: DALLAS })]);
    const b = item(IDB, "Path 2", [stop(1, { at: KATY }), stop(2, { at: OKC })], 0.6);
    const runs = lineFeatures([a, b]).filter((f) => f.properties.role === "run");
    expect(runs.map((f) => [f.properties.pathId, f.properties.op])).toEqual([
      [IDA, 1],
      [IDB, 0.6],
    ]);
  });
});

// Places on either side of the 180 line. Singapore to Portland is 8,135 miles, so its line is densified;
// Suva to Nuku'alofa is 462 miles, one straight step that is never densified.
const SINGAPORE = { lng: 103.8198, lat: 1.3521 };
const PORTLAND = { lng: -122.6784, lat: 45.5152 };
const SUVA = { lng: 178.4419, lat: -18.1416 };
const NUKUALOFA = { lng: -175.2018, lat: -21.1394 };

describe("lineFeatures across the 180 line", () => {
  type At = { lng: number; lat: number };
  const stopsAt = (...places: At[]): PathStopView[] => places.map((at, i) => stop(i + 1, { at }));
  const featuresOf = (...places: At[]): LineFeature[] => featuresAt([item(IDA, "Path 1", stopsAt(...places))], 0, false);
  /** The lines a feature holds: one for a LineString, each piece of a MultiLineString. */
  const piecesOf = (f: LineFeature): number[][][] => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates);
  /** The largest difference of longitude between two neighbouring points of one piece. */
  const widestStep = (f: LineFeature): number =>
    Math.max(0, ...piecesOf(f).flatMap((piece) => piece.slice(1).map((p, i) => Math.abs(p[0] - piece[i][0]))));
  /** Web Mercator's y: the map's own vertical scale. */
  const mercatorY = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

  it("cuts Singapore to Portland at the 180 line: the run and the seg are two pieces each, and no piece joins the two sides", () => {
    const features = featuresOf(SINGAPORE, PORTLAND);
    expect(features.map((f) => f.properties.role)).toEqual(["run", "seg"]);
    for (const f of features) {
      expect(widestStep(f), f.properties.role).toBeLessThan(180);
      expect(f.geometry.type, f.properties.role).toBe("MultiLineString");
      const [first, second, ...rest] = piecesOf(f);
      expect(rest).toEqual([]);
      const end = first[first.length - 1];
      expect([end[0], second[0][0]]).toEqual([180, -180]);
      expect(second[0][1]).toBe(end[1]);
      expect(end[1]).toBeCloseTo(54.2745, 4);
      // The points are the builder's own, with the two points on the 180 line added.
      expect([...first.slice(0, -1), ...second.slice(1)]).toEqual(globeLine(stopsAt(SINGAPORE, PORTLAND)));
    }
  });

  it("cuts the other way too: Portland to Singapore leaves at -180 and comes in at 180, at the same latitude", () => {
    for (const f of featuresOf(PORTLAND, SINGAPORE)) {
      expect(widestStep(f), f.properties.role).toBeLessThan(180);
      const [first, second, ...rest] = piecesOf(f);
      expect(rest).toEqual([]);
      const end = first[first.length - 1];
      expect([end[0], second[0][0]]).toEqual([-180, 180]);
      expect(second[0][1]).toBe(end[1]);
      expect(end[1]).toBeCloseTo(54.2745, 4);
      expect([...first.slice(0, -1), ...second.slice(1)]).toEqual(globeLine(stopsAt(PORTLAND, SINGAPORE)));
    }
  });

  it("cuts a hop under 500 miles too, which is never densified, and keeps the two pieces one straight line on the map's scale", () => {
    const stops = stopsAt(SUVA, NUKUALOFA);
    expect(haversineMiles([SUVA.lat, SUVA.lng], [NUKUALOFA.lat, NUKUALOFA.lng])).toBeLessThan(LONG_JUMP_MILES);
    expect(globeLine(stops)).toEqual([
      [SUVA.lng, SUVA.lat],
      [NUKUALOFA.lng, NUKUALOFA.lat],
    ]);
    for (const f of featuresAt([item(IDA, "Path 1", stops)], 0, false)) {
      expect(widestStep(f), f.properties.role).toBeLessThan(180);
      const [first, second, ...rest] = piecesOf(f);
      expect(rest).toEqual([]);
      const lat = first[1][1];
      expect(first).toEqual([
        [SUVA.lng, SUVA.lat],
        [180, lat],
      ]);
      expect(second).toEqual([
        [-180, lat],
        [NUKUALOFA.lng, NUKUALOFA.lat],
      ]);
      // On the map's scale, not straight between the two latitudes (that would be -18.876441).
      expect(lat).toBeCloseTo(-18.881565, 5);
      const slopeBefore = (mercatorY(lat) - mercatorY(SUVA.lat)) / (180 - SUVA.lng);
      const slopeAfter = (mercatorY(NUKUALOFA.lat) - mercatorY(lat)) / (NUKUALOFA.lng + 180);
      expect(slopeAfter).toBeCloseTo(slopeBefore, 12);
    }
  });

  it("cuts at every crossing: Singapore, Portland, Singapore gives the run three pieces and each seg two", () => {
    const features = featuresOf(SINGAPORE, PORTLAND, SINGAPORE);
    expect(features.map((f) => [f.properties.role, piecesOf(f).length])).toEqual([
      ["run", 3],
      ["seg", 2],
      ["seg", 2],
    ]);
    for (const f of features) expect(widestStep(f), f.properties.role).toBeLessThan(180);
  });

  it("gives the map numbers only when two stops stand on the 180 line itself, written 180 and -180", () => {
    for (const f of featuresOf({ lng: 180, lat: 10 }, { lng: -180, lat: 12 })) {
      expect(widestStep(f), f.properties.role).toBeLessThan(180);
      const points = piecesOf(f).flat();
      expect(points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).toBe(true);
      expect(points[points.length - 1]).toEqual([-180, 12]);
    }
  });

  it("leaves a path that does not cross as it is: each feature one LineString, the run holding the builder's points", () => {
    const far = [stop(1, { at: HOUSTON }), stop(2, { at: LA })];
    const near = [stop(1, { at: HOUSTON }), stop(2, { at: KATY }), stop(3, { at: DALLAS })];
    for (const stops of [far, near]) {
      const features = featuresAt([item(IDA, "Path 1", stops)], 0, false);
      expect(features.map((f) => f.geometry.type)).toEqual(features.map(() => "LineString"));
      expect(features.find((f) => f.properties.role === "run")?.geometry.coordinates).toEqual(globeLine(stops));
    }
  });
});

describe("aheadKey", () => {
  const stops = [stop(1, { time: 1000 }), stop(2, { time: 2000 }), stop(3, { time: null }), stop(4, { time: 3000 }), stop(5, { found: false })];

  it("holds one character for each stop with a time: 1 after the playhead, 0 at or before it", () => {
    expect(aheadKey(stops, 1500, true)).toBe("011");
    expect(aheadKey(stops, 2000, true)).toBe("001");
    expect(aheadKey(stops, 0, true)).toBe("111");
    expect(aheadKey(stops, 5000, true)).toBe("000");
  });

  it("is the same between two crossings and changes when the playhead crosses a stop's time", () => {
    expect(aheadKey(stops, 1100, true)).toBe(aheadKey(stops, 1900, true));
    expect(aheadKey(stops, 1999, true)).not.toBe(aheadKey(stops, 2000, true));
    expect(aheadKey(stops, 999, true)).not.toBe(aheadKey(stops, 1000, true));
  });

  it("is all 0 before the playhead's bounds load", () => {
    expect(aheadKey(stops, 0, false)).toBe("000");
  });

  it("is empty for stops with no time", () => {
    expect(aheadKey([stop(1, { time: null })], 0, true)).toBe("");
    expect(aheadKey([], 0, true)).toBe("");
  });
});
