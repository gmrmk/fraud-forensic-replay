/**
 * New path, on the line of the sides while the side is Paths. It starts a draft under the next default name and
 * leaves the rest to the drawing strip. While a draft is open, or at the limit of saved paths, it is
 * `aria-disabled` and faint, not natively disabled, so that its tooltip still says why.
 */
import { MARK_LIMITS } from "../../lib/marks/types";
import { nextPathName } from "../../lib/marks/select";
import { PATH_WORDS } from "../../lib/tooltip-words/paths";
import { useMarksStore } from "../../store/marks";
import { tip } from "../ui/Tip";
import { usePathSession } from "./path-session";

export function NewPathButton() {
  const paths = useMarksStore((s) => s.paths);
  const drawing = usePathSession((s) => s.draft !== null);
  const start = usePathSession((s) => s.start);
  const why = drawing ? PATH_WORDS.tips.drawingBusy : paths.length >= MARK_LIMITS.pathsPerScenario ? PATH_WORDS.tips.limit : null;
  return (
    <button
      type="button"
      data-new-path
      aria-disabled={why !== null}
      onClick={() => why === null && start(nextPathName(paths))}
      {...tip([why ?? PATH_WORDS.tips.newPath])}
      className="rounded px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.22em] whitespace-nowrap bg-[rgb(var(--panel-floor)/0.7)] text-[color:var(--text)] aria-disabled:text-[color:var(--text-faint)]"
    >
      {PATH_WORDS.labels.newPath}
    </button>
  );
}
