/**
 * The Paths side of the left list: the paths the data holds, kind by kind, then the investigator's own, then Join
 * pinned. A press on a row picks the path, which opens it here to its stops and lights it on the map; one is open at
 * a time. A square switches a line without opening anything.
 */
import { memo, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { GROUP_ROWS, groupPaths, lineOn, switchGroup, switchLine, type DataPath, type PathGroup } from "../../lib/data-paths";
import { kindOnPanelVar, paletteForKind } from "../../lib/entity-palette";
import { titleLabel } from "../../lib/plain-case";
import { PATH_WORDS, lineName, linesName, morePaths } from "../../lib/tooltip-words/paths";
import { useDataPaths } from "../../store/data-paths";
import { useStoryInk } from "../../store/kind-ink";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useSchema } from "../../store/schema";
import { KIND_SLOT } from "../../theme/entity-mapping";
import { useOnMenu } from "../LayerRow";
import { tip } from "../ui/Tip";
import { PathButtons } from "./PathButtons";
import { LineSquare, PathRow, PathStops } from "./PathRow";
import { usePathSession } from "./path-session";
import { YourPaths } from "./YourPaths";

/** Writes what a square's press gives. The switch of a kind and the paths that are off stand in two stores. */
function apply(kind: string, next: { kindOn: boolean; hidden: string[] }) {
  const layers = useLayers.getState();
  if ((layers.pathKinds[kind] === true) !== next.kindOn) layers.togglePath(kind);
  usePathSession.getState().setHidden(next.hidden);
}

/**
 * The rows of one kind. `group` holds the paths a filter has left in, which are the rows; `whole` holds every path
 * of the kind, and the squares go by it: a line of a path that is filtered out now must not be on when it is back.
 */
function KindRows({ group, whole, color }: { group: PathGroup; whole: PathGroup; color: string }) {
  const pathKinds = useLayers((s) => s.pathKinds);
  const hidden = usePathSession((s) => s.hidden);
  const picked = usePathSession((s) => s.picked);
  const box = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);
  // A path that is picked elsewhere can stand under the rows that are shown. They stay when it is let go.
  if (!all && group.folded && group.paths.findIndex((p) => p.id === picked) >= GROUP_ROWS) setAll(true);
  const rows = all ? group.paths : group.paths.slice(0, GROUP_ROWS);

  const isOn = (p: DataPath) => lineOn(p, pathKinds, hidden);
  const some = whole.paths.some(isOn);
  const every = whole.paths.every(isOn);
  // One square is enough for a long kind, and for one path whose kind's name stands over it.
  const ownSquares = !whole.folded && !(whole.named && whole.paths.length === 1);

  // A kind without places has no miles, and its line is drawn on the Timeline alone.
  const place = whole.paths[0].miles === null ? "the Timeline" : undefined;

  const press = (p: DataPath) => {
    const open = p.id === picked;
    usePathSession.getState().pick(open ? null : p.id);
    if (!open && !isOn(p)) apply(p.kind, switchLine(p, whole, pathKinds, hidden));
  };

  const showAll = () => {
    flushSync(() => setAll(true));
    // The button is gone, so the first new row has the focus.
    box.current?.querySelectorAll<HTMLElement>("[data-path-row]")[GROUP_ROWS]?.focus({ preventScroll: true });
  };

  return (
    <div ref={box}>
      {whole.named ? (
        <div data-path-group className="flex h-[24px] items-center">
          <span className="min-w-0 flex-1 truncate pl-3 font-mono text-[9px] uppercase tracking-[0.12em] text-muted">{titleLabel(whole.label)}</span>
          <span className="h-full w-[25px] shrink-0">
            <LineSquare name={linesName(whole.label)} on={every || (some && "mixed")} color={color} place={place} onPress={() => apply(whole.kind, switchGroup(whole, pathKinds, hidden))} />
          </span>
        </div>
      ) : null}
      {rows.map((p) => (
        <PathRow
          key={p.id}
          path={p}
          countries={p.countries}
          miles={p.miles}
          color={color}
          place={place}
          open={p.id === picked}
          onPress={() => press(p)}
          square={ownSquares ? <LineSquare name={lineName(p.name)} on={isOn(p)} color={color} place={place} onPress={() => apply(p.kind, switchLine(p, whole, pathKinds, hidden))} /> : null}
        >
          {p.id === picked ? <PathStops path={p} /> : null}
        </PathRow>
      ))}
      {rows.length < group.paths.length ? (
        <button
          type="button"
          data-more-paths
          onClick={showAll}
          {...tip([PATH_WORDS.tips.morePaths])}
          className="block h-[24px] w-full pl-6 text-left font-mono text-[10px] text-muted hover:bg-text/10 focus-visible:![outline-offset:-2px]"
        >
          {morePaths(group.paths.length - rows.length)}
        </button>
      ) : null}
    </div>
  );
}

// Memoised: the list round it is drawn again at every frame of play, and no row here follows the playhead.
export const PathsSide = memo(function PathsSide() {
  const paths = useDataPaths((s) => s.paths);
  const all = useDataPaths((s) => s.all);
  const nodes = useSchema((s) => s.nodes);
  const hasOwn = useMarksStore((s) => s.paths.length > 0);
  const onMenu = useOnMenu();
  const ink = useStoryInk();
  const groups = useMemo(() => groupPaths(paths, nodes), [paths, nodes]);
  const wholes = useMemo(() => groupPaths(all, nodes), [all, nodes]);
  // As the map draws the line: a built-in kind in its slot's shade for a panel, a story's own kind in its colour,
  // stepped until it reads on the list.
  const colorOf = (kind: string) => (kind in KIND_SLOT ? `var(${kindOnPanelVar(kind)})` : onMenu(ink.get(kind)?.mark ?? paletteForKind(kind).hex));
  return (
    // The list has no dialog round it, so this takes the focus when the row that had it goes. The list cuts off
    // what stands outside it, so the ring is drawn inside. The shade at the foot says that more lies below. The
    // browser's own scroll anchoring is off: it would fight the scrolling to an opened row.
    <div
      data-paths-side
      tabIndex={-1}
      role="group"
      aria-label="Paths"
      className="foot-cue relative min-h-0 overflow-y-auto pb-2 [overflow-anchor:none] focus-visible:![outline-offset:-2px]"
    >
      {groups.map((g) => (
        <KindRows key={g.kind} group={g} whole={wholes.find((w) => w.kind === g.kind) ?? g} color={colorOf(g.kind)} />
      ))}
      {groups.length === 0 && !hasOwn ? <div className="px-3 py-1 font-mono text-[10px] text-muted">{PATH_WORDS.labels.noPaths}</div> : null}
      <div className={groups.length > 0 && hasOwn ? "mt-2.5" : undefined}>
        <YourPaths />
      </div>
      <PathButtons />
    </div>
  );
});
