/**
 * The hooks both layers of the investigator's marks share: the views to draw (the model's marks read
 * through the one function), and which records have their window open. Each selects raw slices and
 * derives with `useMemo`, so a value keeps its identity until a slice it reads changes. The views
 * change with the playhead (the one function reads it); nothing else here does.
 *
 * A stop of a drawn path has the path's circle as its one mark, so it draws no mark here: on the globe for the
 * picked path or, with none picked, for every drawn one, on the Timeline only for the stops whose circles stand over the chart by day. While Matches is open the
 * circles rest, all but those of the path being drawn, and the marks stand again.
 *
 * What this file does not do: it holds no rule of whether a record is drawn (`markViews` reads
 * `drawState`), builds no lookup, reads no clock but the playhead through `useDrawInputs`, and draws
 * nothing.
 */
import { useMemo } from "react";
import type { RecordLookup } from "../notes/record-lookup";
import { useDrawInputs, useMarksStore, useYourMarks } from "../../store/marks";
import { useMatches } from "../../store/matches";
import { usePivotStore } from "../../store/pivot";
import { useSchema } from "../../store/schema";
import { isOverlayNode } from "../../lib/verdicts";
import { canonicalKind, recordKey } from "../../lib/marks/types";
import type { YourMark } from "../../lib/marks/select";
import { useDayRowStops, usePathSession, usePickedPath } from "../paths/path-session";
import { kindLabelOf, markViews, withoutCircled, type MarkView } from "./mark-views";

export interface MarkViewsOf {
  /** The model's marked records of the story, pinned first (the halo of a globe ring reads their matches). */
  marks: YourMark[];
  /** What to draw: one view for each mark that either surface draws now. */
  views: MarkView[];
}

/** The views of the investigator's marks over `lookup`, for the playhead and the switches as they stand. */
export function useMarkViews(lookup: RecordLookup): MarkViewsOf {
  const marks = useYourMarks(lookup);
  const d = useDrawInputs();
  const nodes = useSchema((s) => s.nodes);
  const paths = useMarksStore((s) => s.paths);
  const hidden = usePathSession((s) => s.hidden);
  const draft = usePathSession((s) => s.draft?.stops);
  const picked = usePickedPath();
  const resting = useMatches((s) => s.active !== null);
  const day = useDayRowStops();
  const circled = useMemo(() => {
    const drawn = resting ? [] : picked ? [picked] : paths.filter((p) => !hidden.includes(p.id));
    return {
      globe: new Set([...drawn.flatMap((p) => p.stops), ...(draft ?? [])].map(recordKey)),
      // The stops of that row are the draft's while it holds one, else those of a path, and only a path rests.
      timeline: new Set((resting && !draft?.length ? [] : (day ?? [])).map(recordKey)),
    };
  }, [paths, hidden, picked, resting, draft, day]);
  const views = useMemo(() => {
    // A decision kind draws as a capsule, not a dot: its mark takes the plate alone.
    const decisionKinds = new Set(nodes.filter(isOverlayNode).map((n) => n.kind));
    const all = markViews(
      marks,
      d,
      (kind) => decisionKinds.has(canonicalKind(kind)),
      (kind) => kindLabelOf(kind, nodes),
    );
    return withoutCircled(all, circled);
  }, [marks, d, nodes, circled]);
  return useMemo(() => ({ marks, views }), [marks, views]);
}

/** The `recordKey` of every record whose own window is open. */
export function useOpenRecordKeys(): ReadonlySet<string> {
  const windows = usePivotStore((s) => s.windows);
  return useMemo(() => {
    const keys = new Set<string>();
    for (const w of windows) if (w.kind === "record") keys.add(recordKey(w.record));
    return keys;
  }, [windows]);
}
