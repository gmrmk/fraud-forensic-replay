import { beforeEach, describe, expect, it } from "vitest";
import { useCrowdFan } from "./crowd-fan";

beforeEach(() => useCrowdFan.setState({ req: null }));

describe("useCrowdFan", () => {
  it("holds one request: opening replaces it and closing clears it", () => {
    const first = { records: [{ kind: "auth", id: "a" }], lngLat: { lng: 3, lat: 6 } };
    const second = { records: [{ kind: "login", id: "b" }], lngLat: { lng: -95, lat: 29 } };
    useCrowdFan.getState().open(first);
    expect(useCrowdFan.getState().req).toBe(first);
    useCrowdFan.getState().open(second);
    expect(useCrowdFan.getState().req).toBe(second);
    useCrowdFan.getState().close();
    expect(useCrowdFan.getState().req).toBeNull();
  });
});
