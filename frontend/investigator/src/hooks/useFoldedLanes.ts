import { useMemo } from "react";
import { useLayers } from "../store/layers";
import { useTallWindow } from "./useTallWindow";

/** The ids of the lanes that stand folded: the saved ones. While nothing is saved, all of the story's in a window of
 *  800 px or less, where they take the room of the rows' list, and none in a higher one. */
export function useFoldedLanes(lanes: readonly { id: string }[]): readonly string[] {
  const saved = useLayers((s) => s.collapsedLanes);
  const tall = useTallWindow();
  return useMemo(() => saved ?? (tall ? [] : lanes.map((l) => l.id)), [saved, tall, lanes]);
}
