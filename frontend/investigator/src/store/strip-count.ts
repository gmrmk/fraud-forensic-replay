/** Which of the strip's counts the arrows walk. Kept outside the strip so that the address can hold it. */
import { create } from "zustand";
import type { ActiveMatch } from "./matches";

export type StripList = "events" | "decisions" | "stops";
/** What stands open: the Matches, else the picked path's id. */
export type Under = ActiveMatch | string | null;

interface StripCountState {
  list: StripList;
  /** What stood open at the press. */
  under: Under;
  pick: (list: StripList, under: Under) => void;
}

export const useStripCount = create<StripCountState>((set) => ({
  list: "events",
  under: null,
  pick: (list, under) => set({ list, under }),
}));

/** The count that is lit where nothing was pressed. */
export const ownList = (under: Under): StripList => (typeof under === "string" ? "stops" : "events");

/** The lit count: what was pressed counts for what stood open then, so opening Matches or a path lights its own. */
export const litList = (s: StripCountState, under: Under): StripList => (s.under === under ? s.list : ownList(under));
