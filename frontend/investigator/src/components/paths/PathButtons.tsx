/**
 * Join pinned, at the foot of the side Paths. It makes a path of the pinned records in time order (a copy: a later
 * pin or unpin does not change it) and shows how many stops a press makes. It is there from two pinned records on. It
 * is not available while a path is being drawn and at the limit of 20 paths; both say why in its tooltip.
 *
 * While it is not available it is `aria-disabled` and coloured faint, never faded and never natively disabled, so its
 * tooltip still shows the reason; the press is ignored in code. One press makes one path: a second press while the
 * first is saving does nothing. The store names the path.
 */
import { useRef, type ReactElement } from "react";
import { tip } from "../ui/Tip";
import { usePathSession } from "./path-session";
import { MARK_LIMITS, type RecordRef } from "../../lib/marks/types";
import { joinPinned } from "../../lib/marks/select";
import { PATH_WORDS } from "../../lib/tooltip-words/paths";
import { useCaseLookup, useMarksStore } from "../../store/marks";

export function PathButtons(): ReactElement | null {
  const nodes = useMarksStore((s) => s.nodes);
  const pathCount = useMarksStore((s) => s.paths.length);
  const drawing = usePathSession((s) => s.draft !== null);
  const lookup = useCaseLookup();
  const busy = useRef(false);

  const stops = joinPinned(nodes, lookup);
  if (stops === null) return null;
  const why = drawing ? PATH_WORDS.tips.drawingBusy : pathCount >= MARK_LIMITS.pathsPerScenario ? PATH_WORDS.tips.limit : null;

  async function press(made: RecordRef[]): Promise<void> {
    if (why !== null || busy.current) return;
    busy.current = true;
    try {
      await useMarksStore.getState().createPath(made);
    } finally {
      busy.current = false;
    }
  }

  return (
    <button
      type="button"
      data-join-pinned
      aria-disabled={why !== null}
      onClick={() => void press(stops)}
      {...tip([why ?? PATH_WORDS.tips.joinPinned])}
      className={`ml-6 mt-2 flex h-[22px] items-center gap-2 border border-[color:var(--hairline)] px-2 font-mono text-[9px] uppercase tracking-[0.12em] outline-none focus-visible:ring-1 focus-visible:ring-signal${why === null ? " hover:bg-text/10" : ""}`}
      style={{ color: why === null ? "var(--text)" : "var(--text-faint)" }}
    >
      <span>{PATH_WORDS.labels.joinPinned}</span>
      <span className="text-[10px] tabular-nums tracking-normal text-muted">{stops.length}</span>
    </button>
  );
}
