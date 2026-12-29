/**
 * The tile host now and then leaves a request unanswered. These tests give askAgain the error
 * events MapLibre 5 sends for that and read what it asks for again and what it prints.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Map as MapLibreMap } from "maplibre-gl";
import { askAgain } from "./askAgain";

const failed = (status?: number) => Object.assign(new Error(`AJAXError (${status})`), { status });

function setup() {
  let listener: ((e: unknown) => void) | undefined;
  const source = { load: vi.fn() };
  const sources = new Map<string, unknown>([["openmaptiles", source]]);
  /** One failed tile object; every one made here has the same address. */
  const tiles: { tileID: { canonical: object }; state: string; aborted: boolean; actor?: object }[] = [];
  const newTile = () => {
    const made = { tileID: { canonical: { z: 3, x: 1, y: 2 } }, state: "errored", aborted: false, actor: {} };
    tiles.push(made);
    return made;
  };
  const tile = newTile();
  // As MapLibre does it: each failed tile at the address reads "expired" at once.
  const refreshTiles = vi.fn(() => {
    for (const t of tiles) if (t.state === "errored") t.state = "expired";
  });
  const map = {
    style: {},
    on: (_: string, fn: (e: unknown) => void) => (listener = fn),
    off: () => (listener = undefined),
    getSource: (id: string) => sources.get(id),
    refreshTiles,
  };
  const stop = askAgain(map as unknown as MapLibreMap);
  const fail = (error: Error, more: object = { sourceId: "openmaptiles", tile }) => {
    const failedTile = (more as { tile?: { state: string } }).tile;
    if (failedTile) failedTile.state = "errored";
    listener?.({ error, ...more });
  };
  return { map, source, sources, tile, newTile, refreshTiles, stop, fail, listening: () => listener !== undefined };
}

describe("askAgain", () => {
  const printed = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    printed.mockReset();
    vi.spyOn(console, "error").mockImplementation(printed);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("asks a failed tile again after 1, 3 and 9 seconds, then prints the failure", () => {
    const { fail, refreshTiles } = setup();
    const error = failed(0);
    for (const [i, wait] of [1000, 3000, 9000].entries()) {
      fail(error);
      vi.advanceTimersByTime(wait - 1);
      expect(refreshTiles).toHaveBeenCalledTimes(i);
      vi.advanceTimersByTime(1);
      expect(refreshTiles).toHaveBeenCalledTimes(i + 1);
    }
    expect(refreshTiles).toHaveBeenLastCalledWith("openmaptiles", [{ z: 3, x: 1, y: 2 }]);
    expect(printed).not.toHaveBeenCalled();
    fail(error);
    vi.advanceTimersByTime(60_000);
    expect(refreshTiles).toHaveBeenCalledTimes(3);
    expect(printed.mock.calls).toEqual([[error]]);
  });

  it("asks the list of tiles again with the source's load", () => {
    const { fail, source, refreshTiles } = setup();
    for (let i = 0; i < 4; i++) {
      fail(failed(0), { sourceId: "openmaptiles" });
      vi.advanceTimersByTime(9000);
    }
    expect(source.load).toHaveBeenCalledTimes(3);
    expect(refreshTiles).not.toHaveBeenCalled();
    expect(printed).toHaveBeenCalledTimes(1);
  });

  it.each([429, 500, 503])("asks again after an answer of %i", (status) => {
    const { fail, refreshTiles } = setup();
    fail(failed(status));
    vi.advanceTimersByTime(1000);
    expect(refreshTiles).toHaveBeenCalledTimes(1);
  });

  it("asks again after an answer that broke off half way, which the browser reports without a status", () => {
    const { fail, refreshTiles } = setup();
    fail(new TypeError("Failed to fetch"));
    vi.advanceTimersByTime(1000);
    expect(refreshTiles).toHaveBeenCalledTimes(1);
    expect(printed).not.toHaveBeenCalled();
  });

  it.each([
    ["an answer of 403", failed(403), undefined],
    ["a picture that cannot be read", failed(undefined), undefined],
    ["an error of no source", failed(0), {}],
    ["an error of a source the map does not have", failed(0), { sourceId: "gone" }],
  ])("prints %s at once and asks nothing", (_, error, more) => {
    const { fail, refreshTiles, source } = setup();
    fail(error, more);
    expect(printed.mock.calls).toEqual([[error]]);
    vi.advanceTimersByTime(60_000);
    expect(refreshTiles).not.toHaveBeenCalled();
    expect(source.load).not.toHaveBeenCalled();
  });

  // MapLibre draws a tile that reads "expired", and a picture tile that never arrived has nothing
  // to draw, so the frame would throw. A vector tile that still has its worker would be reloaded
  // there instead of fetched.
  it("leaves a tile reading as failed while it is asked again, and without a worker", () => {
    const { fail, tile } = setup();
    fail(failed(0));
    vi.advanceTimersByTime(1000);
    expect(tile.state).toBe("errored");
    expect(tile).not.toHaveProperty("actor");
  });

  it("counts by the tile's address: a new tile object for it does not start again", () => {
    const s = setup();
    for (let i = 0; i < 6; i++) {
      s.fail(failed(0), { sourceId: "openmaptiles", tile: s.newTile() });
      vi.advanceTimersByTime(9000);
    }
    expect(s.refreshTiles).toHaveBeenCalledTimes(3);
    expect(printed).toHaveBeenCalledTimes(3);
  });

  it("asks once for two copies of one address, and leaves both reading as failed", () => {
    const s = setup();
    const copy = s.newTile();
    s.fail(failed(0));
    s.fail(failed(0), { sourceId: "openmaptiles", tile: copy });
    vi.advanceTimersByTime(1000);
    expect(s.refreshTiles).toHaveBeenCalledTimes(1);
    expect([s.tile.state, copy.state]).toEqual(["errored", "errored"]);
  });

  it("keeps a copy that is still being asked reading as failed when another copy's turn comes", () => {
    const s = setup();
    s.fail(failed(0));
    vi.advanceTimersByTime(1000);
    const copy = s.newTile();
    s.fail(failed(0), { sourceId: "openmaptiles", tile: copy });
    vi.advanceTimersByTime(3000);
    expect(s.refreshTiles).toHaveBeenCalledTimes(2);
    expect([s.tile.state, copy.state]).toEqual(["errored", "errored"]);
  });

  it("asks nothing for a tile that left the view", () => {
    const { fail, tile, refreshTiles } = setup();
    fail(failed(0));
    tile.aborted = true;
    vi.advanceTimersByTime(1000);
    expect(refreshTiles).not.toHaveBeenCalled();
    expect(printed).not.toHaveBeenCalled();
  });

  it.each([
    ["a theme switch put a new source under the same name", (s: ReturnType<typeof setup>) => s.sources.set("openmaptiles", {})],
    ["the source is gone", (s: ReturnType<typeof setup>) => s.sources.delete("openmaptiles")],
    ["the graphics context is lost", (s: ReturnType<typeof setup>) => Object.assign(s.map, { style: null })],
    ["the map was stopped", (s: ReturnType<typeof setup>) => s.stop()],
  ])("asks nothing when %s", (_, change) => {
    const s = setup();
    s.fail(failed(0));
    s.fail(failed(0), { sourceId: "openmaptiles" });
    change(s);
    vi.advanceTimersByTime(60_000);
    expect(s.refreshTiles).not.toHaveBeenCalled();
    expect(s.source.load).not.toHaveBeenCalled();
    expect(printed).not.toHaveBeenCalled();
  });

  it("stops listening, so MapLibre prints for itself again", () => {
    const { stop, listening } = setup();
    expect(listening()).toBe(true);
    stop();
    expect(listening()).toBe(false);
  });
});
