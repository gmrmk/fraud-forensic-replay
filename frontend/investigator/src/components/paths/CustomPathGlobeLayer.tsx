/**
 * The paths on the globe that have circles: for each saved path, a picked path of the data and the draft one neutral line
 * through the records' places, in the stops' order, whole up to the playhead and dashed after it, and at each
 * place the stop's circle with its number, its middle on the record's point. Stops that would lie on one another
 * stand in a row (disc-rows.ts); a long row shows three and a button for the others. Lines, their casing, the
 * hover's hit line and the clearance symbols are one geojson source and five layers on the map
 * (custom-path-map.ts); circles are maplibre Markers (PlateMarker), which are real buttons: hover or focus words
 * them, a press selects the record and sets the clock without moving the globe, a right press opens its menu.
 *
 * The layer draws only while there is something to draw. With no saved path, no picked one and no draft it
 * renders nothing and calls no method of the map (the GlobeMap test mounts the real component on a fake
 * map that has no `addSource` or `isStyleLoaded`). Once a path has been drawn it keeps the layers: a
 * destructive style swap wipes them, and the next frame the map draws with its style loaded puts them back (only
 * when they are missing, so a frame with the layers in place does nothing).
 *
 * The rows are laid out while the map zooms and once it has come to rest, when a panel or a window covers another
 * part of it, and not at the frames of a turn: a row is steps from one place, so the markers carry it along.
 *
 * The playhead is the only clock, read through one string: which stops are after it (`aheadKey`), so the
 * layer renders when the playhead crosses a stop's time and not between two crossings. A stop is drawn
 * only when its record is found and shown (`pathStops` over the Layers switches); a stop with no place
 * has no circle and the line runs past it.
 *
 * All the circles are one Tab stop. The left and right arrows go along the stops in the paths' order, Home and End to
 * the ends; a stop in the folded part of a row unfolds it, and the globe turns to one that is out of sight.
 *
 * What this file does not do: it sets no type size, makes no map call without a path to draw, and draws
 * nothing outside a case. The draft's circles draw at full strength (only its line draws at 0.6). While one path is
 * picked it alone has circles, so a record carries one number at a time, and the lines of the others are the one flat
 * grey. While the pointer is on the row of a path, the others are grey with their circles. While Matches is open every
 * path but the draft rests.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type maplibregl from "maplibre-gl";
import { PlateMarker } from "./PlateMarker";
import { StopDisc } from "./StopDisc";
import {
  bindLineTip,
  ensureCustomPathLayers,
  hasCustomPathLayers,
  paintCustomPath,
  pathData,
  roomOn,
  useRowsOnGlobe,
  watchRoom,
  type CustomPathMap,
  type LineTipMap,
  type PathInk,
} from "./custom-path-map";
import { PITCH, SIZE, hits, rowsOf, type Project, type Room, type Row, type RowOptions } from "./disc-rows";
import { DRAFT_ID, aheadKey, drawnPaths, isAhead, lineFeatures, placed, type DrawnStops, type LngLat } from "./path-geometry";
import { plateWords } from "./plate-words";
import { PATH_WORDS, lineTip, rowLabel, stopTitle } from "../../lib/tooltip-words/paths";
import { legOf, legWords, type StopFacts } from "../../lib/trail";
import { isDataPathId } from "../../lib/data-paths";
import { goToStop } from "../../lib/go-to-stop";
import { DISC_GROUND } from "../../lib/marks/disc";
import { pathStops, type PathStopView } from "../../lib/marks/select";
import { canonicalKind, recordKey } from "../../lib/marks/types";
import { selectedToEntity } from "../../lib/adapters/ffr-seed";
import { resolvePalette } from "../../theme/resolve";
import { useCaseLookup, useMarksStore, useShowInputs } from "../../store/marks";
import { useMoment } from "../../hooks/useMoment";
import { useMatches } from "../../store/matches";
import { useNavigation } from "../../store/navigation";
import { usePivotStore } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { openTagMenuFrom } from "../../store/tag-menu";
import { useTheme } from "../../store/theme";
import { usePathSession, usePickedPath, useWalkPath } from "./path-session";
import { useStopFacts } from "./stop-facts";

/** A circle beside the lit path: the app's text inks are the unlit grey inside it, and it carries no decision. */
const UNLIT = { "--text": "var(--unlit)", "--text-muted": "var(--unlit)" } as CSSProperties;
const PLAIN: Pick<StopFacts, "disposition" | "notes"> = { disposition: "none", notes: [] };

const keyOf = (pathId: string, stop: PathStopView): string => `${pathId}|${recordKey(stop.record)}`;

/** Whether a stop's row holds it back behind its button. */
const folded = (row: Row, key: string): boolean => !row.discs.some((d) => d.key === key);

/** The map's own projection. The horizon is the one the markers use, so a row is on the far side when its circles are see-through. */
const projectOn =
  (map: maplibregl.Map): Project =>
  ([lng, lat]) => {
    const { x, y } = map.project([lng, lat]);
    return { x, y, far: map.transform.isLocationOccluded({ lng, lat } as maplibregl.LngLat) };
  };

/** Where each circle and each button stands on the globe now, for the clearance. A point off the globe's edge has no place. */
function placesOf(rows: readonly Row[], map: maplibregl.Map): LngLat[] {
  return rows.flatMap((row) => {
    if (row.far) return [];
    const { x, y } = map.project([row.at.lng, row.at.lat]);
    return [...row.discs, ...(row.more ? [row.more] : [])].flatMap(({ dx, dy }): LngLat[] => {
      if (dx === 0 && dy === 0) return [[row.at.lng, row.at.lat]];
      const at = map.unproject([x + dx, y + dy]);
      const back = map.project(at);
      return Math.hypot(back.x - x - dx, back.y - y - dy) < 2 ? [[at.lng, at.lat]] : [];
    });
  });
}

function layOut(map: maplibregl.Map | null, items: readonly DrawnStops[], options: RowOptions): { rows: Row[]; places: LngLat[] } {
  if (!map || items.length === 0) return { rows: [], places: [] };
  const rows = rowsOf(items, projectOn(map), options);
  return { rows, places: placesOf(rows, map) };
}

export function CustomPathGlobeLayer({ map }: { map: maplibregl.Map | null }) {
  const saved = useMarksStore((s) => s.paths);
  const scenario = useMarksStore((s) => s.scenario);
  const draft = usePathSession((s) => s.draft);
  const hidden = usePathSession((s) => s.hidden);
  const chosen = usePathSession((s) => s.chosen);
  const pointed = usePathSession((s) => s.pointed);
  const picked = usePickedPath();
  const walked = useWalkPath();
  const resting = useMatches((s) => s.active !== null);
  const selected = useSelection((s) => s.selected);
  const lookup = useCaseLookup();
  const show = useShowInputs();
  const nodes = useSchema((s) => s.nodes);
  const clock = useMoment();
  const facts = useStopFacts();
  const theme = useTheme((s) => s.theme);
  const color = useTheme((s) => s.color);
  const windows = usePivotStore((s) => s.windows.map((w) => w.id).join());

  // The paths to draw with their stops as the surfaces draw them.
  const items = useMemo<DrawnStops[]>(() => {
    return drawnPaths(saved, hidden, draft, chosen, scenario ?? "", { picked, resting }).map((d) => ({ ...d, stops: pathStops(d.path, lookup, show) }));
  }, [saved, hidden, draft, chosen, scenario, picked, resting, lookup, show]);

  const circled = useMemo(() => (picked ? items.filter((i) => i.path.id === picked.id || i.path.id === DRAFT_ID) : items), [items, picked]);

  // The playhead, read only as which stops are after it: a string that changes at a crossing.
  const ahead = usePlayhead((s) => {
    const windowed = s.maxTime > s.minTime;
    return items.map((i) => aheadKey(i.stops, s.playhead, windowed)).join("|");
  });
  const [lines, later] = useMemo(() => {
    const { playhead, maxTime, minTime } = usePlayhead.getState();
    const windowed = maxTime > minTime;
    return [lineFeatures(items, playhead, windowed), (stop: PathStopView) => isAhead(stop, playhead, windowed)] as const;
    // `ahead` stands for the playhead: it is what changes when a circle or a stretch does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, ahead]);

  // The layers are wanted from the first moment there is a path to draw, and from then on kept.
  const [wanted, setWanted] = useState(false);
  if (!wanted && items.length > 0) setWanted(true);

  /** The row that was unfolded, the stop that has the focus, and the one that takes it once its circle is there. */
  const [open, setOpen] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [want, setWant] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  /** Counts the times the map gave another layout. */
  const [laid, setLaid] = useState(0);

  const options = useMemo<RowOptions>(() => ({ open, held: want ?? held, room }), [open, held, want, room]);
  // `laid` stands for the camera: it changes when the map gives another layout.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { rows, places } = useMemo(() => layOut(map, circled, options), [map, circled, options, laid]);

  const data = useMemo(() => pathData(lines, places), [lines, places]);
  const ink = useMemo<PathInk>(() => {
    const neutral = resolvePalette(theme, color).neutral;
    return { text: neutral.text, later: neutral.textMuted, unlit: neutral.unlit, bg: neutral.bg };
  }, [theme, color]);

  // The words of the stretch between two stops: the time and the way between their records.
  const stretch = (pathId: string, from: number, to: number): string[] => {
    const path = items.find((i) => i.path.id === pathId);
    return path ? lineTip(path.path.name, from, to, legWords(legOf(path.stops[from - 1].info, path.stops[to - 1].info)), !isDataPathId(pathId)) : [];
  };

  const latest = useRef({ data, ink, stretch, circled, options, rows, places });
  useEffect(() => {
    latest.current = { data, ink, stretch, circled, options, rows, places };
  });

  // The map is a real maplibre Map here; the narrow types name the calls this layer makes.
  useEffect(() => {
    if (!map || !wanted) return;
    ensureCustomPathLayers(map as unknown as CustomPathMap, data, ink);
    // The colours are set when the layers are made and repainted below; a new ink is not a reason to set data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, wanted, data]);

  useEffect(() => {
    if (!map || !wanted) return;
    paintCustomPath(map as unknown as CustomPathMap, ink);
  }, [map, wanted, ink]);

  // While the map opens the layers cannot go in yet, and a destructive style swap wipes them: the first drawn frame with
  // the style loaded puts them in. Not `idle`: the red dots' rings keep the map drawing, so it may never come.
  useEffect(() => {
    if (!map || !wanted) return;
    const m = map as unknown as CustomPathMap;
    const onRender = (): void => {
      if (hasCustomPathLayers(m) || !m.isStyleLoaded()) return;
      ensureCustomPathLayers(m, latest.current.data, latest.current.ink);
    };
    map.on("render", onRender);
    return () => {
      map.off("render", onRender);
    };
  }, [map, wanted]);

  useEffect(() => {
    if (!map || !wanted) return;
    return bindLineTip(map as unknown as LineTipMap, (...a) => latest.current.stretch(...a));
  }, [map, wanted]);

  useEffect(() => {
    if (!map || !wanted) return;
    const steps = (rows: readonly Row[]): string => JSON.stringify(rows.map((r) => [r.key, r.at, r.far, r.open, r.more, r.discs.map((d) => [d.key, d.dx, d.dy, d.link])]));
    // The rows' places on the globe move with every step of a zoom; they count once the map has come to rest.
    const again = (atRest: boolean): void => {
      const now = latest.current;
      const next = layOut(map, now.circled, now.options);
      if (steps(next.rows) !== steps(now.rows) || (atRest && JSON.stringify(next.places) !== JSON.stringify(now.places))) setLaid((n) => n + 1);
    };
    const onZoom = (): void => again(false);
    const onRest = (): void => again(true);
    map.on("zoom", onZoom);
    map.on("moveend", onRest);
    map.on("resize", onRest);
    // A change of the map's form moves no camera.
    map.on("projectiontransition", onRest);
    return () => {
      map.off("zoom", onZoom);
      map.off("moveend", onRest);
      map.off("resize", onRest);
      map.off("projectiontransition", onRest);
    };
  }, [map, wanted]);

  // A window that is tied to a place moves with the camera, so the panels are read again at rest and not on the way.
  useEffect(() => {
    if (!map || !wanted) return;
    const read = (): void => {
      if (map.isMoving()) return;
      const next = roomOn(map.getContainer());
      setRoom((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    const stop = watchRoom(read);
    map.on("moveend", read);
    map.on("resize", read);
    return () => {
      stop();
      map.off("moveend", read);
      map.off("resize", read);
    };
  }, [map, wanted, windows]);

  useEffect(() => useRowsOnGlobe.setState({ rows }), [rows]);
  useEffect(() => () => useRowsOnGlobe.setState({ rows: [] }), []);

  if (!map) return null;

  const order = circled.flatMap((i) => placed(i.stops).map(({ stop }) => keyOf(i.path.id, stop)));
  const rowWith = (key: string): Row | undefined => rows.find((r) => !folded(r, key) || r.more?.stops.some((s) => keyOf(r.pathId, s) === key));
  const entity = selected && selectedToEntity(selected);
  const selectedKey = entity && recordKey({ kind: canonicalKind(entity.kind), id: entity.id });
  const lit = (stop: PathStopView): boolean => [pointed, selectedKey].includes(recordKey(stop.record));

  // The one Tab stop: the circle that has the focus, else the selected stop's, else the first; its row's first when it is folded away.
  const wished = [held, order.find((k) => k.endsWith(`|${selectedKey}`)), order[0]].find((k) => k != null && order.includes(k));
  const home = wished == null ? undefined : rowWith(wished);
  const tabKey = home && wished != null && folded(home, wished) ? home.discs[0].key : wished;

  /** The focus came to a circle: it is held, and the globe turns to it when it is out of sight. */
  const focused = (key: string, at: { lng: number; lat: number }, dx: number, dy: number): void => {
    setHeld(key);
    setWant(null);
    const p = projectOn(map)([at.lng, at.lat]);
    const spot = { left: p.x + dx, right: p.x + dx, top: p.y + dy, bottom: p.y + dy };
    if (p.far || (room && (!hits(spot, room.view) || room.covers.some((c) => hits(spot, c))))) useNavigation.getState().panTo(at);
  };
  const onKey = (e: KeyboardEvent, from: string): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const i = order.indexOf(from);
    const to = { ArrowLeft: Math.max(0, i - 1), ArrowRight: Math.min(order.length - 1, i + 1), Home: 0, End: order.length - 1 }[e.key];
    if (to === undefined) return;
    // The map's own arrow keys move the camera.
    e.preventDefault();
    e.stopPropagation();
    if (to === i) return;
    const row = rowWith(order[to]);
    // A row stays unfolded while the keys walk through it, and folds when they leave it.
    setOpen(row && (row.key === open || folded(row, order[to])) ? row.key : null);
    setWant(order[to]);
  };

  return (
    <>
      {rows.flatMap((row) => {
        const item = items.find((i) => i.path.id === row.pathId);
        if (!item) return [];
        const { path, stops } = item;
        const grey = item.unlit ? UNLIT : undefined;
        const say = { nodes, clock, facts };
        const common = { map, lng: row.at.lng, lat: row.at.lat };
        const circles = row.discs.map((d) => {
          const words = plateWords([d.stop], { name: path.name, stops }, say);
          const on = lit(d.stop);
          const waits = later(d.stop);
          return (
            <PlateMarker
              key={d.key}
              {...common}
              offset={[d.dx, d.dy]}
              name={words.name}
              lines={words.lines}
              tabIndex={d.key === tabKey ? 0 : -1}
              raised={on || d.key === held}
              take={d.key === want}
              onActivate={() => {
                if (d.stop.info !== null) goToStop(d.stop.info, false);
                if (path.id === DRAFT_ID || path.id === walked?.id) return;
                usePathSession.getState().show(path.id);
              }}
              onMenu={(e, button) => openTagMenuFrom(e, [d.stop.record], "plate", button)}
              onKey={(e) => onKey(e, d.key)}
              onPoint={(over) => usePathSession.getState().point(over ? recordKey(d.stop.record) : null)}
              onFocus={(has) => (has ? focused(d.key, row.at, d.dx, d.dy) : setHeld((now) => (now === d.key ? null : now)))}
            >
              <span className="relative flex" style={grey}>
                {d.link !== 0 && (
                  <span
                    aria-hidden
                    data-row-link={waits ? "later" : "whole"}
                    className="pointer-events-none absolute top-1/2 -mt-px h-[2px]"
                    // The gap is a few px wide, too short for a dashed border to show a gap.
                    style={{ [d.link < 0 ? "right" : "left"]: "100%", width: `calc(${PITCH}px - 100%)`, background: waits ? "repeating-linear-gradient(90deg, var(--text-muted) 0 2px, transparent 2px 4px)" : "var(--text)" }}
                  />
                )}
                <StopDisc n={d.stop.n} facts={grey ? PLAIN : facts(d.stop.record)} size="map" later={waits} on={on} />
              </span>
            </PlateMarker>
          );
        });
        const { more } = row;
        if (!more) return circles;
        const label = rowLabel(more.stops.length);
        const words = row.open
          ? { name: stopTitle(row.discs.map((d) => d.stop.n), stops.length, path.name), lines: [stopTitle(row.discs.map((d) => d.stop.n), stops.length, path.name), PATH_WORDS.tips.fold] }
          : plateWords(more.stops, { name: path.name, stops }, { ...say, press: PATH_WORDS.tips.unfold });
        const on = more.stops.some(lit);
        const all = row.open ? row.discs.map((d) => d.stop) : more.stops;
        return [
          ...circles,
          <PlateMarker
            key={`${row.key}|more`}
            {...common}
            anchor={more.side > 0 ? "left" : "right"}
            offset={[more.dx - (more.side * SIZE) / 2, more.dy]}
            name={`${label}. ${words.name}`}
            lines={words.lines}
            expanded={row.open}
            tabIndex={-1}
            raised={on}
            onActivate={(button) => {
              // The circle that has the focus can go with the fold.
              if (row.open && held !== null) button.focus({ preventScroll: true });
              setOpen(row.open ? null : row.key);
            }}
            onMenu={(e, button) => openTagMenuFrom(e, all.map((s) => s.record), "plate", button)}
            onKey={(e) => onKey(e, row.discs[0].key)}
          >
            <span
              data-row-more
              className="flex h-[18px] items-center whitespace-nowrap rounded-full px-[7px] font-mono text-[10px] uppercase leading-none tracking-wide"
              style={{
                ...grey,
                background: DISC_GROUND,
                color: "var(--text)",
                border: "1px solid var(--text-muted)",
                boxShadow: `0 0 0 2px ${DISC_GROUND}${on ? ", 0 0 0 3.5px var(--text)" : ""}`,
              }}
            >
              {label}
            </span>
          </PlateMarker>,
        ];
      })}
    </>
  );
}
