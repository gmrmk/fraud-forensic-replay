/**
 * SrAnnouncer - a visually hidden aria-live="polite" region that says what the open Matches hold, and
 * the new place after each step through them.
 *
 * Mounted once, in App. It says the head when a set opens or its count changes, "Match i of n" at a
 * step, and "Matches closed". Nothing is said on mount, or at each tick while the case plays or is
 * scrubbed. The text is written straight to the node, so no state is set from an effect.
 *
 * sr-only: an absolute 1×1 clip rect, unseen but kept in the accessibility tree (display:none and
 * visibility:hidden would drop it).
 */
import { useEffect, useRef } from "react";
import { useMatches } from "../store/matches";
import { useMatchSet } from "../store/match-set";
import { useDecisionData } from "../store/decision-data";
import { usePlayhead } from "../store/playhead";
import { useSelection } from "../store/selection";
import { currentIndex } from "../lib/match-set";
import { recordKey } from "../lib/marks/types";
import { plainCase } from "../lib/plain-case";
import { attributeWords } from "./match/MatchHead";
import { linkFromSelected } from "./notes/record-lookup";

const SR_ONLY: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0,0,0,0)",
  whiteSpace: "nowrap",
  border: 0,
};

const counted = (n: number, noun: string) => `${n.toLocaleString("en-US")} ${noun}`;

/** The open Matches' head as one line, or null while none is open. */
function useHead(set: ReturnType<typeof useMatchSet>): string | null {
  const active = useMatches((s) => s.active);
  const decisions = useDecisionData((s) => s.all);
  if (!set || !active) return null;
  let name: string;
  if (active.mode === "rule") name = plainCase(decisions.find((d) => d.id === active.decisionId)?.verdict ?? "");
  else {
    const words = attributeWords(active.field, active.value, set);
    name = `${words.label} ${words.value}`;
  }
  const n = set.rows.length;
  return [name, counted(n, n === 1 ? "match" : "matches"), ...set.holders.map((h) => counted(h.n, h.noun))].join(", ");
}

export function SrAnnouncer() {
  const ref = useRef<HTMLDivElement>(null);
  const set = useMatchSet();
  const head = useHead(set);
  const link = linkFromSelected(useSelection((s) => s.selected));
  const playhead = usePlayhead((s) => (s.isPlaying || s.isScrubbing ? null : s.playhead));
  // The current row's place; null while the case moves, when no place is said.
  const at = set && playhead !== null ? currentIndex(set, link && recordKey(link), playhead) : null;
  const said = useRef({ head, at });

  useEffect(() => {
    const before = said.current;
    said.current = { head, at: at ?? before.at };
    const node = ref.current!;
    if (head !== before.head) node.textContent = head ?? "Matches closed";
    else if (set && at !== null && at >= 0 && at !== before.at) node.textContent = `Match ${at + 1} of ${set.rows.length}`;
  }, [head, at, set]);

  return <div ref={ref} role="status" aria-live="polite" aria-atomic="true" style={SR_ONLY} />;
}
