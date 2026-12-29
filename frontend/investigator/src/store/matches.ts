/** The one open Matches: a value or a rule, or null. The left list, the strip and the globe read it. */
import { create } from "zustand";
import { useLeftList } from "./left-list";
import { useTerminalRows } from "../components/match/terminal-rows";
import type { MatchableField } from "../lib/matches";

/** Field mode lists the records with field=value (a press on a count); rule mode shows the rule,
 *  what it read and the decision's events (a press on a risk indicator). */
export type ActiveMatch =
  | { mode: "field"; field: MatchableField; value: string }
  | { mode: "rule"; decisionId: string };

export interface MatchesState {
  active: ActiveMatch | null;
  open: (field: MatchableField, value: string) => void;
  openRule: (decisionId: string) => void;
  /** As `open` and `openRule`, but the press on what is already open closes it. */
  toggle: (field: MatchableField, value: string) => void;
  toggleRule: (decisionId: string) => void;
  close: () => void;
}

export const useMatches = create<MatchesState>((set, get) => ({
  active: null,
  open: (field, value) => {
    const next: ActiveMatch = { mode: "field", field, value };
    // A folded list would hide what was just opened.
    useLeftList.getState().setFolded(false);
    // The case holds only its own card's visits to a terminal, so the other cards' rows are asked for.
    if (field === "terminal_id") useTerminalRows.getState().load(value);
    set({ active: next });
  },
  openRule: (decisionId) => {
    useLeftList.getState().setFolded(false);
    set({ active: { mode: "rule", decisionId } });
  },
  toggle: (field, value) => {
    const a = get().active;
    if (a?.mode === "field" && a.field === field && a.value === value) get().close();
    else get().open(field, value);
  },
  toggleRule: (decisionId) => {
    const a = get().active;
    if (a?.mode === "rule" && a.decisionId === decisionId) get().close();
    else get().openRule(decisionId);
  },
  close: () => set({ active: null }),
}));
