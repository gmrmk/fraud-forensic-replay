import type { EntityMatch } from "./matches";
import { echoSelection } from "./selection-echo";
import { usePlayhead } from "../store/playhead";

/** The Inspector shows every field of the record and takes the focus. The clock and the camera stay where they are. */
export function showAllFields(match: EntityMatch): void {
  usePlayhead.getState().pause();
  echoSelection(match);
  // The panel is drawn by the next commit when nothing was selected before.
  requestAnimationFrame(() => document.querySelector<HTMLElement>('aside[aria-label="Inspector"]')?.focus());
}
