/**
 * useRadarPulse reads mapRef, mapLoadedRef and stopsRef on every tick, because GlobeMap
 * creates the map after the hook mounts and replaces the stops when a line or a record comes or goes.
 * useRadarPulse.test.ts always mounts with a ready map and one fixed stop; here the refs start
 * empty and are filled after the hook is mounted, with several stops.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { MutableRefObject } from "react";
import { stopScale, useRadarPulse } from "./useRadarPulse";
import type { LandingStop } from "../lib/globe/setupLayers";
import { usePlayhead } from "../store/playhead";
import { LANDING_FRAC } from "../lib/globe-motion";

const realRaf = window.requestAnimationFrame;
const realCaf = window.cancelAnimationFrame;
const realMatchMedia = window.matchMedia;
const realPlayhead = usePlayhead.getState();

let frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
let clock = 0;

function fireFrame(): void {
  clock += 16;
  act(() => {
    const batch = [...frames.values()];
    frames.clear();
    for (const cb of batch) cb(clock);
  });
}

function makeMap() {
  return {
    style: {},
    getSource: vi.fn(() => ({ id: "src" })),
    getLayer: vi.fn((id: string) => ({ id })),
    setFeatureState: vi.fn(),
    setPaintProperty: vi.fn(),
  };
}

beforeEach(() => {
  frames = new Map();
  frameId = 0;
  clock = 10_000;
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    frameId += 1;
    frames.set(frameId, cb);
    return frameId;
  };
  window.cancelAnimationFrame = (id: number): void => {
    frames.delete(id);
  };
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  usePlayhead.setState({ playhead: 5_000, minTime: 0, maxTime: 100_000 });
});

afterEach(() => {
  window.requestAnimationFrame = realRaf;
  window.cancelAnimationFrame = realCaf;
  window.matchMedia = realMatchMedia;
  usePlayhead.setState({ playhead: realPlayhead.playhead, minTime: realPlayhead.minTime, maxTime: realPlayhead.maxTime });
});

describe("useRadarPulse reads its refs on every tick", () => {
  // Guards against the landing loop stopping after the first stop.
  it("writes a landing for every stop, in its own source, from a map and an array set after mount", () => {
    const mapRef: MutableRefObject<ReturnType<typeof makeMap> | null> = { current: null };
    const mapLoadedRef = { current: false };
    const stopsRef: MutableRefObject<LandingStop[]> = { current: [] };
    const view = renderHook(() =>
      useRadarPulse({ mapRef: mapRef as never, mapLoadedRef, stopsRef }),
    );

    // GlobeMap's first render: no map yet. Ticks run and write nothing.
    fireFrame();
    fireFrame();
    expect(frames.size).toBe(1);

    // The map is created and loads; the stops arrive as a replaced array of three with different event
    // times, so each landing value is its own. A fourth has settled long ago and is not written.
    const map = makeMap();
    mapRef.current = map;
    mapLoadedRef.current = true;
    const landing: LandingStop[] = [
      { source: "ml-auths", id: "f1", ts: 4_990 },
      { source: "ml-logins", id: "l1", ts: 4_800 },
      { source: "ml-generic", id: "u1", ts: 5_000 },
    ];
    stopsRef.current = [...landing, { source: "ml-auths", id: "old", ts: 0 }];
    fireFrame();

    const span = (100_000 - 0) * LANDING_FRAC;
    const wants = landing.map((s) => ({ source: s.source, id: s.id, land: stopScale(5_000, s.ts, span) }));
    // The three stops must not all land alike, or the check could not tell them apart.
    expect(new Set(wants.map((w) => w.land)).size).toBeGreaterThan(1);
    expect(map.setFeatureState).toHaveBeenCalledTimes(3);
    for (const w of wants) {
      expect(map.setFeatureState).toHaveBeenCalledWith({ source: w.source, id: w.id }, { land: w.land });
    }

    // A line is switched off while its stops land: each goes back to its size, once.
    map.setFeatureState.mockClear();
    stopsRef.current = [landing[0]];
    fireFrame();
    fireFrame();
    expect(map.setFeatureState.mock.calls).toEqual([
      [{ source: "ml-logins", id: "l1" }, { land: 1 }],
      [{ source: "ml-generic", id: "u1" }, { land: 1 }],
    ]);

    // A switch between dark and light drops every feature state with the old style: a stop that is
    // landing then is written again.
    map.setFeatureState.mockClear();
    map.style = {};
    fireFrame();
    expect(map.setFeatureState.mock.calls.map(([t]) => (t as { id: string }).id)).toEqual(["f1"]);
    view.unmount();
  });
});
