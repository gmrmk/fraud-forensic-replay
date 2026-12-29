/** The records that stay lit while something is open: the matches, else the stops of the picked path. */
import { useMemo } from "react";
import { usePickedPath } from "../components/paths/path-session";
import { recordKey } from "../lib/marks/types";
import { useMatchSet } from "./match-set";

/** Null: everything is lit. */
export function useLitKeys(): ReadonlySet<string> | null {
  const matches = useMatchSet();
  const path = usePickedPath();
  const stops = useMemo(() => (path ? new Set(path.stops.map(recordKey)) : null), [path]);
  return matches?.keys ?? stops;
}
