/** What the investigator put on a record, for the parts that draw a stop: its decision and reason, its pin, its notes. */
import { useMemo } from "react";
import type { RecordRef } from "../../lib/marks/types";
import { stopFacts, type StopFacts } from "../../lib/trail";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";

/** From a record to its facts. The function changes only with the story's nodes and notes. */
export function useStopFacts(): (r: RecordRef) => StopFacts {
  const nodes = useMarksStore((s) => s.nodes);
  const notes = useNotesStore((s) => s.notes);
  const marksScenario = useMarksStore((s) => s.scenario);
  const notesScenario = useNotesStore((s) => s.scenario);
  const scenario = marksScenario ?? notesScenario ?? "";
  return useMemo(() => stopFacts(scenario, nodes, notes), [scenario, nodes, notes]);
}
