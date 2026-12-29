import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLayers } from "../store/layers";
import { useFoldedLanes } from "./useFoldedLanes";

const LANES = [{ id: "spend" }, { id: "rank" }];
const inWindow = (tall: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: tall, addEventListener: () => {}, removeEventListener: () => {} }));

beforeEach(() => {
  localStorage.clear();
  useLayers.setState({ collapsedLanes: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useFoldedLanes", () => {
  it("folds the story's lanes in a low window and none in a high one, while nothing is saved", () => {
    inWindow(false);
    expect(renderHook(() => useFoldedLanes(LANES)).result.current).toEqual(["spend", "rank"]);
    inWindow(true);
    expect(renderHook(() => useFoldedLanes(LANES)).result.current).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it("a press opens one lane, leaves the other folded and is kept; an empty saved list keeps all open", () => {
    inWindow(false);
    const { result } = renderHook(() => useFoldedLanes(LANES));
    act(() => useLayers.getState().toggleLane("spend", result.current));
    expect(result.current).toEqual(["rank"]);
    expect(localStorage.getItem("ffr.lanes.collapsed")).toBe('["rank"]');
    act(() => useLayers.getState().toggleLane("rank", result.current));
    expect(result.current).toEqual([]);
  });
});
