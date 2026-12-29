/**
 * The open Matches as one set for the list, the strip, the Timeline and the globe. It never reads the
 * playhead, so a tick of playback builds nothing.
 */
import { useTerminalRows } from "../components/match/terminal-rows";
import { fieldMatchSet, ruleMatchSet, tagMatchSet, type MatchNouns, type MatchSet } from "../lib/match-set";
import type { Decision } from "../lib/decisions";
import { withExtraTransactions } from "../lib/matches";
import type { ScenarioNode } from "../lib/scenarios";
import type { Transaction } from "../types";
import { useDecisionData } from "./decision-data";
import { useMatches, type ActiveMatch } from "./matches";
import { usePivotData, type PivotDataState } from "./pivot-data";
import { useSchema } from "./schema";

type Inputs = [ActiveMatch | null, PivotDataState, Decision[], Transaction[] | undefined, MatchNouns | null, ScenarioNode[]];

// The last set built. Many components ask for it at once, and a set over a thousand records is not
// built once for each of them.
let held: { inputs: Inputs; set: MatchSet | null } | null = null;

function build(...[active, data, decisions, extra, nouns, nodes]: Inputs): MatchSet | null {
  if (active === null) return null;
  const context = { ...data, places: [] };
  if (active.mode === "rule") {
    const decision = decisions.find((d) => d.id === active.decisionId);
    return decision ? ruleMatchSet(decision, context) : null;
  }
  if (active.mode === "tag") return tagMatchSet(active.ids, context, nodes);
  return fieldMatchSet(active.field, active.value, extra ? withExtraTransactions(context, extra) : context, nouns, active.kind);
}

/** The same inputs give the same object, so every reader of a render holds one set. */
function setFor(...inputs: Inputs): MatchSet | null {
  if (!held || inputs.some((v, i) => v !== held!.inputs[i])) held = { inputs, set: build(...inputs) };
  return held.set;
}

/** Null when no Matches is open, and for a rule that no decision of the story has. */
export function useMatchSet(): MatchSet | null {
  const active = useMatches((s) => s.active);
  const data = usePivotData();
  const decisions = useDecisionData((s) => s.all);
  // The rows of other cards belong to a terminal's matches alone.
  const extra = useTerminalRows((s) =>
    active?.mode === "field" && active.field === "terminal_id" ? s.rows[active.value] : undefined,
  );
  const nouns = useSchema((s) => s.matchNouns);
  const nodes = useSchema((s) => s.nodes);
  return setFor(active, data, decisions, extra, nouns, nodes);
}
