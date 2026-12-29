import { beforeEach, describe, expect, it } from "vitest";
import { useDataPaths } from "./data-paths";
import type { DataPath } from "../lib/data-paths";

const path = (id: string) => ({ id }) as DataPath;

beforeEach(() => useDataPaths.setState({ paths: [], all: [] }));

describe("useDataPaths", () => {
  it("holds what the globe can draw now and the whole story's, apart", () => {
    const a = path("data:auth:a");
    const b = path("data:auth:b");
    useDataPaths.getState().set([a], [a, b]);
    expect(useDataPaths.getState().paths).toEqual([a]);
    expect(useDataPaths.getState().all).toEqual([a, b]);
    useDataPaths.getState().set([], []);
    expect(useDataPaths.getState()).toMatchObject({ paths: [], all: [] });
  });
});
