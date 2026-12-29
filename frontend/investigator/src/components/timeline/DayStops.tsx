/**
 * The circles of one path in a row of their own over the chart by day, each over its day on the chart's own scale:
 * the path being drawn, else the one that is walked. While Matches is open only a path being drawn has circles, and the
 * row keeps its room. Up to five that would touch stand beside each other, and more are
 * one plate (see `day-stops`). The row is 22 px high as long as a path is shown, so the bar keeps its height while the
 * Timeline zooms. A press goes to the stop, on a plate to its first; a right press asks for the menu, on a plate with
 * all of them. The row is one Tab stop: Left and Right go along the stops in the order of time, Home and End to the
 * ends, also inside a plate, where Enter goes to the stop the arrows are at.
 *
 * The playhead is read only as how many of the stops it has passed, so the row is drawn again when it passes one and
 * not at every frame. A stop outside the window of the Timeline is not drawn.
 */
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { groupsOf, placesOf, useDayRowPath } from "./day-stops";
import { PITCH } from "../paths/disc-rows";
import { StopDisc } from "../paths/StopDisc";
import { StopPlate } from "../paths/StopPlate";
import { DRAFT_ID, drawnPaths } from "../paths/path-geometry";
import { plateWords } from "../paths/plate-words";
import { useDayRowStops, usePathSession, usePickedPath } from "../paths/path-session";
import { useStopFacts } from "../paths/stop-facts";
import { showTipOn, tip } from "../ui/Tip";
import { useMoment } from "../../hooks/useMoment";
import { selectionId } from "../../lib/case-events";
import { isDataPathId } from "../../lib/data-paths";
import { goToStop } from "../../lib/go-to-stop";
import { pathStops, type PathStopView } from "../../lib/marks/select";
import { recordKey } from "../../lib/marks/types";
import type { TimelineProjector } from "../../lib/timeline-projector";
import { plateLabel, rowName } from "../../lib/tooltip-words/paths";
import { useCaseLookup, useMarksStore, useShowInputs } from "../../store/marks";
import { useMatches } from "../../store/matches";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { openTagMenuFrom } from "../../store/tag-menu";

const NONE: readonly PathStopView[] = [];
const timeOf = (s: PathStopView): number => s.info?.time ?? 0;

interface Props {
  /** The bar's own projector over the window the Timeline shows. */
  project: TimelineProjector;
  /** The row's width in chrome px; a test gives it, else it is measured. */
  width?: number;
}

export const DayStops = memo(function DayStops({ project, width: given }: Props) {
  const rowPath = useDayRowPath();
  const saved = useMarksStore((s) => s.paths);
  const scenario = useMarksStore((s) => s.scenario);
  const draft = usePathSession((s) => s.draft);
  const hidden = usePathSession((s) => s.hidden);
  const chosen = usePathSession((s) => s.chosen);
  const picked = usePickedPath();
  const resting = useMatches((s) => s.active !== null);
  const held = useDayRowStops() !== null;
  const pointed = usePathSession((s) => s.pointed);
  const point = usePathSession((s) => s.point);
  const selected = useSelection((s) => selectionId(s.selected));
  const lookup = useCaseLookup();
  const show = useShowInputs();
  const nodes = useSchema((s) => s.nodes);
  const clock = useMoment();
  const facts = useStopFacts();

  const drawn = useMemo(
    () => drawnPaths(saved, hidden, draft, chosen, scenario ?? "", { picked, resting }).find((d) => d.path.id === rowPath),
    [saved, hidden, draft, chosen, scenario, picked, resting, rowPath],
  );
  const stops = useMemo(() => (drawn ? pathStops(drawn.path, lookup, show) : NONE), [drawn, lookup, show]);
  const { domainMin, domainMax } = project;
  const inRow = useMemo(
    () =>
      stops
        .filter((s) => s.onTimeline && timeOf(s) >= domainMin && timeOf(s) <= domainMax)
        .sort((a, b) => timeOf(a) - timeOf(b) || a.n - b.n),
    [stops, domainMin, domainMax],
  );
  const passed = usePlayhead((s) => (s.maxTime > s.minTime ? inRow.filter((x) => timeOf(x) <= s.playhead).length : inRow.length));

  const [measured, setMeasured] = useState(0);
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = (): void => setMeasured(el.clientWidth);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const width = given ?? measured;

  // The stop the arrows or the focus are at, and whether an arrow brought them there: inside a plate the button
  // stays, and only its words and where Enter goes change.
  const [at, setAt] = useState<{ n: number; byArrow: boolean } | null>(null);
  const moved = useRef(false);
  const row = useRef<HTMLDivElement | null>(null);
  const hold = useCallback(
    (el: HTMLDivElement | null) => {
      row.current = el;
      return measure(el);
    },
    [measure],
  );
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const button = row.current?.querySelector<HTMLElement>('[tabindex="0"]');
    if (button && button === document.activeElement) showTipOn(button);
    else button?.focus();
  });

  // A row with stops and no path to name is one that rests under an open Matches: the bar must not move.
  if (rowPath === null) return held ? <div data-day-stops-room className="h-[22px]" /> : null;

  const current =
    (at && inRow.find((s) => s.n === at.n)) ?? inRow.find((s) => s.record.id === selected) ?? inRow[0];
  const marks = inRow.map((s) => ({ x: (project.pct(timeOf(s)) / 100) * width, n: s.n }));
  const groups = width > 0 ? groupsOf(marks, width).sort((a, b) => a.members[0] - b.members[0]) : [];
  const places = placesOf(groups);
  const later = (s: PathStopView): boolean => inRow.indexOf(s) >= passed;
  const op = !drawn || drawn.path.id === DRAFT_ID || drawn.op === 1 ? undefined : drawn.op;

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !current) return;
    const i = inRow.indexOf(current);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: inRow.length - 1 }[e.key];
    if (to === undefined) return;
    // These keys belong to the row: the Timeline's slider moves the clock with them.
    e.preventDefault();
    e.stopPropagation();
    const next = inRow[Math.min(inRow.length - 1, Math.max(0, to))];
    if (next === current) return;
    moved.current = true;
    setAt({ n: next.n, byArrow: true });
  };

  /** One button: a stop's circle, or the plate that stands for several. `members` are in the order of the path. */
  const button = (key: string, members: PathStopView[], x: number, room: number) => {
    const [first] = members;
    const plate = members.length > 1;
    const here = current && members.includes(current) ? current : null;
    const byArrow = here !== null && at?.byArrow === true && at.n === here.n;
    const words = plateWords(byArrow ? [here] : members, { name: drawn?.path.name ?? "", stops }, { nodes, clock, facts });
    const on = members.some((s) => recordKey(s.record) === pointed || s.record.id === selected);
    return (
      <button
        type="button"
        key={key}
        tabIndex={here ? 0 : -1}
        aria-label={words.name}
        {...tip(words.lines)}
        onFocus={() => setAt((was) => (here && was?.n === here.n ? was : { n: (here ?? first).n, byArrow: false }))}
        onClick={(e: MouseEvent) => {
          // A key means the stop the arrows are at; a pointer means the plate, and goes to its first stop.
          const to = (e.detail === 0 && byArrow ? here : first).info;
          if (to !== null) goToStop(to);
        }}
        onContextMenu={(e) => openTagMenuFrom(e, members.map((s) => s.record), "tick")}
        onPointerEnter={() => {
          point(recordKey(first.record));
          setAt((was) => (was?.byArrow ? { ...was, byArrow: false } : was));
        }}
        onPointerLeave={() => point(null)}
        className="absolute top-0 m-0 flex h-[22px] cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-signal"
        style={{ left: x - room / 2, width: room }}
      >
        {plate ? (
          <StopPlate label={plateLabel(members.map((s) => s.n))} size="day" later={members.every(later)} on={on} opacity={op} />
        ) : (
          <StopDisc n={first.n} facts={facts(first.record)} size="day" later={later(first)} on={on} opacity={op} />
        )}
      </button>
    );
  };

  // Over the chart that follows it, for the signs hang a little below the row.
  return (
    <div
      ref={hold}
      data-day-stops
      role="group"
      aria-label={rowName(drawn?.path.name ?? "", !isDataPathId(drawn?.path.id ?? ""))}
      className="relative z-10 h-[22px]"
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAt(null);
      }}
    >
      {groups.flatMap((g) => {
        if (g.plate) {
          const members = g.members.map((i) => inRow[i]).sort((a, b) => a.n - b.n);
          return [button(`plate-${inRow[g.members[0]].n}`, members, (g.left + g.right) / 2, g.right - g.left)];
        }
        return g.members.map((i) => button(`stop-${inRow[i].n}`, [inRow[i]], places[i], PITCH));
      })}
    </div>
  );
});
