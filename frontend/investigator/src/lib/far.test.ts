import { describe, expect, it } from "vitest";
import { isFar, NEAR_DEG } from "./far";

describe("isFar", () => {
  const at = { lng: -95.37, lat: 29.76 };
  it("counts a place at most one degree of the globe away as near", () => {
    expect(NEAR_DEG).toBe(1);
    expect(isFar(at, at)).toBe(false);
    expect(isFar(at, { lng: at.lng, lat: at.lat + 0.99 })).toBe(false);
    expect(isFar(at, { lng: at.lng, lat: at.lat + 1.01 })).toBe(true);
  });
  it("measures on the globe: a degree of longitude shrinks away from the equator", () => {
    expect(isFar({ lng: 0, lat: 60 }, { lng: 1.9, lat: 60 })).toBe(false);
    expect(isFar({ lng: 0, lat: 0 }, { lng: 1.9, lat: 0 })).toBe(true);
  });
});
