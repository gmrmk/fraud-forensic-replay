/**
 * Where the circles of a path stand: over the chart by day in a tall window, on the track everywhere
 * else. Whoever draws them, and whoever leaves out the marks under them, asks this one hook.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePath } from "../../lib/notes/test-fixtures";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useMatches } from "../../store/matches";
import { useDayRowStops, usePathSession } from "./path-session";
import { useDayRowPath } from "../timeline/day-stops";

const path = makePath();
let tall = true;
const listeners = new Set<() => void>();

beforeEach(() => {
  tall = true;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("min-height") ? tall : false;
    },
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  }));
  useMarksStore.setState({ paths: [path] });
  usePathSession.setState({ draft: null, hidden: [], chosen: null, shown: null, pointed: null, picked: null });
  useDataPaths.setState({ paths: [], all: [] });
  useMatches.setState({ active: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  useMarksStore.setState({ paths: [] });
});

describe("useDayRowStops", () => {
  it("gives the stops of the path the list shows, and of the path being drawn once it has one", () => {
    const { result } = renderHook(() => useDayRowStops());
    expect(result.current).toEqual(path.stops);
    act(() => usePathSession.getState().start("Path 2"));
    expect(result.current).toEqual(path.stops);
    act(() => void usePathSession.getState().addStop({ kind: "stop", id: "rec-9" }));
    expect(result.current).toEqual([{ kind: "stop", id: "rec-9" }]);
  });

  it("gives none in a low window, and with no path", () => {
    const { result } = renderHook(() => useDayRowStops());
    act(() => {
      tall = false;
      listeners.forEach((f) => f());
    });
    expect(result.current).toBeNull();
    act(() => {
      tall = true;
      listeners.forEach((f) => f());
    });
    expect(result.current).toEqual(path.stops);
    act(() => useMarksStore.setState({ paths: [] }));
    expect(result.current).toBeNull();
  });
});

describe("useDayRowPath", () => {
  it("names the path the stops are of: a picked path of the data over the path the list shows", () => {
    const id = "data:stop:g";
    const data = { ...makePath({ id, seq: 0, name: "g", stops: [{ kind: "stop", id: "rec-7" }, { kind: "stop", id: "rec-8" }] }), kind: "stop", countries: [], miles: 0 };
    useLayers.setState({ pathKinds: { stop: true } });
    useDataPaths.setState({ paths: [data], all: [data] });
    const stops = renderHook(() => useDayRowStops());
    const named = renderHook(() => useDayRowPath());
    expect(named.result.current).toBe(path.id);
    act(() => usePathSession.getState().pick(id));
    expect(stops.result.current).toEqual(data.stops);
    expect(named.result.current).toBe(id);
  });

  it("names none while Matches is open, and still names the path being drawn", () => {
    const named = renderHook(() => useDayRowPath());
    act(() => useMatches.setState({ active: { mode: "rule", decisionId: "d" } }));
    expect(named.result.current).toBeNull();
    act(() => {
      usePathSession.getState().start("Path 2");
      usePathSession.getState().addStop({ kind: "stop", id: "rec-9" });
    });
    expect(named.result.current).toBe("draft");
  });
});
