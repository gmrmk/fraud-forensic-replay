/**
 * The path rows of the right-click menu on one record: which of them there are, what each says, why one cannot be
 * pressed, and what a press does. While a path is drawn the one row is about that path. Else the rows are about the
 * saved paths, and about starting one.
 *
 * A record joins a saved path at its place in time, worked out from the path as it is stored at that moment, so
 * what another window stored since stays. A path being drawn keeps the order of the presses, as its strip does.
 *
 * What this file does not do: it draws nothing, and writes only through the path session and the marks store.
 */
import { MARK_LIMITS, sameRecord, type CustomPath, type RecordRef } from "../../lib/marks/types";
import { nextPathName } from "../../lib/marks/select";
import type { Check } from "../../lib/notes/types";
import { PATH_ROW, PATH_ROW_TIP, PATH_WHY } from "../../lib/tooltip-words/tag-menu";
import { PATH_WORDS } from "../../lib/tooltip-words/paths";
import { stopsWith } from "../../lib/trail";
import { useMarksStore } from "../../store/marks";
import type { RecordLookup } from "../notes/record-lookup";
import { usePathSession } from "./path-session";

export interface PathRow {
  /** The same while the menu is open, so the focus stays on a row whose label changes. */
  key: string;
  label: string;
  tip: string;
  /** Why the row cannot be pressed. */
  why?: string;
  /** In the list of all paths: the record is in this one. */
  checked?: boolean;
  /** A saved path answers; the path being drawn does not. */
  press?: () => Promise<Check<unknown>> | void;
  /** The press opens the list of all paths. */
  list?: boolean;
  /** The press hands the screen to the drawing strip, so the menu goes. */
  leaves?: boolean;
}

export function usePathRows(record: RecordRef, lookup: RecordLookup): { rows: PathRow[]; each: PathRow[] } {
  const paths = useMarksStore((s) => s.paths);
  const draft = usePathSession((s) => s.draft);

  const timeOf = (r: RecordRef): number | null => lookup(r)?.time ?? null;
  const holds = (stops: readonly RecordRef[]): boolean => stops.some((s) => sameRecord(s, record));
  const without = (stops: readonly RecordRef[]): RecordRef[] => stops.filter((s) => !sameRecord(s, record));
  const noTime = timeOf(record) === null ? PATH_WORDS.tips.noTime : undefined;
  const whyNotAdd = (stops: readonly RecordRef[]): string | undefined => noTime ?? (stops.length >= MARK_LIMITS.stopsMax ? PATH_WHY.full : undefined);

  if (draft !== null) {
    const held = holds(draft.stops);
    const row: PathRow = held
      ? { key: "draft", label: PATH_ROW.outOfNew, tip: PATH_ROW_TIP.out, press: () => usePathSession.getState().removeStop(draft.stops.findIndex((s) => sameRecord(s, record))) }
      : { key: "draft", label: PATH_ROW.addToNew, tip: PATH_ROW_TIP.add, why: whyNotAdd(draft.stops), press: () => void usePathSession.getState().addStop(record) };
    return { rows: [row], each: [] };
  }

  const start: PathRow = {
    key: "start",
    label: PATH_ROW.start,
    tip: PATH_ROW_TIP.start,
    why: noTime ?? (paths.length >= MARK_LIMITS.pathsPerScenario ? PATH_WORDS.tips.limit : undefined),
    leaves: true,
    press: () => {
      const session = usePathSession.getState();
      session.start(nextPathName(paths));
      session.addStop(record);
    },
  };

  const toggle = (path: CustomPath, label: string): PathRow => {
    const held = holds(path.stops);
    return {
      key: path.id,
      label,
      tip: held ? PATH_ROW_TIP.out : PATH_ROW_TIP.add,
      checked: held,
      why: held ? (path.stops.length <= MARK_LIMITS.stopsMin ? PATH_WHY.two : undefined) : whyNotAdd(path.stops),
      press: () =>
        useMarksStore.getState().updatePath(path.id, (now) => ({
          name: now.name,
          stops: held ? without(now.stops) : holds(now.stops) ? now.stops : stopsWith(now.stops, record, timeOf),
        })),
    };
  };

  if (paths.length === 0) return { rows: [start], each: [] };
  if (paths.length === 1) {
    const [path] = paths;
    const one = toggle(path, holds(path.stops) ? PATH_ROW.outOf(path.name) : PATH_ROW.addTo(path.name));
    return { rows: [{ ...one, checked: undefined }, start], each: [] };
  }
  return { rows: [{ key: "choose", label: PATH_ROW.choose, tip: PATH_ROW_TIP.choose, list: true }], each: [...paths.map((p) => toggle(p, p.name)), start] };
}
