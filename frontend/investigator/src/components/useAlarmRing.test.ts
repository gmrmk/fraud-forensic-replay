/**
 * The ring that opens once as a place turns red while the case plays. The hook writes each ring's
 * progress to a feature state; the layer draws from it (lib/globe/alarm-dots.test.ts). Frames are
 * fired by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useAlarmRing } from "./useAlarmRing";
import { usePlayhead } from "../store/playhead";
import type { Entity } from "../lib/entity";

const realRaf = window.requestAnimationFrame;
const realCaf = window.cancelAnimationFrame;
const realMatchMedia = window.matchMedia;
let queue = new Map<number, FrameRequestCallback>();
let nextId = 0;
let clock = 1_000;

function fireAt(ts: number): void {
  clock = ts;
  const due = [...queue.values()];
  queue = new Map();
  act(() => due.forEach((cb) => cb(ts)));
}

function reducedMotion(reduced: boolean): void {
  window.matchMedia = vi.fn(() => ({ matches: reduced })) as unknown as typeof window.matchMedia;
}

const ent = (id: string, timestamp: number, lng: number): Entity => ({
  id, kind: "hop", timestamp, coords: { lat: 10, lng }, fields: {},
  displayMetadata: { primaryLabel: id, secondaryLabel: "", paletteKind: "hop", pivotableFields: [] },
});
// "a" and "a2" share a place; "b" has its own.
const pack = [ent("a", 100, 1), ent("a2", 200, 1), ent("b", 300, 2)];
const all = ["a", "a2", "b"];

type Props = { playhead: number; alarmed?: string[] };

function mount(playhead: number) {
  const map = { style: {}, getSource: vi.fn(() => ({})), setFeatureState: vi.fn() };
  const view = renderHook(
    ({ playhead, alarmed = all }: Props) => useAlarmRing({ mapRef: { current: map as never }, entities: pack, alarmed, playhead }),
    { initialProps: { playhead } as Props },
  );
  /** The writes so far as [place, progress]. */
  const writes = () =>
    map.setFeatureState.mock.calls.map((c) => {
      const [target, state] = c as unknown as [{ source: string; id: string }, { ring: number }];
      expect(target.source).toBe("ml-alarm");
      return [target.id, state.ring];
    });
  const rung = () => [...new Set(writes().map(([id]) => id))];
  return { map, view, writes, rung };
}

const play = () => act(() => usePlayhead.setState({ isPlaying: true }));
function runOut(): void {
  for (let i = 0; i < 200 && queue.size > 0; i++) fireAt(clock + 100);
}

beforeEach(() => {
  queue = new Map();
  reducedMotion(false);
  usePlayhead.setState({ isPlaying: false, isScrubbing: false });
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    queue.set(++nextId, cb);
    return nextId;
  }) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = ((id: number) => void queue.delete(id)) as typeof window.cancelAnimationFrame;
});

afterEach(() => {
  window.requestAnimationFrame = realRaf;
  window.cancelAnimationFrame = realCaf;
  window.matchMedia = realMatchMedia;
  usePlayhead.setState({ isPlaying: false, isScrubbing: false });
});

describe("useAlarmRing", () => {
  it("opens one ring over 1,100 ms when a place turns red in play, then leaves nothing running", () => {
    const { view, writes } = mount(0);
    play();
    view.rerender({ playhead: 100 });
    const start = clock + 16;
    fireAt(start);
    fireAt(start + 550);
    fireAt(start + 1_100);
    expect(writes()).toEqual([["1,10", 0], ["1,10", 0.5], ["1,10", 1]]);
    expect(queue.size).toBe(0);
  });

  it("opens none for a later record at a place that is already red, and one for the next place", () => {
    const { view, rung, writes } = mount(0);
    play();
    view.rerender({ playhead: 100 });
    runOut();
    const first = writes().length;
    view.rerender({ playhead: 250 });
    runOut();
    expect(writes()).toHaveLength(first);
    view.rerender({ playhead: 300 });
    runOut();
    expect(rung()).toEqual(["1,10", "2,10"]);
  });

  it("starts the ring again at a place that loses its red and gets it back while its ring is open", () => {
    const { view, writes } = mount(0);
    play();
    view.rerender({ playhead: 100 });
    const start = clock + 16;
    fireAt(start);
    fireAt(start + 550);
    view.rerender({ playhead: 110, alarmed: [] });
    view.rerender({ playhead: 120 });
    fireAt(start + 600);
    fireAt(start + 1_700);
    expect(writes()).toEqual([["1,10", 0], ["1,10", 0.5], ["1,10", 0], ["1,10", 1]]);
    expect(queue.size).toBe(0);
  });

  it("opens none when the story opens, and none for those places once it plays", () => {
    const { view, writes } = mount(300);
    play();
    view.rerender({ playhead: 310 });
    runOut();
    expect(writes()).toEqual([]);
  });

  it("opens none for the places that are already red when it starts during play", () => {
    usePlayhead.setState({ isPlaying: true });
    const { writes } = mount(300);
    runOut();
    expect(writes()).toEqual([]);
  });

  it.each([
    ["the time is stepped", { isPlaying: false }],
    ["the time is dragged", { isPlaying: true, isScrubbing: true }],
  ])("opens none when %s, nor later for the same places", (_name, state) => {
    const { view, writes } = mount(0);
    act(() => usePlayhead.setState(state));
    view.rerender({ playhead: 300 });
    act(() => usePlayhead.setState({ isPlaying: true, isScrubbing: false }));
    view.rerender({ playhead: 310 });
    runOut();
    expect(writes()).toEqual([]);
  });

  it("opens none and asks for no frame when motion is reduced", () => {
    reducedMotion(true);
    const { view, writes } = mount(0);
    play();
    view.rerender({ playhead: 300 });
    expect(queue.size).toBe(0);
    expect(writes()).toEqual([]);
  });

  it("opens a ring again for a place that lost its red and gets it back in play", () => {
    const { view, writes } = mount(0);
    const starts = () => writes().filter(([id, ring]) => id === "1,10" && ring === 0).length;
    play();
    view.rerender({ playhead: 150 });
    runOut();
    view.rerender({ playhead: 160, alarmed: [] });
    view.rerender({ playhead: 170 });
    runOut();
    expect(starts()).toBe(2);
    view.rerender({ playhead: 50 });
    view.rerender({ playhead: 180 });
    runOut();
    expect(starts()).toBe(3);
  });

  it("stops an open ring when it goes", () => {
    const { view } = mount(0);
    play();
    view.rerender({ playhead: 300 });
    expect(queue.size).toBe(2);
    view.unmount();
    expect(queue.size).toBe(0);
  });
});
