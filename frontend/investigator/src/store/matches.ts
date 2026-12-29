/** The one open Matches: a value, a rule or a tag, or null. The left list, the strip and the globe read it. */
import { create } from "zustand";
import { useLeftList } from "./left-list";
import { usePlayhead } from "./playhead";
import { useTerminalRows } from "../components/match/terminal-rows";
import type { MatchableField } from "../lib/matches";

/** Field mode lists the records with field=value (a press on a count), or those of one kind (a press on
 *  a row of the Inspector's Shared Values); rule mode shows the rule,
 *  what it read and the decision's events (a press on a risk indicator); tag mode lists the records
 *  that a tag on the globe counts (a press on the tag). */
export type ActiveMatch =
  | { mode: "field"; field: MatchableField; value: string; kind?: string }
  | { mode: "rule"; decisionId: string }
  | { mode: "tag"; ids: readonly string[] };

export interface MatchesState {
  active: ActiveMatch | null;
  /** Where the clock stood at the last opening. */
  openedAt: number | null;
  open: (field: MatchableField, value: string, kind?: string) => void;
  openRule: (decisionId: string) => void;
  openTag: (ids: readonly string[]) => void;
  /** As the three above, but the press on what is already open closes it. */
  toggle: (field: MatchableField, value: string, kind?: string) => void;
  toggleRule: (decisionId: string) => void;
  toggleTag: (ids: readonly string[]) => void;
  close: () => void;
}

function show(active: ActiveMatch): void {
  // A folded list would hide what was just opened.
  useLeftList.getState().setFolded(false);
  useMatches.setState({ active, openedAt: usePlayhead.getState().playhead });
}

export const useMatches = create<MatchesState>((set, get) => ({
  active: null,
  openedAt: null,
  open: (field, value, kind) => {
    // The case holds only its own card's visits to a terminal, so the other cards' rows are asked for.
    if (field === "terminal_id") useTerminalRows.getState().load(value);
    show({ mode: "field", field, value, kind });
  },
  openRule: (decisionId) => show({ mode: "rule", decisionId }),
  openTag: (ids) => show({ mode: "tag", ids }),
  toggle: (field, value, kind) => {
    const a = get().active;
    if (a?.mode === "field" && a.field === field && a.value === value && a.kind === kind) get().close();
    else get().open(field, value, kind);
  },
  toggleRule: (decisionId) => {
    const a = get().active;
    if (a?.mode === "rule" && a.decisionId === decisionId) get().close();
    else get().openRule(decisionId);
  },
  toggleTag: (ids) => {
    const a = get().active;
    if (a?.mode === "tag" && a.ids.join() === ids.join()) get().close();
    else get().openTag(ids);
  },
  close: () => set({ active: null }),
}));
