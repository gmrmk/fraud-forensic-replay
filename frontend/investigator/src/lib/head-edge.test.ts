// frontend/investigator/src/lib/head-edge.test.ts
// The two pure rules of the head: where the faint part
// starts and which side of the line a number stands on. The grids here are
// fixtures of the pure function, not a manifest: the manifest allows an hour step only.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FIGURE_ADVANCE_EM, FIGURE_CHARS, figureSide, figureWidthPx, headEdge } from "./head-edge";

const MIN = 60_000;
const HOUR = 3_600_000;
// Mon Jun 8 2026, midnight UTC: an hour edge in Houston too, because every offset is whole hours.
const FIRST = Date.parse("2026-06-08T00:00:00Z");
const hourGrid = { step: HOUR, firstBucketStart: FIRST };

describe("headEdge", () => {
  it("is the end of the hour the playhead is in", () => {
    // 5:22 PM in Houston is 22:22 UTC; the hour ends at 6:00 PM, 23:00 UTC.
    const at = Date.parse("2026-06-08T22:22:00Z");
    expect(headEdge(at, [hourGrid])).toBe(Date.parse("2026-06-08T23:00:00Z"));
  });

  it("puts the edge an hour on when the playhead is exactly on an hour edge", () => {
    // 6:00 PM is the start of the next hour, so its edge is 7:00 PM.
    const at = Date.parse("2026-06-08T23:00:00Z");
    expect(headEdge(at, [hourGrid])).toBe(Date.parse("2026-06-09T00:00:00Z"));
  });

  it("takes the latest end over the lanes, each on its own grid", () => {
    const quarter = { step: 15 * MIN, firstBucketStart: FIRST };
    const at = Date.parse("2026-06-08T22:22:00Z");
    // The 15 minute lane ends at 22:30, the hour lane at 23:00; the later one is the edge.
    expect(headEdge(at, [quarter, hourGrid])).toBe(Date.parse("2026-06-08T23:00:00Z"));
    expect(headEdge(at, [hourGrid, quarter])).toBe(Date.parse("2026-06-08T23:00:00Z"));
    // A 15 minute lane alone ends at 22:30.
    expect(headEdge(at, [quarter])).toBe(Date.parse("2026-06-08T22:30:00Z"));
  });

  it("reads a lane's grid from where its first bucket starts, not from the epoch", () => {
    // A grid that starts at :20 past the hour has its edges at :20.
    const shifted = { step: HOUR, firstBucketStart: FIRST + 20 * MIN };
    const at = Date.parse("2026-06-08T22:22:00Z");
    expect(headEdge(at, [shifted])).toBe(Date.parse("2026-06-08T23:20:00Z"));
  });

  it("is the playhead where the pack has no lane", () => {
    const at = Date.parse("2026-06-08T22:22:00Z");
    expect(headEdge(at, [])).toBe(at);
  });

  it("skips a grid whose step is not above zero", () => {
    const at = Date.parse("2026-06-08T22:22:00Z");
    expect(headEdge(at, [{ step: 0, firstBucketStart: FIRST }])).toBe(at);
    expect(headEdge(at, [{ step: -HOUR, firstBucketStart: FIRST }, hourGrid])).toBe(Date.parse("2026-06-08T23:00:00Z"));
  });

  it("holds before the first bucket, on the same grid", () => {
    const before = FIRST - 10 * MIN;
    expect(headEdge(before, [hourGrid])).toBe(FIRST);
  });

  it("reads 10:00 AM for a card story at 9:14 AM on 2026-05-21", () => {
    // 9:14 AM in Houston (CDT) is 14:14 UTC; the hour edge is 10:00 AM, 15:00 UTC.
    const first = Date.parse("2026-05-20T05:00:00Z");
    const at = Date.parse("2026-05-21T14:14:00Z");
    expect(headEdge(at, [{ step: HOUR, firstBucketStart: first }])).toBe(Date.parse("2026-05-21T15:00:00Z"));
  });
});

describe("figureWidthPx", () => {
  it("measures a number from its characters in the largest letters a scheme writes it in, its padding and its gap", () => {
    // Eight characters ("4,133.57", "22 of 30") at 0.632 em of 12.5 px are 63.2 px; the box adds 3 px on
    // each side and stands 3 px off the line.
    expect(FIGURE_ADVANCE_EM).toBe(0.632);
    expect(figureWidthPx(8)).toBeCloseTo(72.2, 2);
    expect(figureWidthPx(11)).toBeCloseTo(95.9, 2);
  });
});

describe("figureSide", () => {
  const PLOT = 1244;
  /** The first place, from the plot's left end, at which a number of so many characters stands left. */
  const turn = (chars: number): number => {
    for (let x = 0; x <= PLOT; x += 1) if (figureSide(x, PLOT, chars) === "left") return x;
    throw new Error("never left");
  };

  it("stands right of the line wherever the plot has room for it", () => {
    for (const x of [0, 1, 400, 401, 622, 1100]) expect(figureSide(x, PLOT, 6), String(x)).toBe("right");
  });

  it("changes side once over the whole plot, never back", () => {
    const sides = Array.from({ length: PLOT + 1 }, (_, x) => figureSide(x, PLOT, 6));
    expect(sides.filter((s, i) => i > 0 && s !== sides[i - 1])).toEqual(["left"]);
  });

  it("turns every number at one place, whatever its length", () => {
    // 1,244 less the 72.2 px of the widest number the stories hold: the line's place 1,171 still fits it.
    const places = [1, 2, 3, 4, 5, 6, 7, FIGURE_CHARS].map(turn);
    expect(new Set(places)).toEqual(new Set([1172]));
  });

  it("turns a number wider than that sooner, so its end is never cut", () => {
    expect(turn(11)).toBeLessThan(turn(FIGURE_CHARS));
    expect(turn(11) - 1 + figureWidthPx(11)).toBeLessThanOrEqual(PLOT);
  });

  it("stays right while the plot's width is not known", () => {
    expect(figureSide(5000, 0, 8)).toBe("right");
  });
});

// Section 8, the Must on the head's source: the new files read the playhead and nothing else.
// The needles are assembled from fragments so that this file passes its own scan, and so does
// the grep of the Done-check, which reads the test files in the head folder too.
describe("source of the head's files", () => {
  const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const headDir = join(SRC, "components/timeline/head");
  const files = [
    ...["HeadSled", "HeadTab", "HeadRail", "BarFold", "LaneFigure"].map((n) => join(headDir, `${n}.tsx`)),
    join(headDir, "figure-box.ts"),
    join(SRC, "lib/head-edge.ts"),
    join(SRC, "lib/tooltip-words/head.ts"),
  ];
  const tests = [
    ...readdirSync(headDir)
      .filter((n) => /\.test\./.test(n))
      .map((n) => join(headDir, n)),
    join(SRC, "lib/head-edge.test.ts"),
    join(SRC, "lib/tooltip-words/head.test.ts"),
  ];

  it("lists files that exist", () => {
    for (const f of [...files, ...tests]) expect(() => readFileSync(f, "utf8"), f).not.toThrow();
  });

  it("holds no clock, no timer and no moving style", () => {
    const needles = [
      ["Date", ".now"],
      ["set", "Interval"],
      ["set", "Timeout"],
      ["performance", ".now"],
      ["trans", "ition"],
      ["ani", "mate"],
      ["request", "AnimationFrame"],
    ].map((p) => p.join(""));
    for (const f of [...files, ...tests]) {
      const text = readFileSync(f, "utf8");
      for (const needle of needles) expect(text.includes(needle), `${f} holds ${needle}`).toBe(false);
    }
  });

  it("holds no word of one pack", () => {
    const needles = [
      ["au", "th"],
      ["sp", "end"],
      ["u", "sd"],
      ["us", "age"],
    ].map((p) => p.join(""));
    for (const f of [...files, ...tests]) {
      const text = readFileSync(f, "utf8").toLowerCase();
      for (const needle of needles) expect(text.includes(needle), `${f} holds ${needle}`).toBe(false);
    }
  });

  it("writes no colour literal: every rgb( is a token lookup", () => {
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      const literals = [...text.matchAll(/rgba?\((?!var\()/g)];
      expect(literals, f).toHaveLength(0);
      expect(/#[0-9a-fA-F]{3,8}\b/.test(text), `${f} holds a hex colour`).toBe(false);
    }
  });
});
