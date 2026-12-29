// frontend/investigator/src/lib/arc-cascade.test.ts
import { describe, it, expect } from "vitest";
import { cascadeDrawFrac } from "./arc-cascade";
import type { PathNode } from "./paths";

const nodes: PathNode[] = [
  { ts: 1000, frac: 0 },
  { ts: 2000, frac: 0.5 },
  { ts: 4000, frac: 1 },
];

describe("cascadeDrawFrac", () => {
  it("is 0 before the first node", () => {
    expect(cascadeDrawFrac(500, nodes)).toBe(0);
  });
  it("is 1 at/after the last node", () => {
    expect(cascadeDrawFrac(4000, nodes)).toBe(1);
    expect(cascadeDrawFrac(9999, nodes)).toBe(1);
  });
  it("stays at the event before until the next one happens", () => {
    expect(cascadeDrawFrac(1500, nodes)).toBe(0);
    expect(cascadeDrawFrac(3999, nodes)).toBe(0.5);
  });
  it("is an event's share at the moment of that event", () => {
    expect(cascadeDrawFrac(2000, nodes)).toBe(0.5);
  });
  it("lowers on rewind only when an event is passed", () => {
    expect(cascadeDrawFrac(2500, nodes)).toBe(cascadeDrawFrac(3000, nodes));
    expect(cascadeDrawFrac(1999, nodes)).toBeLessThan(cascadeDrawFrac(2000, nodes));
  });
  it("counts the later of two events at one moment", () => {
    const tied: PathNode[] = [
      { ts: 1000, frac: 0 },
      { ts: 2000, frac: 0.3 },
      { ts: 2000, frac: 0.6 },
      { ts: 4000, frac: 1 },
    ];
    expect(cascadeDrawFrac(2000, tied)).toBe(0.6);
    expect(cascadeDrawFrac(2500, tied)).toBe(0.6);
  });
  it("handles empty + single-node inputs", () => {
    expect(cascadeDrawFrac(100, [])).toBe(0);
    expect(cascadeDrawFrac(100, [{ ts: 50, frac: 1 }])).toBe(1);
  });
});
