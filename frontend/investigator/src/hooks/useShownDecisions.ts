/**
 * The decisions of the loaded case, as the screen reads them: the globe's tags and the strip's steps
 * take this one list, so what one of them leaves out the other leaves out too.
 */
import { useMemo } from "react";
import { drawRecordOf, isShown } from "../lib/marks/draw";
import { decisionInSolo } from "../lib/solo";
import { overlaysOf } from "../lib/verdicts";
import { useShowInputs } from "../store/marks";
import { usePivotData } from "../store/pivot-data";
import { useSchema } from "../store/schema";
import { useSoloIds } from "./useSoloIds";

export function useShownDecisions() {
  const nodes = useSchema((s) => s.nodes);
  const entities = usePivotData((s) => s.entities);
  const show = useShowInputs();
  const solo = useSoloIds();
  // The records the Layers switches leave: the list itself with nothing hidden (the one function, lib/marks/draw).
  const shownEntities = useMemo(() => {
    const kept = entities.filter((entity) => isShown(drawRecordOf({ kind: "entity", entity }), show));
    return kept.length === entities.length ? entities : kept;
  }, [entities, show]);
  // Every decision, hidden ones included: a decision that is hidden still works its events.
  const all = useMemo(() => overlaysOf(entities, nodes), [entities, nodes]);
  const decisions = useMemo(() => {
    const shown = overlaysOf(shownEntities, nodes);
    return solo === null ? shown : shown.filter((d) => decisionInSolo(solo, d));
  }, [shownEntities, nodes, solo]);
  return { shownEntities, all, decisions };
}
