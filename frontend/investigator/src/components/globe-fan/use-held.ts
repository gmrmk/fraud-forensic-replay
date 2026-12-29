/**
 * Which of some records carry the map's small red dot at the playhead. A rule fired on such a record, or a decision
 * that is not a pass names it; it has been reached; and it is of a kind the story's manifest names, the only dots
 * the map puts the red dot on. The answer changes only when the set does, so a playing clock redraws nothing else.
 */
import { useMemo } from "react";
import { alarmedRecords, overlaysOf } from "../../lib/verdicts";
import { useDecisionData } from "../../store/decision-data";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import type { RecordInfo } from "../notes/record-lookup";

export function useHeld(infos: readonly RecordInfo[]): (info: RecordInfo) => boolean {
  const entities = usePivotData((s) => s.entities);
  const nodes = useSchema((s) => s.nodes);
  const decisions = useDecisionData((s) => s.all);
  const overlays = useMemo(() => overlaysOf(entities, nodes), [entities, nodes]);
  const fired = useMemo(() => decisions.flatMap((d) => d.triggerEntityIds), [decisions]);
  const ids = usePlayhead((s) => {
    const held = new Set(alarmedRecords(overlays, fired, s.playhead));
    return infos.flatMap(({ match, time }) => (match.kind === "entity" && (time ?? 0) <= s.playhead && held.has(match.entity.id) ? [match.entity.id] : [])).join("\n");
  });
  const set = new Set(ids.split("\n"));
  return ({ match }) => match.kind === "entity" && set.has(match.entity.id);
}
