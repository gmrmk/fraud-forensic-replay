import { describe, expect, it } from "vitest";
import { groupsOf, placesOf, PLATE, SIZE } from "./day-stops";

/** Stops numbered from 1 at the given places along the row. */
const at = (...xs: number[]) => xs.map((x, i) => ({ x, n: i + 1 }));
const members = (marks: { x: number; n: number }[], width = 1000) => groupsOf(marks, width).map((g) => g.members);

describe("groupsOf", () => {
  it("leaves stops that are clear of each other at their times", () => {
    const marks = at(100, 200, 300);
    expect(members(marks)).toEqual([[0], [1], [2]]);
    expect(placesOf(groupsOf(marks, 1000))).toEqual([100, 200, 300]);
  });
  it("groups two stops whose circles would stand 4 px apart", () => {
    // Their places are 24 px apart and a circle is 20 px wide.
    expect(members(at(100, 124))).toEqual([[0, 1]]);
  });
  it("puts up to five that touch side by side around their mean, as far apart as on the globe", () => {
    const marks = at(100, 101, 102, 103, 104);
    const [g] = groupsOf(marks, 1000);
    expect(g.plate).toBe(false);
    const xs = placesOf([g]);
    expect(xs).toEqual([50, 76, 102, 128, 154]);
    expect(SIZE).toBe(20);
  });
  it("makes one plate of six", () => {
    const [g] = groupsOf(at(100, 101, 102, 103, 104, 105), 1000);
    expect(g).toMatchObject({ plate: true, members: [0, 1, 2, 3, 4, 5] });
    expect(g.right - g.left).toBe(PLATE);
  });
  it("widens a plate whose numbers do not follow each other", () => {
    const marks = [1, 3, 5, 7, 9, 11].map((n) => ({ x: 500 + n, n }));
    const [g] = groupsOf(marks, 1000);
    expect(g.right - g.left).toBeGreaterThan(PLATE);
  });
  it("lets no two groups touch and loses no stop, however they lie", () => {
    // A fixed run of numbers that looks random, so that a failure comes back the same.
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 200; run++) {
      const xs = Array.from({ length: 1 + Math.floor(next() * 40) }, () => next() * 900).sort((a, b) => a - b);
      const marks = at(...xs);
      const groups = groupsOf(marks, 900);
      expect(groups.flatMap((g) => g.members).sort((a, b) => a - b)).toEqual(marks.map((_, i) => i));
      for (const a of groups) for (const b of groups) if (a !== b) expect(a.left < b.right && b.left < a.right).toBe(false);
      for (const g of groups) expect([g.left >= 0, g.right <= 900]).toEqual([true, true]);
    }
  });
  it("keeps a stop at an end of the row inside it, with room at the right end for the sign of its decision", () => {
    expect(placesOf(groupsOf(at(3, 998), 1000))).toEqual([10, 982]);
  });
});
