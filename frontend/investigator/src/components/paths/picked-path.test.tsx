/** The picked path as its readers get it: only while it can be drawn, and before the list's own choice. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePath } from "../../lib/notes/test-fixtures";
import type { DataPath } from "../../lib/data-paths";

vi.mock("../../hooks/useTallWindow", () => ({ useTallWindow: () => true }));

import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useDayRowStops, usePathSession, usePickedPath, useWalkPath } from "./path-session";

const saved = makePath({ id: "p-1", stops: [{ kind: "auth", id: "a" }, { kind: "auth", id: "b" }] });
const other = makePath({ id: "p-2", seq: 2, stops: [{ kind: "auth", id: "c" }, { kind: "auth", id: "d" }] });
const data: DataPath = {
  ...makePath({ id: "data:auth:x", seq: 0, stops: [{ kind: "auth", id: "e" }, { kind: "auth", id: "f" }] }),
  kind: "auth",
  countries: [],
  miles: 3,
};

beforeEach(() => {
  usePathSession.setState({ draft: null, hidden: [], shown: null, picked: null });
  useMarksStore.setState({ paths: [saved, other] });
  useDataPaths.setState({ paths: [data], all: [data] });
  useLayers.setState({ pathKinds: { auth: true } });
});

const pick = (id: string | null) => act(() => usePathSession.getState().pick(id));

describe("usePickedPath", () => {
  it("is null until a path is picked", () => {
    expect(renderHook(() => usePickedPath()).result.current).toBeNull();
  });

  it("is a saved path, null while it is switched off, and back after", () => {
    const { result } = renderHook(() => usePickedPath());
    pick("p-2");
    expect(result.current).toBe(other);
    act(() => usePathSession.getState().toggleHidden("p-2"));
    expect(result.current).toBeNull();
    act(() => usePathSession.getState().toggleHidden("p-2"));
    expect(result.current).toBe(other);
  });

  it("is a path of the data while its line is on: not with its kind off, nor switched off alone", () => {
    const { result } = renderHook(() => usePickedPath());
    pick(data.id);
    expect(result.current).toBe(data);
    act(() => useLayers.setState({ pathKinds: { auth: false } }));
    expect(result.current).toBeNull();
    act(() => useLayers.setState({ pathKinds: { auth: true } }));
    act(() => usePathSession.getState().setHidden([data.id]));
    expect(result.current).toBeNull();
    act(() => usePathSession.getState().setHidden([]));
    expect(result.current).toBe(data);
  });

  it("is null while a filter has left the path out, and keeps the id for its return", () => {
    const { result } = renderHook(() => usePickedPath());
    pick(data.id);
    act(() => useDataPaths.getState().set([], [data]));
    expect(result.current).toBeNull();
    act(() => useDataPaths.getState().set([data], [data]));
    expect(result.current).toBe(data);
  });
});

describe("useWalkPath and the circles of the day row", () => {
  it("is the picked path, else the one the list shows", () => {
    const walk = renderHook(() => useWalkPath());
    const day = renderHook(() => useDayRowStops());
    expect(walk.result.current).toBe(saved);
    pick(data.id);
    expect(walk.result.current).toBe(data);
    expect(day.result.current).toBe(data.stops);
    pick(null);
    expect(walk.result.current).toBe(saved);
    expect(day.result.current).toBe(saved.stops);
  });
});
