/**
 * The paths of the data, pushed by App. Two lists, because a filter narrows what can be drawn while a
 * square of the list still switches the whole kind.
 */
import { create } from "zustand";
import type { StoreApi, UseBoundStore } from "zustand";
import type { DataPath } from "../lib/data-paths";

interface DataPathsState {
  /** What the globe can draw now. */
  paths: readonly DataPath[];
  /** The whole story's, before solo and Layers narrow them. */
  all: readonly DataPath[];
  set(paths: readonly DataPath[], all: readonly DataPath[]): void;
}

export const useDataPaths: UseBoundStore<StoreApi<DataPathsState>> = create<DataPathsState>((set) => ({
  paths: [],
  all: [],
  set: (paths, all) => set({ paths, all }),
}));
