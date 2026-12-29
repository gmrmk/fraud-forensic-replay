// The fan over records whose dots lie on one another: a small round button for each, in the record's own colour, on
// a ring round their place, with a thin leg to it. Time runs clockwise from the top. Which press asks for it is
// lib/globe/globe-press; where the ring stands is lib/globe/fan-layout.
//
// A press on a button goes to the record and the fan stays, so the next one can be opened too. It keeps its records
// while it is open, for such a press moves the clock; a record not lit, or later than the playhead, is grey and can
// still be pressed. The fan follows its place as the globe turns and closes when that goes behind it, on a press
// elsewhere, on Escape and on a change of story. It has no animation.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import type maplibregl from "maplibre-gl";
import { useMoment } from "../../hooks/useMoment";
import { BAR_FOCUS_RING } from "../../lib/bar-metrics";
import { FAN_RADIUS, fanMiddle, fanSpots } from "../../lib/globe/fan-layout";
import { mlColors } from "../../lib/globe/repaint";
import { goToStop } from "../../lib/go-to-stop";
import { canonicalKind, recordKey } from "../../lib/marks/types";
import type { EntityMatch } from "../../lib/matches";
import { LIST_NAME } from "../../lib/tooltip-words/tag-menu";
import { useCrowdFan, type FanRequest } from "../../store/crowd-fan";
import { useStoryInk } from "../../store/kind-ink";
import { useLitKeys } from "../../store/lit";
import { useNotesStore } from "../../store/notes";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { openTagMenuFrom, useTagMenu } from "../../store/tag-menu";
import { useTheme } from "../../store/theme";
import { resolvePalette } from "../../theme/resolve";
import { longNameOf, type RecordLookup } from "../notes/record-lookup";
import { roomOn, watchRoom } from "../paths/custom-path-map";
import { kindLabelOf } from "../record-window/record-window";
import { tip } from "../ui/Tip";
import { useHeld } from "./use-held";

/** A button's side in px: under the pitch that keeps two buttons apart. */
const SIDE = 24;
/** The side of the box round the ring and its buttons. */
const BOX = 2 * FAN_RADIUS + SIDE;
/** The map's source of a built-in kind; the manifest's kinds share one. */
const SOURCE_OF: Readonly<Record<string, string>> = { auth: "ml-auths", login: "ml-logins", place: "ml-places" };
const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

interface FanProps {
  map: maplibregl.Map;
  req: FanRequest;
  lookup: RecordLookup;
}

function Fan({ map, req, lookup }: FanProps): ReactElement | null {
  const close = useCrowdFan((s) => s.close);
  const found = useMemo(
    () =>
      req.records
        .flatMap((record) => {
          const info = lookup(record);
          return info ? [{ record, info }] : [];
        })
        .sort((a, b) => (a.info.time ?? 0) - (b.info.time ?? 0)),
    [req, lookup],
  );
  const held = useHeld(found.map((f) => f.info));
  const lit = useLitKeys();
  const playhead = usePlayhead((s) => s.playhead);
  const nodes = useSchema((s) => s.nodes);
  const ink = useStoryInk();
  const theme = useTheme((s) => s.theme);
  const color = useTheme((s) => s.color);
  const clock = useMoment();
  const root = useRef<HTMLDivElement>(null);
  /** The button that takes Tab; another request starts on its first again. */
  const [focused, setFocused] = useState({ req, i: 0 });
  const tabbed = focused.req === req ? focused.i : 0;

  // The place on the screen and the panels round it are read at each render, so these only ask for one.
  const [, setMoves] = useState(0);
  useEffect(() => {
    const again = (): void => setMoves((n) => n + 1);
    map.on("move", again);
    map.on("resize", again);
    const unwatch = watchRoom(again);
    return () => {
      map.off("move", again);
      map.off("resize", again);
      unwatch();
    };
  }, [map]);

  // The horizon test maplibre's own markers use; it says no on the flat map.
  const behind = map.transform.isLocationOccluded(req.lngLat as maplibregl.LngLat);
  const alone = found.length < 2;
  useEffect(() => {
    if (!alone && !behind) return;
    // One record is no crowd: it is opened as a press on its own dot opens it.
    if (alone && found[0]) goToStop(found[0].info, false);
    close();
  }, [alone, behind, found, close]);

  useEffect(() => {
    root.current?.querySelector("button")?.focus();
  }, [req]);

  // The dots it stands for give way to it.
  useEffect(() => {
    const dots = req.records.map(({ kind, id }) => ({ source: SOURCE_OF[kind] ?? "ml-generic", id }));
    for (const d of dots) map.setFeatureState(d, { fanned: true });
    return () => {
      // A style that was swapped meanwhile has new sources without the state, or none yet.
      for (const d of dots) if (map.getSource(d.source)) map.removeFeatureState(d, "fanned");
    };
  }, [map, req]);

  useEffect(() => {
    const inside = (t: EventTarget | null): boolean => t instanceof Node && (root.current?.contains(t) ?? false);
    const onKey = (e: globalThis.KeyboardEvent): void => {
      // A menu opened from the fan takes Escape for itself.
      if (e.key !== "Escape" || useTagMenu.getState().req) return;
      e.preventDefault();
      const back = inside(document.activeElement) || document.activeElement === document.body;
      close();
      if (back) map.getCanvas().focus();
    };
    const onDown = (e: PointerEvent): void => {
      // A press on the globe itself is answered by globe-press, and a drag of it keeps the fan.
      if (inside(e.target) || e.target === map.getCanvas()) return;
      if (e.target instanceof Element && e.target.closest("[data-tip-layer], [data-tag-menu]")) return;
      close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [map, close]);

  if (alone || behind) return null;

  const container = map.getContainer();
  const box = container.getBoundingClientRect();
  const at = map.project([req.lngLat.lng, req.lngLat.lat]);
  const room = roomOn(container);
  // The whole map is the area and each panel a cover: the open box beside the panels gives up a whole side for one window.
  const middle = fanMiddle(at, { left: 0, top: 0, right: box.width, bottom: box.height }, room ? [...room.covers, ...room.bands] : []);
  const place = { x: box.left + at.x, y: box.top + at.y };
  const ring = { x: box.left + middle.x - BOX / 2, y: box.top + middle.y - BOX / 2 };
  /** The buttons' middles inside that box. */
  const spots = fanSpots(found.length).map((s) => ({ x: BOX / 2 + s.x, y: BOX / 2 + s.y }));
  const dots = mlColors(resolvePalette(theme, color));

  /** The colour of the record's dot on the map. */
  const own = (match: EntityMatch): string => {
    if (match.kind === "fraud") return "var(--alarm)";
    if (match.kind === "auth") return dots.auth;
    if (match.kind === "login") return dots.login;
    if (match.kind !== "entity") return dots.place;
    return ink.get(match.entity.kind)?.mark ?? nodes.find((n) => n.kind === match.entity.kind)?.palette ?? dots.place;
  };

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    const step = STEPS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    // The arrows are the fan's while the focus is in it, so they neither turn the globe nor step the clock.
    e.preventDefault();
    e.stopPropagation();
    const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
    buttons[(buttons.indexOf(e.target as HTMLButtonElement) + step + buttons.length) % buttons.length]?.focus();
  }

  return (
    // Above the dots, tags and capsules of the map and below every panel.
    <div ref={root} role="toolbar" aria-label={LIST_NAME} data-crowd-fan onKeyDown={onKeyDown} className="pointer-events-none fixed inset-0 text-text" style={{ zIndex: 9 }}>
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full">
        {spots.map((s, i) => (
          <line key={recordKey(found[i].record)} x1={place.x} y1={place.y} x2={ring.x + s.x} y2={ring.y + s.y} stroke="currentColor" strokeOpacity={0.45} />
        ))}
        <circle cx={place.x} cy={place.y} r={2.5} fill="currentColor" />
      </svg>
      {/* A tooltip stands beside the whole ring: over a button it would cover the next ones. */}
      <div data-tip-beside="right" className="absolute" style={{ left: ring.x, top: ring.y, width: BOX, height: BOX }}>
        {found.map(({ record, info }, i) => {
          const name = longNameOf(info.match);
          const red = held(info);
          const grey = (info.time ?? 0) > playhead || (lit !== null && !lit.has(recordKey(record)));
          return (
            <button
              key={recordKey(record)}
              type="button"
              tabIndex={i === tabbed ? 0 : -1}
              aria-label={red ? `in red, ${name}` : name}
              onFocus={() => setFocused({ req, i })}
              onClick={() => goToStop(info, false)}
              onContextMenu={(e) => openTagMenuFrom(e, [record], "globe", e.currentTarget)}
              {...tip([name, kindLabelOf(canonicalKind(record.kind), nodes), info.time !== null ? clock(info.time) : null])}
              className={`pointer-events-auto absolute flex items-center justify-center rounded-full ${BAR_FOCUS_RING}`}
              style={{ left: spots[i].x - SIDE / 2, top: spots[i].y - SIDE / 2, width: SIDE, height: SIDE }}
            >
              <span
                data-fan-dot
                aria-hidden="true"
                className="block h-[13px] w-[13px] rounded-full"
                style={{ backgroundColor: grey ? "var(--unlit)" : red ? "var(--alarm)" : own(info.match), boxShadow: "0 0 0 2px rgb(var(--panel-base))" }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CrowdFan({ map, lookup }: { map: maplibregl.Map | null; lookup: RecordLookup }): ReactElement | null {
  const req = useCrowdFan((s) => s.req);

  // Nothing of a request outlives the component, and a change of story ends it.
  useEffect(() => () => useCrowdFan.getState().close(), []);
  useEffect(
    () =>
      useNotesStore.subscribe((s, prev) => {
        if (s.scenario !== prev.scenario) useCrowdFan.getState().close();
      }),
    [],
  );

  return map && req ? <Fan map={map} req={req} lookup={lookup} /> : null;
}
