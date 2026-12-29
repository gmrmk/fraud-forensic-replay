/** Which side the left list shows and whether it is folded. Held for this visit only. */
import { create } from "zustand";
import type { StoreApi, UseBoundStore } from "zustand";

export type Side = "story" | "paths" | "yours";

interface LeftListState {
  /** Null: the story's default side. */
  side: Side | null;
  folded: boolean;
  setSide(s: Side): void;
  setFolded(on: boolean): void;
}

export const useLeftList: UseBoundStore<StoreApi<LeftListState>> = create<LeftListState>((set) => ({
  side: null,
  folded: false,
  setSide: (side) => set({ side }),
  setFolded: (folded) => set({ folded }),
}));
