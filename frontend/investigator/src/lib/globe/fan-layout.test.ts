// frontend/investigator/src/lib/globe/fan-layout.test.ts
import { describe, expect, it } from "vitest";
import { FAN_MOST, FAN_PITCH, FAN_RADIUS, fanMiddle, fanSpots, type Edges, type Spot } from "./fan-layout";

const COUNTS = [2, 3, 4, 5, 6, 7, 8];

describe("the ring", () => {
  it("opens for eight records at most, its buttons 26 px apart", () => {
    expect(FAN_MOST).toBe(8);
    expect(FAN_PITCH).toBe(26);
  });

  it.each(COUNTS)("puts %i buttons on the ring, no two neighbours under 26 px apart", (n) => {
    const spots = fanSpots(n);
    expect(spots).toHaveLength(n);
    spots.forEach((s, i) => {
      const next = spots[(i + 1) % n];
      expect(Math.hypot(s.x, s.y)).toBeCloseTo(FAN_RADIUS);
      expect(Math.hypot(next.x - s.x, next.y - s.y)).toBeGreaterThanOrEqual(FAN_PITCH);
    });
  });

  it.each(COUNTS)("starts %i at the top and goes clockwise in even steps", (n) => {
    const spots = fanSpots(n);
    expect(spots[0].x).toBeCloseTo(0);
    expect(spots[0].y).toBeCloseTo(-FAN_RADIUS);
    // The screen's y runs down, so this angle is zero at the top and grows clockwise.
    const turns = spots.map((s) => ((Math.atan2(s.x, -s.y) / (2 * Math.PI)) + 1) % 1);
    turns.forEach((t, i) => expect(t).toBeCloseTo(i / n));
  });
});

describe("fanMiddle", () => {
  const area: Edges = { left: 0, top: 0, right: 800, bottom: 600 };
  // From the middle to the far side of a button.
  const r = FAN_RADIUS + FAN_PITCH / 2;

  it("stays on the place when the fan fits, also when it only just fits", () => {
    const open: Spot = { x: 400, y: 300 };
    expect(fanMiddle(open, area, [])).toBe(open);
    const flush: Spot = { x: r, y: 600 - r };
    expect(fanMiddle(flush, area, [])).toBe(flush);
    const beside: Spot = { x: 200 + r, y: 300 };
    expect(fanMiddle(beside, area, [{ left: 0, top: 0, right: 200, bottom: 600 }])).toBe(beside);
  });

  it.each<{ edge: string; at: Spot; middle: Spot }>([
    { edge: "left", at: { x: 5, y: 300 }, middle: { x: r, y: 300 } },
    { edge: "top", at: { x: 400, y: 5 }, middle: { x: 400, y: r } },
    { edge: "right", at: { x: 795, y: 300 }, middle: { x: 800 - r, y: 300 } },
    { edge: "bottom", at: { x: 400, y: 595 }, middle: { x: 400, y: 600 - r } },
  ])("moves inward at the $edge edge", ({ at, middle }) => {
    expect(fanMiddle(at, area, [])).toEqual(middle);
  });

  it("moves inward on both sides in a corner", () => {
    expect(fanMiddle({ x: 0, y: 0 }, area, [])).toEqual({ x: r, y: r });
  });

  it("moves off a panel by the shortest way", () => {
    const list: Edges = { left: 0, top: 0, right: 300, bottom: 600 };
    expect(fanMiddle({ x: 310, y: 300 }, area, [list])).toEqual({ x: 300 + r, y: 300 });
    const floating: Edges = { left: 300, top: 200, right: 500, bottom: 400 };
    expect(fanMiddle({ x: 400, y: 210 }, area, [floating])).toEqual({ x: 400, y: 200 - r });
  });

  it("keeps clear of a panel at the right and one at the top", () => {
    const right: Edges = { left: 500, top: 0, right: 800, bottom: 600 };
    expect(fanMiddle({ x: 490, y: 300 }, area, [right])).toEqual({ x: 500 - r, y: 300 });
    const flushRight: Spot = { x: 500 - r, y: 300 };
    expect(fanMiddle(flushRight, area, [right])).toBe(flushRight);
    const top: Edges = { left: 0, top: 0, right: 800, bottom: 60 };
    expect(fanMiddle({ x: 400, y: 70 }, area, [top])).toEqual({ x: 400, y: 60 + r });
    const flushTop: Spot = { x: 400, y: 60 + r };
    expect(fanMiddle(flushTop, area, [top])).toBe(flushTop);
  });

  it("measures the shortest way as a straight line", () => {
    const covers: Edges[] = [
      { left: 247, top: 247, right: 353, bottom: 353 },
      { left: 147, top: 147, right: 178, bottom: 158 },
    ];
    expect(fanMiddle({ x: 220, y: 217 }, area, covers)).toEqual({ x: 225, y: 200 });
  });

  it("moves clear of two panels at once", () => {
    const list: Edges = { left: 0, top: 0, right: 300, bottom: 600 };
    const bar: Edges = { left: 0, top: 500, right: 800, bottom: 600 };
    expect(fanMiddle({ x: 100, y: 550 }, area, [list, bar])).toEqual({ x: 300 + r, y: 500 - r });
  });

  it("finds its way where the boxes have parts of a pixel", () => {
    const list: Edges = { left: 0, top: 0, right: 300.3, bottom: 600 };
    const room: Edges = { left: 0, top: 12.3, right: 800, bottom: 600 };
    expect(fanMiddle({ x: 100, y: 0 }, room, [list])).toEqual({ x: 300.3 + r, y: 12.3 + r });
  });

  it("stays on the place when no spot is free", () => {
    const at: Spot = { x: 20, y: 20 };
    expect(fanMiddle(at, { left: 0, top: 0, right: 40, bottom: 40 }, [])).toBe(at);
  });
});
