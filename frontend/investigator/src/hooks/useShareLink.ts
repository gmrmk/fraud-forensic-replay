/**
 * useShareLink: a share link opens the case where it says, and afterwards the address bar is
 * kept in step with what is on screen. The address bar is the share link; there is no copy
 * button.
 *
 * Opening. The link the page was loaded with is read once (`openingLink`). Its scenario is
 * stored as this browser's choice before any data is read (`adoptLinkScenario`, from main.tsx).
 * Its time, marks and zoom window are handed to the playhead store as an opening position,
 * which lands them each time bounds arrive (the case data and the file-backed kinds arrive
 * separately) until the playhead is moved. Its selection is applied when the record has
 * loaded; with no time in the link, the record's own time is the moment. Its camera is applied
 * when the map exists, and only a link that names a camera moves it.
 *
 * Writing. On discrete moments only (playback stops, a scrub ends, the playhead or a mark or
 * the zoom window changes while paused, the selection or the theme changes, a camera
 * move ends, the grouping, the solo or a switch of Layers changes, Matches open or close, a path is
 * picked, the side of the left list or the count of the strip changes), never while playing or scrubbing
 * or while the camera is in flight. Writes are coalesced, because browsers limit how often the address
 * bar may be rewritten. The shape of the map is the one exception: a change of it is written at once, also
 * while a case plays, and only its own key changes, so a reload cannot undo it.
 *
 * The grouping (`by`) and the solo (`solo`) are untrusted like `sel`: they apply once the manifest
 * declares the field and the loaded rows hold it (and, for the solo, the value). A link that lands
 * either opens the bar for this session without saving a size.
 *
 * The switches of Layers (`off`, `on`) apply once, when the manifest is known: it decides which kind
 * names mean something.
 *
 * The open Matches (`match` with `value` and perhaps `kind`, or `rule`) and the picked path (`path`) apply once the case
 * holds them; a saved path of another browser is never held, so its key goes with the next write. The
 * side (`side`) and the count (`walk`) apply at once, and again after either of those has landed,
 * because opening them moves both.
 */
import { useEffect, useRef } from "react";
import { echoSelection } from "../lib/selection-echo";
import { indexRows, type BootFocusRows } from "../lib/boot-focus";
import { usePathSession } from "../components/paths/path-session";
import { groupPaths, lineOn, switchLine, type DataPath } from "../lib/data-paths";
import type { MatchableField } from "../lib/matches";
import { fieldMatchSet } from "../lib/match-set";
import { selectionId } from "../lib/case-events";
import { hasCameraOverride } from "../lib/globe/deepLink";
import { isNoteId } from "../lib/notes/schema";
import { rememberScenarioChoice, type ScenarioRows } from "../lib/scenarios";
import { buildShareLink, parseShareLink, type ShareLink, type ShareState } from "../lib/share-link";
import { soloHasData } from "../lib/solo";
import { groupingOf } from "../lib/tracks";
import { applyLayerTokens, layerTokens, useLayers } from "../store/layers";
import { useDataPaths } from "../store/data-paths";
import { useDecisionData } from "../store/decision-data";
import { useLeftList, type Side } from "../store/left-list";
import { useMapMode, type MapMode } from "../store/map-mode";
import { useMarksStore } from "../store/marks";
import { useMatches } from "../store/matches";
import { entityTimestamp } from "../store/navigation";
import { usePivotData } from "../store/pivot-data";
import { usePlayhead } from "../store/playhead";
import { useSchema } from "../store/schema";
import { useSelection } from "../store/selection";
import { useSolo } from "../store/solo";
import { litList, ownList, useStripCount, type Under } from "../store/strip-count";
import { useTheme } from "../store/theme";
import { useTrackBy } from "../store/track-by";

/** The link the page was opened with, read once at load (the address bar is rewritten later). */
export const openingLink: ShareLink =
  typeof window === "undefined" ? {} : parseShareLink(window.location.search);

/** True when the opening link names a camera: the map is built there and the opening focus
 *  does not move it. */
export const linkHoldsCamera = hasCameraOverride(openingLink);

// A link that carries a camera holds it against the scenario's establishing shot. App's
// scenario-home effect reads this flag (the capture harness sets the same one).
if (typeof window !== "undefined" && linkHoldsCamera) {
  (window as unknown as { __ffrCameraLock?: boolean }).__ffrCameraLock = true;
}

/** A link's scenario becomes this browser's choice, which the boot reads (the static adapter
 *  on every request, the live app's boot guard once). Call before any data is read. */
export function adoptLinkScenario(link: ShareLink = openingLink): void {
  if (link.scenario) rememberScenarioChoice(link.scenario);
}

/** True when the link decides how the case opens: it holds a time, or a selection these rows
 *  contain. The app's own opening focus then stands down. An unknown selection does not count. */
export function linkOpensCase(rows: BootFocusRows, link: ShareLink = openingLink): boolean {
  if (link.playhead !== undefined) return true;
  return link.sel !== undefined && indexRows(rows).has(link.sel);
}

const ownKey = (record: unknown, key: string): boolean =>
  typeof record === "object" && record !== null && Object.hasOwn(record, key);

/** True when the record itself (not its prototype) carries a value for `field`. */
function holdsValue(record: object, field: string): boolean {
  if (!Object.hasOwn(record, field)) return false;
  const value = (record as Record<string, unknown>)[field];
  return (typeof value === "string" && value.trim() !== "") || (typeof value === "number" && Number.isFinite(value));
}

/** A grouping the link may ask for: the manifest declares the field (as its own grouping or in its
 *  `fields`) and a loaded record carries a value for it. Own-key tests only, so a name such as
 *  `constructor` is not a field. The link's `by` is untrusted; the manifest and the rows decide. */
function groupingHeld(
  rows: BootFocusRows,
  schema: { rows: ScenarioRows | undefined; fields: unknown },
  field: string,
): boolean {
  const declared = (typeof schema.rows?.by === "string" && schema.rows.by === field) || ownKey(schema.fields, field);
  if (!declared) return false;
  const seed: readonly object[][] = [rows.transactions, rows.logins, rows.accountEvents, rows.transfers];
  return seed.some((list) => list.some((r) => holdsValue(r, field))) || (rows.entities ?? []).some((e) => holdsValue(e.fields, field));
}

const stoodOpen = (): Under => useMatches.getState().active ?? usePathSession.getState().picked;

/** The side of the left list and the count of the strip that the link names. */
function showView(link: ShareLink): void {
  if (link.side) useLeftList.getState().setSide(link.side);
  if (link.walk) useStripCount.getState().pick(link.walk, stoodOpen());
}

/** The line of a path of the data, on: a picked path without its line would open a side that lacks it. */
function switchOn(path: DataPath, all: readonly DataPath[]): void {
  const { pathKinds, togglePath } = useLayers.getState();
  const { hidden, setHidden } = usePathSession.getState();
  if (lineOn(path, pathKinds, hidden)) return;
  const group = groupPaths(all, useSchema.getState().nodes).find((g) => g.kind === path.kind)!;
  const next = switchLine(path, group, pathKinds, hidden);
  if ((pathKinds[path.kind] === true) !== next.kindOn) togglePath(path.kind);
  setHidden(next.hidden);
}

/** The chosen side, where the link would open on another without it: a link with a path opens on Paths,
 *  and any other on the story's history where it has one, else on Paths. */
function sideToWrite(side: Side | null, path: string | null): Side | null {
  if (side === null) return null;
  const { transactions, logins, accountEvents, transfers } = usePivotData.getState();
  const history = transactions.length + logins.length + accountEvents.length + transfers.length > 0;
  return side === (path === null && history ? "story" : "paths") ? null : side;
}

function replaceAddress(qs: string): void {
  try {
    window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname);
  } catch {
    // A browser that refuses the rewrite (too many in a short time) throws; the next change writes it.
  }
}

function writeAddress(state: ShareState): void {
  // A note's id never goes into the address (custom notes: no note data in a link).
  if (state.sel && isNoteId(state.sel)) state = { ...state, sel: null };
  replaceAddress(buildShareLink(state));
}

/** The keys the full write puts after the shape of the map. */
const AFTER_MAP = new Set(["by", "solo", "match", "value", "kind", "rule", "tag", "path", "side", "walk"]);

/** Writes the shape alone into the address as it stands. Every other key keeps its text and its
 *  place. A `map` key already there is replaced where it is; a new one goes where the full write
 *  puts it. */
function writeMapKey(shape: MapMode): void {
  const parts = window.location.search.slice(1).split("&").filter((part) => part !== "");
  const key = (part: string): string => part.split("=")[0];
  const own = `map=${shape}`;
  const at = parts.findIndex((part) => key(part) === "map");
  if (at >= 0) {
    parts[at] = own;
  } else {
    const later = parts.findIndex((part) => AFTER_MAP.has(key(part)));
    parts.splice(later < 0 ? parts.length : later, 0, own);
  }
  replaceAddress(parts.join("&"));
}

/** A scenario pick: take the old pack's scenario, moment, selection, marks, window and camera
 *  out of the address bar (kept, the reload would reopen the pack being left). The theme, the
 *  colour mode and the shape of the map stay. `scenario` is given only where the pick could not
 *  be stored (a static build in a browser that blocks site data): the reload's address then
 *  carries the pick. */
export function dropShareLink(scenario?: string): void {
  writeAddress({
    scenario,
    theme: useTheme.getState().theme,
    color: useTheme.getState().color,
    map: useMapMode.getState().shape,
  });
}

/** The part of a map this hook uses. */
export interface ShareLinkMap {
  jumpTo(options: { center?: [number, number]; zoom?: number; pitch?: number; bearing?: number }): unknown;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getPitch(): number;
  getBearing(): number;
  isMoving(): boolean;
  on(type: "moveend", listener: () => void): unknown;
  off(type: "moveend", listener: () => void): unknown;
}

interface Options {
  /** The loaded case rows (what the opening focus takes), for the link's selection. */
  rows: BootFocusRows;
  map: ShareLinkMap | null;
  /** The link to open on. Defaults to the one the page was loaded with. */
  link?: ShareLink;
}

// At most one address rewrite per this interval. WebKit refuses more than 100 history state
// updates in 30 seconds (Source/WebCore/page/History.cpp), and a held arrow key moves the
// playhead many times a second.
const WRITE_AFTER_MS = 400;

export function useShareLink({ rows, map, link = openingLink }: Options): void {
  // The moment, the marks and the window: handed to the playhead store once.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (link.playhead !== undefined || link.a !== undefined || link.window !== undefined) {
      usePlayhead.getState().openAt({ playhead: link.playhead, a: link.a, b: link.b, window: link.window });
    }
  }, [link]);

  // The selection, once its record has loaded. It sets the selection only: the camera and the
  // time are the link's to give, not a click's.
  const selected = useRef(false);
  useEffect(() => {
    if (selected.current || link.sel === undefined) return;
    const match = indexRows(rows).get(link.sel);
    if (!match) return;
    selected.current = true;
    // A person who moved the time or opened a record before this one loaded keeps what they have.
    if (usePlayhead.getState().moved) return;
    echoSelection(match);
    const at = entityTimestamp(match);
    if (link.playhead === undefined && at !== null) {
      usePlayhead.getState().openAt({ playhead: at, a: link.a, b: link.b, window: link.window });
    }
  }, [rows, link]);

  // The grouping and the solo, once the manifest and the rows can bear them out. A refusal is not
  // latched: the file-backed kinds arrive after the case rows, so the next rows try again. A solo
  // has no field of its own and waits for the link's grouping, or the manifest's. A link that
  // lands either one opens the bar for this session (openBar writes no size).
  const schemaRows = useSchema((s) => s.rows);
  const schemaFields = useSchema((s) => s.fields);
  const grouped = useRef(false);
  const soloed = useRef(false);
  useEffect(() => {
    if (link.by === undefined && link.solo === undefined) return;
    if (!grouped.current && link.by !== undefined) {
      if (!groupingHeld(rows, { rows: schemaRows, fields: schemaFields }, link.by)) return;
      grouped.current = true;
      useTrackBy.getState().setBy(link.by);
      useLayers.getState().openBar();
    }
    if (!soloed.current && link.solo !== undefined) {
      const field = groupingOf(schemaRows, link.by ?? null);
      if (field === null) return;
      if (!soloHasData({ field, value: link.solo }, { ...rows, places: [] })) return;
      soloed.current = true;
      const current = useSolo.getState().solo;
      // toggle clears a solo that is already this one, so set it only when it differs.
      if (!current || current.field !== field || current.value !== link.solo) useSolo.getState().toggle(field, link.solo);
      useLayers.getState().openBar();
    }
  }, [rows, link, schemaRows, schemaFields]);

  // The switches of Layers, once the manifest is known.
  const scenarioId = useSchema((s) => s.scenarioId);
  const nodes = useSchema((s) => s.nodes);
  const switched = useRef(false);
  useEffect(() => {
    if (switched.current || scenarioId === null || (!link.off && !link.on)) return;
    switched.current = true;
    applyLayerTokens(link, nodes);
  }, [link, scenarioId, nodes]);

  // The side and the count need no data.
  useEffect(() => showView(link), [link]);

  // The Matches, once the case holds a row of the value, the rule's decision or a record of the tag. As with
  // the solo a refusal is not latched.
  const decisions = useDecisionData((s) => s.all);
  const matched = useRef(false);
  useEffect(() => {
    const { match, rule, tag } = link;
    if (matched.current || (!match && rule === undefined && !tag)) return;
    const known = tag && indexRows(rows);
    const held = match
      ? fieldMatchSet(match.field as MatchableField, match.value, { ...rows, places: [] }, null, match.kind).rows.length > 0
      : rule !== undefined
        ? decisions.some((d) => d.id === rule)
        : tag!.some((id) => known!.has(id));
    if (!held) return;
    matched.current = true;
    const open = useMatches.getState();
    // A person who opened Matches before the data came keeps them.
    if (open.active) return;
    if (match) open.open(match.field as MatchableField, match.value, match.kind);
    else if (rule !== undefined) open.openRule(rule);
    else open.openTag(tag!);
    showView(link);
  }, [rows, decisions, link]);

  // The picked path, once the data or the saved marks hold it.
  const dataPaths = useDataPaths((s) => s.all);
  const savedPaths = useMarksStore((s) => s.paths);
  const picked = useRef(false);
  useEffect(() => {
    if (picked.current || link.path === undefined) return;
    const data = dataPaths.find((p) => p.id === link.path);
    if (!data && !savedPaths.some((p) => p.id === link.path)) return;
    picked.current = true;
    const session = usePathSession.getState();
    if (session.picked !== null) return;
    if (data) switchOn(data, dataPaths);
    else {
      session.show(link.path);
      session.setHidden(session.hidden.filter((id) => id !== link.path));
    }
    session.pick(link.path);
    showView(link);
  }, [dataPaths, savedPaths, link]);

  // The camera, once the map exists. Only the axes the link names are passed: the map reads a
  // named axis with no value as not-a-number.
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || !map || !hasCameraOverride(link)) return;
    framed.current = true;
    map.jumpTo({
      ...(link.center && { center: link.center }),
      ...(link.zoom !== undefined && { zoom: link.zoom }),
      ...(link.pitch !== undefined && { pitch: link.pitch }),
      ...(link.bearing !== undefined && { bearing: link.bearing }),
    });
  }, [map, link]);

  // The address bar follows what is on screen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let written = false;
    const write = (): void => {
      timer = null;
      const ph = usePlayhead.getState();
      const scenario = useSchema.getState().scenarioId;
      // Not before the active scenario and its span are known: a boot that is about to re-select
      // the scenario and reload must find its link whole. Not while the camera is in flight
      // either: the address would hold a passing camera, and the flight's end writes it.
      if (scenario === null || ph.maxTime <= ph.minTime || ph.isPlaying || ph.isScrubbing || map?.isMoving()) return;
      const zoomed = ph.windowMin > ph.minTime || ph.windowMax < ph.maxTime;
      // The solo carries a value and no field, so it is written only under the grouping it was made in.
      const by = useTrackBy.getState().by;
      const solo = useSolo.getState().solo;
      const grouping = groupingOf(useSchema.getState().rows, by);
      const open = useMatches.getState().active;
      const path = usePathSession.getState().picked;
      const under = stoodOpen();
      const walk = litList(useStripCount.getState(), under);
      writeAddress({
        scenario,
        playhead: ph.playhead,
        sel: selectionId(useSelection.getState().selected),
        a: ph.markA,
        b: ph.markB,
        window: zoomed ? [ph.windowMin, ph.windowMax] : null,
        camera: map
          ? { center: [map.getCenter().lng, map.getCenter().lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }
          : null,
        theme: useTheme.getState().theme,
        color: useTheme.getState().color,
        ...layerTokens(useLayers.getState()),
        map: useMapMode.getState().shape,
        by,
        solo: solo && grouping !== null && solo.field === grouping ? solo.value : null,
        match: open?.mode === "field" ? { field: open.field, value: open.value, kind: open.kind } : null,
        rule: open?.mode === "rule" ? open.decisionId : null,
        tag: open?.mode === "tag" ? open.ids : null,
        path,
        side: sideToWrite(useLeftList.getState().side, path),
        walk: walk === ownList(under) ? null : walk,
      });
      written = true;
    };
    const schedule = (): void => {
      if (timer === null) timer = setTimeout(write, WRITE_AFTER_MS);
    };
    const offPlayhead = usePlayhead.subscribe((s, prev) => {
      if (s.isPlaying || s.isScrubbing) return;
      // Bounds arriving (the data loading) is not a move by the investigator, but a time already written
      // under narrower bounds is out of date where they move the playhead.
      if (s.minTime !== prev.minTime || s.maxTime !== prev.maxTime) {
        if (written && s.playhead !== prev.playhead) schedule();
        return;
      }
      if (
        prev.isPlaying || prev.isScrubbing || s.playhead !== prev.playhead ||
        s.markA !== prev.markA || s.markB !== prev.markB ||
        s.windowMin !== prev.windowMin || s.windowMax !== prev.windowMax
      ) {
        schedule();
      }
    });
    const offSelection = useSelection.subscribe((s, prev) => {
      if (s.selected !== prev.selected) schedule();
    });
    const offTheme = useTheme.subscribe(schedule);
    const offBy = useTrackBy.subscribe((s, prev) => {
      if (s.by !== prev.by) schedule();
    });
    const offSolo = useSolo.subscribe((s, prev) => {
      if (s.solo !== prev.solo) schedule();
    });
    // The store holds more than the link carries, so only a change of the named switches writes.
    const offLayers = useLayers.subscribe((s, prev) => {
      if (JSON.stringify(layerTokens(s)) !== JSON.stringify(layerTokens(prev))) schedule();
    });
    const offMatches = useMatches.subscribe((s, prev) => {
      if (s.active !== prev.active) schedule();
    });
    const offPath = usePathSession.subscribe((s, prev) => {
      if (s.picked !== prev.picked) schedule();
    });
    const offSide = useLeftList.subscribe((s, prev) => {
      if (s.side !== prev.side) schedule();
    });
    const offWalk = useStripCount.subscribe(schedule);
    // At once and also while a case plays, so a reload cannot undo a change of the shape.
    const offShape = useMapMode.subscribe((s, prev) => {
      if (s.shape !== prev.shape) writeMapKey(s.shape);
    });
    map?.on("moveend", schedule);
    // The map arrives after the data and its first move has already ended: write its camera now.
    if (map) schedule();
    return () => {
      offPlayhead();
      offSelection();
      offTheme();
      offBy();
      offSolo();
      offLayers();
      offShape();
      offMatches();
      offPath();
      offSide();
      offWalk();
      map?.off("moveend", schedule);
      if (timer !== null) clearTimeout(timer);
    };
  }, [map]);
}
