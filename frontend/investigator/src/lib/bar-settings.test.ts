import { afterEach, describe, expect, it, vi } from "vitest";
import source from "./bar-settings.ts?raw";
import { ROWS_FOLD } from "./bar-settings";

// Each setting is a constant of the module: the
// build reads no saved value for it, draws no control for it and adds nothing to the share link.
describe("bar settings hold the owner's picks", () => {
  it("call 13: a folded rows section shows how many rows are active each hour", () => {
    expect(ROWS_FOLD).toBe("count");
  });
});

describe("bar settings read nothing from the browser", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("a fresh import never calls getItem", async () => {
    // The static import above ran before any spy existed, so the module is loaded again
    // under the spy.
    const spy = vi.spyOn(Storage.prototype, "getItem");
    vi.resetModules();
    await import("./bar-settings");
    expect(spy).not.toHaveBeenCalled();
  });

  it("the source names no storage, and no saved key", () => {
    expect(source).not.toMatch(/localStorage|sessionStorage|getItem|indexedDB/);
    expect(source).not.toContain("ffr.bar.");
  });

  it("the source holds no word stripes, comments included", () => {
    expect(source).not.toMatch(/stripes/i);
  });
});

describe("bar settings stay out of the share link", () => {
  it("the source names the share-link module nowhere, so it neither imports from it nor adds to it", () => {
    expect(source).not.toContain("share-link");
  });
});
