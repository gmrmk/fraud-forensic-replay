/**
 * Where the circles of the investigator's paths stand on the globe: the rows, their order and side, the button of a
 * long row, and rows that would touch. The projection is a plain scale, so every place on the screen can be read off.
 */
import { describe, expect, it } from "vitest";
import { recordKey } from "../../lib/marks/types";
import { dropUnder, openMap, pointsOf, rowBox, rowsOf, touch, type Box, type Project, type Room, type Row } from "./disc-rows";
import type { DrawnStops } from "./path-geometry";
import { IDA, IDB, item, stop } from "./test-support";

/** Degrees to px round the middle of a wide window; a place east of `edge` lies behind the globe. */
const at = (scale: number, edge = Infinity): Project => ([lng, lat]) => ({ x: 700 + lng * scale, y: 400 - lat * scale, far: lng > edge });
const place = (lng: number, lat = 0) => ({ at: { lng, lat } });
const path = (stops: ReturnType<typeof stop>[], id = IDA): DrawnStops => item(id, "Path 1", stops);
const keyOf = (n: number, id = IDA): string => `${id}|${recordKey(stop(n).record)}`;
/** Each circle as [number, x, y] on the screen, by its number. */
const seen = (row: Row, p: Project): number[][] => {
  const a = p([row.at.lng, row.at.lat]);
  return row.discs.map((d) => [d.stop.n, a.x + d.dx, a.y + d.dy]);
};
const same = (n: number, from = 1, lng = 0) => Array.from({ length: n }, (_, i) => stop(from + i, place(lng)));

describe("the order and the side of a row", () => {
  const P = at(10);

  it("the stop whose line leaves to the right keeps the point, and the row grows to the left, 26 px a step", () => {
    const [row, next] = rowsOf([path([...same(3), stop(4, place(40, -5))])], P);
    expect(seen(row, P)).toEqual([[1, 648, 400], [2, 674, 400], [3, 700, 400]]);
    expect(seen(next, P)).toEqual([[4, 1100, 450]]);
  });

  it("the stop a line comes to from the left keeps the point, and the row grows to the right", () => {
    const [, row] = rowsOf([path([stop(1, place(-40)), ...same(3, 2)])], P);
    expect(seen(row, P)).toEqual([[2, 700, 400], [3, 726, 400], [4, 752, 400]]);
  });

  it("the last stop keeps the point when its line leaves to the left, so the row counts down away from the line", () => {
    const [row] = rowsOf([path([...same(3), stop(4, place(-40))])], P);
    expect(seen(row, P)).toEqual([[1, 752, 400], [2, 726, 400], [3, 700, 400]]);
  });

  it("of two stops with a line to another place, the one from which the numbers run up to the right keeps the point", () => {
    // 2 is reached from the left and 3 leaves to the left: from 2 the row reads 2, 3.
    const rows = rowsOf([path([stop(1, place(-40)), ...same(2, 2), stop(4, place(-60, 9))])], P);
    expect(seen(rows[1], P)).toEqual([[2, 700, 400], [3, 726, 400]]);
  });

  it("reads the way a line leaves a little along it, when the place it goes to lies behind the globe", () => {
    // Along the great circle the line goes right; the far place itself would be drawn at the left.
    const behind: Project = ([lng, lat]) => ({ x: lng > 60 ? 100 : 700 + lng * 10, y: 400 - lat * 10, far: lng > 60 });
    const [row] = rowsOf([path([...same(2), stop(3, place(120))])], behind);
    expect(seen(row, behind)).toEqual([[1, 674, 400], [2, 700, 400]]);
  });

  it("each circle knows on which side the stop before it stands, for the link", () => {
    const [row] = rowsOf([path([...same(3), stop(4, place(40))])], P);
    expect(row.discs.map((d) => d.link)).toEqual([0, -1, -1]);
    const [back] = rowsOf([path([...same(3), stop(4, place(-40))])], P);
    expect(back.discs.map((d) => d.link)).toEqual([0, 1, 1]);
    // 1 and 3 stand at one place and 2 elsewhere: no line runs from 1 to 3.
    const [apart] = rowsOf([path([stop(1, place(0)), stop(2, place(40)), stop(3, place(0))])], P);
    expect(apart.discs.map((d) => [d.stop.n, d.link])).toEqual([[1, 0], [3, 0]]);
  });
});

describe("which stops share a row", () => {
  it("two circles that only touch stand each on its own dot, and two that lie on one another share a row", () => {
    const pair = [path([stop(1, place(0)), stop(2, place(1))])];
    expect(rowsOf(pair, at(23))).toHaveLength(2);
    expect(rowsOf(pair, at(23)).every((r) => r.discs[0].dx === 0 && r.discs[0].dy === 0)).toBe(true);
    expect(rowsOf(pair, at(21))).toHaveLength(1);
  });

  it("a stop just off the end of a row joins it; the same stop beside a single circle does not", () => {
    // Three cities as they lie on the whole globe: 13 px, then 35 px.
    const three = [path([stop(1, place(0)), stop(2, place(1, -0.8)), stop(3, place(4.4)), stop(4, place(40, -9))])];
    const rows = rowsOf(three, at(10));
    expect(rows.map((r) => r.discs.map((d) => d.stop.n))).toEqual([[1, 2, 3], [4]]);
    expect(seen(rows[0], at(10))).toEqual([[1, 692, 400], [2, 718, 400], [3, 744, 400]]);
    // Closer in they come apart, each onto its own dot.
    expect(rowsOf(three, at(60)).map((r) => [r.discs.length, r.discs[0].dx, r.discs[0].dy])).toEqual([[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]]);
  });

  it("a stop within reach of two circles shares the row of the nearer one", () => {
    // 2 and 3 stand 24 px apart. 4 to 6 lie 19 px from 2 and 5 px from 3, so the row runs from 3 and not from 2.
    const near = [path([stop(1, place(4, 8)), stop(2, place(0)), stop(3, place(-2, -1.4)), ...same(3, 4, -1.9)])];
    const P = at(10);
    expect(rowsOf(near, P).map((r) => r.discs.map((d) => d.stop.n))).toEqual([[1], [2], [3, 4, 5, 6]]);
  });

  it("a stop without a place, or not shown, has no circle", () => {
    const rows = rowsOf([path([stop(1, place(0)), stop(2, { at: null }), stop(3, { ...place(9), shown: false })])], at(10));
    expect(rows.flatMap((r) => r.discs.map((d) => d.stop.n))).toEqual([1]);
  });

  it("stops behind the globe make rows of their own and share none with the near side", () => {
    const rows = rowsOf([path([stop(1, place(0)), stop(2, place(1)), stop(3, place(1))])], at(10, 0.5));
    expect(rows.map((r) => [r.far, r.discs.map((d) => d.stop.n)])).toEqual([[false, [1]], [true, [2, 3]]]);
  });
});

describe("a long row", () => {
  const P = at(10);

  it("four stand in full; of seven it shows three and a button for the others", () => {
    expect(rowsOf([path(same(4))], P)[0].more).toBeNull();
    const [row] = rowsOf([path(same(7))], P);
    expect(row.discs.map((d) => [d.stop.n, d.dx])).toEqual([[1, 0], [2, 26], [3, 52]]);
    expect(row.more).toMatchObject({ dx: 78, dy: 0, side: 1 });
    expect(row.more?.stops.map((s) => s.n)).toEqual([4, 5, 6, 7]);
    expect(row.open).toBe(false);
  });

  it("the stop whose line leaves is among the three, and the button stands at the far end", () => {
    const [row] = rowsOf([path([...same(7), stop(8, place(40))])], P);
    expect(row.discs.map((d) => [d.stop.n, d.dx])).toEqual([[5, -52], [6, -26], [7, 0]]);
    expect(row.more).toMatchObject({ dx: -78, side: -1 });
    expect(row.more?.stops.map((s) => s.n)).toEqual([1, 2, 3, 4]);
  });

  it("unfolds into lines of eight that read from left to right, with the button on after the last", () => {
    const [row] = rowsOf([path(same(19))], P, { open: keyOf(1) });
    expect(row.open).toBe(true);
    expect(row.discs.map((d) => [d.stop.n, d.dx, d.dy]).filter(([n]) => [1, 8, 9, 16, 17, 19].includes(n))).toEqual([
      [1, 0, 0], [8, 182, 0], [9, 0, 26], [16, 182, 26], [17, 0, 52], [19, 52, 52],
    ]);
    expect(row.more).toMatchObject({ dx: 78, dy: 52, stops: [] });
    // The first of a line has no neighbour before it.
    expect(row.discs.map((d) => d.link).filter((l) => l === 0)).toHaveLength(3);
    // A full line puts the button under it.
    expect(rowsOf([path(same(8))], P, { open: keyOf(1) })[0].more).toMatchObject({ dx: 0, dy: 26 });
  });

  it("a stop of the folded part that holds the focus unfolds its row; one of the three does not", () => {
    expect(rowsOf([path(same(7))], P, { held: keyOf(6) })[0].discs).toHaveLength(7);
    expect(rowsOf([path(same(7))], P, { held: keyOf(2) })[0].discs).toHaveLength(3);
  });

  it("an unfolded row moves inside the open part of the map", () => {
    const free = { left: 420, top: 60, right: 860, bottom: 440 };
    const room: Room = { view: { left: 0, top: 0, right: 1440, bottom: 900 }, covers: [], free };
    const [row] = rowsOf([path(same(47))], P, { open: keyOf(1), room });
    const b = rowBox(row, P);
    expect(row.discs).toHaveLength(47);
    expect(b.left >= free.left && b.right <= free.right && b.top >= free.top && b.bottom <= free.bottom).toBe(true);
  });
});

describe("the edge of a panel", () => {
  const P = at(10);
  const view = { left: 0, top: 0, right: 1440, bottom: 900 };
  const roomOf = (...covers: Box[]): Room => ({ view, covers, free: view });
  const three = [path([...same(3), stop(4, place(40))])];
  const row = (room: Room) => seen(rowsOf(three, P, { room })[0], P);

  it("a row that would pass under a panel grows to the other side, and still reads 1, 2, 3", () => {
    expect(row(roomOf({ left: 0, top: 80, right: 660, bottom: 700 }))).toEqual([[1, 700, 400], [2, 726, 400], [3, 752, 400]]);
  });

  it("it stays where it is when the panel is clear of it, or when the other side has no room either", () => {
    const usual = [[1, 648, 400], [2, 674, 400], [3, 700, 400]];
    expect(row(roomOf({ left: 0, top: 80, right: 630, bottom: 700 }))).toEqual(usual);
    expect(row(roomOf({ left: 0, top: 80, right: 660, bottom: 700 }, { left: 740, top: 80, right: 1400, bottom: 700 }))).toEqual(usual);
  });

  it("the window's own edge counts as one", () => {
    const [r] = rowsOf(three, ([lng, lat]) => ({ x: 40 + lng * 10, y: 400 - lat * 10, far: false }), { room: roomOf() });
    expect(r.discs.map((d) => d.dx)).toEqual([0, 26, 52]);
  });
});

describe("rows that would touch", () => {
  // Fifty stops: 44 at one place, the others close to it.
  const crowd = [path([...same(44), stop(45, place(0.31, 0.02)), stop(46, place(0.62, -0.05)), stop(47, place(1.1, 0.1)), stop(48, place(0.5, 0.21)), stop(49, place(-0.4)), stop(50, place(0.9, -0.2))])];
  const second = path([...same(6), stop(7, place(0.3, 0.1))], IDB);
  const clashes = (rows: Row[], p: Project): number => rows.filter((a, i) => rows.some((b, k) => k > i && touch(pointsOf(a, p), pointsOf(b, p)))).length;

  it("no row of one path touches another at any zoom, folded or unfolded", () => {
    for (let scale = 4; scale < 4000; scale *= 1.17)
      for (const open of [null, keyOf(1)]) expect(clashes(rowsOf(crowd, at(scale), { open }), at(scale)), `${scale} ${open}`).toBe(0);
  });

  it("no row of a second path touches one of the first, at any zoom", () => {
    for (let scale = 4; scale < 4000; scale *= 1.17)
      for (const open of [null, keyOf(1), keyOf(1, IDB)]) expect(clashes(rowsOf([...crowd, second], at(scale), { open }), at(scale)), `${scale} ${open}`).toBe(0);
  });

  it("the row with the most stops keeps its place", () => {
    // The row of 2 to 4 grows to the right, over the place of 1, which gives way though it comes first.
    const [one, three] = rowsOf([path([stop(1, place(5)), ...same(3, 2), stop(5, place(-40))])], at(10));
    expect(three.discs.map((d) => [d.stop.n, d.dx, d.dy])).toEqual([[2, 52, 0], [3, 26, 0], [4, 0, 0]]);
    expect(one.discs.map((d) => [d.stop.n, d.dx, Math.abs(d.dy)])).toEqual([[1, 0, 26]]);
  });

  it("the row of a second path steps under the first, whole lines, and the first stays", () => {
    const rows = rowsOf([path(same(2)), path(same(2), IDB), path(same(1), "path-c")], at(10));
    expect(rows.map((r) => [r.pathId, r.discs.map((d) => [d.dx, d.dy])])).toEqual([
      [IDA, [[0, 0], [26, 0]]],
      [IDB, [[0, 26], [26, 26]]],
      ["path-c", [[0, 52]]],
    ]);
  });
});

describe("a tag at a place with a circle", () => {
  const P = at(10);
  const rows = rowsOf([path(same(3))], P);

  it("goes under the circle and its sign, and a tag away from every circle stays", () => {
    expect(dropUnder([{ x: 700, y: 400 }], 40, rows, P)).toBe(14);
    expect(dropUnder([{ x: 700, y: 430 }], 40, rows, P)).toBe(0);
    expect(dropUnder([{ x: 620, y: 400 }], 40, rows, P)).toBe(0);
    expect(dropUnder([{ x: 700, y: 400 }], 40, [], P)).toBe(0);
  });

  it("goes under the second path's row as well", () => {
    expect(dropUnder([{ x: 700, y: 400 }], 40, rowsOf([path(same(2)), path(same(2), IDB)], P), P)).toBe(40);
  });

  it("a circle behind the globe pushes no tag", () => {
    expect(dropUnder([{ x: 700, y: 400 }], 40, rowsOf([path(same(3))], at(10, -1)), at(10, -1))).toBe(0);
  });
});

describe("openMap", () => {
  it("takes off what the panels cover and keeps the larger rest", () => {
    const list = { left: 12, top: 60, right: 392, bottom: 640 };
    const bar = { left: 12, top: 650, right: 1428, bottom: 888 };
    const title = { left: 12, top: 8, right: 300, bottom: 50 };
    expect(openMap({ left: 0, top: 0, right: 1440, bottom: 900 }, [title, list, bar])).toEqual({ left: 392, top: 0, right: 1440, bottom: 650 });
  });
});
