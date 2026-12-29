/** The words of a tag's list. What all its rows have in common is said once, over them; each row says what tells it
 *  from the others. Pure. */
import { landingOf, type BootFocusRows } from "../../lib/boot-focus";
import type { Decision } from "../../lib/decisions";
import { decisionsIn, type MatchSet } from "../../lib/match-set";
import { plainCase } from "../../lib/plain-case";
import type { ScenarioNode } from "../../lib/scenarios";
import { longNameOf } from "../notes/record-lookup";
import { queuedEventId } from "../verdict/badge-sources";

export interface TagWords {
  /** Whom every decision is about, or the rule that every waiting event was queued by; "" where they differ. */
  shared: string;
  /** A decision's row, by record key: what it was made on, or whom it is about where that differs, and its answer. */
  rows: ReadonlyMap<string, { place: string; state: string }>;
}

const onlyOne = (words: readonly string[]): string => (new Set(words).size === 1 ? words[0] : "");

export function tagWords(set: MatchSet, nodes: readonly ScenarioNode[], rules: readonly Decision[], data: BootFocusRows): TagWords {
  const decisions = decisionsIn(set.rows, nodes);
  if (set.noun === "events") {
    const labels = set.rows.map((r) => rules.find((d) => queuedEventId(d) === r.record.id)?.rule.label ?? "");
    return { shared: onlyOne(labels), rows: new Map() };
  }
  const shared = onlyOne([...decisions.values()].map((d) => d.target));
  const rows = new Map(
    [...decisions].map(([key, d]) => {
      const madeOn = shared && d.events.length > 0 ? landingOf(d, nodes, data) : null;
      return [key, { place: madeOn ? longNameOf(madeOn) : d.target, state: plainCase(d.word) }];
    }),
  );
  return { shared, rows };
}
