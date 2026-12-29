// frontend/investigator/src/components/tag-menu/TagMenu.tsx
// The right-click menu on a record. A door (a Timeline node, a row dot, the Inspector's header, a plate, a pile,
// a dot of the globe) puts a request in `useTagMenu`; this component, mounted once in the app, draws it: the
// record's long name and time, a row for the other records at that place, the three buttons PASS, FAIL and
// WAITING with the reasons under a FAIL, Write a note, the path rows, Pin and All fields.
//
// Where the marks crowd, a press finds several records: the box opens on their list, the latest first, and a pick there
// opens that record's menu in the same box, with Back to the list. A press that names one record opens its menu at once.
// A request that brings its own `pick` opens on the list too, and a press there calls it and closes the box.
// Over the map a row counts what else stands at the record's own place, and opens a list of it under Back; the list of
// all paths is such a second view too.
//
// It stays open after a decision, a reason, a path or a pin press; Write a note, All fields and Start a path here
// close it. A refused write leaves the pressed row un-held and says why in that row's tooltip and in one hidden
// status. A refusal shows only while its record's menu is up. While a press waits the rows are aria-disabled,
// never `disabled`, so the pressed row keeps its focus and its tooltip.
//
// Closing: Escape and Tab return the focus to the door's opener (else the Inspector); a press or a wheel turn
// outside, a change of story, a map move a person made, and a drag close it without moving focus. Windows never
// close on it. Every word comes from `lib/tooltip-words`; a kind's label comes from the manifest, never from a
// word typed here.
//
// What this file does not do: it reads no clock (the playhead is read through its store), keeps nothing in the
// browser, selects nothing and moves no playhead or camera.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement, type RefObject } from "react";
import type maplibregl from "maplibre-gl";
import { BAR_FOCUS_RING } from "../../lib/bar-metrics";
import { bindTagDoor, recordsNear } from "../../lib/globe/tag-door";
import { canonicalKind, recordKey, sameRecord, type RecordRef, type SetDisposition } from "../../lib/marks/types";
import { keepPlace, placeMenu } from "../../lib/tag-menu/place";
import {
  BACK_ROW,
  BACK_TIP,
  FIELDS_ROW,
  FIELDS_TIP,
  HEAD_TIP,
  LIST_NAME,
  MENU_NAME,
  MORE_TIP,
  PIN_ROW,
  PIN_TIP,
  WRITE_ROW,
  WRITE_TIP,
  moreRow,
  notesLine,
  timeLine,
} from "../../lib/tooltip-words/tag-menu";
import { showAllFields } from "../../lib/all-fields";
import { useMoment } from "../../hooks/useMoment";
import { useMarksStore, useRecordNode, useRecordNotes } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { markable, useTagMenu, type TagMenuRequest } from "../../store/tag-menu";
import { noteTimeFor, placeNoteWindow, writeAbout } from "../notes/open-note";
import { longNameOf, type RecordLookup } from "../notes/record-lookup";
import { usePathRows, type PathRow } from "../paths/path-rows";
import { BUTTON_GLYPH_PX, MarkGlyph } from "../marks/glyphs";
import { CategoryList } from "../record-window/CategoryList";
import { DispositionButtons } from "../record-window/DispositionButtons";
import { kindLabelOf, statusWord } from "../record-window/record-window";
import { Panel } from "../ui";
import { showTipOn, tip } from "../ui/Tip";
import { RecordList } from "./RecordList";

const ROW = `flex h-6 w-full shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-left text-[10px] normal-case tracking-normal text-text aria-disabled:opacity-40 ${BAR_FOCUS_RING}`;
const ITEMS = '[role^="menuitem"]';
/** A row of the list by its place in it; the first where there is none. Counted among the buttons alone,
 *  for the date of a one-day list stands over them in the same box. */
const listRow = (i: number): string => `[data-record-list] button:nth-of-type(${Math.max(0, i) + 1})`;
/** Where the focus goes when the opener has left the page: the first of these that is there. */
const FALLBACKS = ['[data-yours-list] [data-head][tabindex="0"]', 'aside[aria-label="Inspector"]', ".maplibregl-canvas"];

/** The box's one view at a time: the list it opens on, the menu, the other records at the place, or all paths. */
type View = "first" | "main" | "records" | "paths";
/** The record and the row a refusal belongs to: one of the three buttons, the pin, or a path row. */
interface Refusal {
  key: string;
  row: SetDisposition | "pin" | `path:${string}`;
  line: string;
}

/** Closes the menu and hands the focus back: to the opener while it is in the page, else to a fallback. */
function leave(req: TagMenuRequest): void {
  useTagMenu.getState().close();
  const target = req.opener?.isConnected ? req.opener : FALLBACKS.map((f) => document.querySelector<HTMLElement>(f)).find(Boolean);
  target?.focus();
}

/**
 * The ways the menu leaves: Escape; a press or a wheel turn outside `root` (the event is not held back, so what
 * it hits still runs); a map move a person made (it carries the original event) or a drag. Playback's own camera
 * follow does not close it.
 */
function useLeaving(root: RefObject<HTMLElement | null>, req: TagMenuRequest, map: maplibregl.Map | null): void {
  const close = useTagMenu((s) => s.close);

  useEffect(() => {
    const inside = (t: EventTarget | null): boolean => t instanceof Node && (root.current?.contains(t) ?? false);
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      leave(req);
    };
    const onDown = (e: PointerEvent): void => {
      if (inside(e.target) || (e.target instanceof Element && e.target.closest("[data-tip-layer]"))) return;
      close();
    };
    const onWheel = (e: WheelEvent): void => {
      if (!inside(e.target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("wheel", onWheel, true);
    };
  }, [root, req, close]);

  useEffect(() => {
    if (!map) return;
    const onMove = (e: { originalEvent?: unknown }): void => {
      if (e.originalEvent) close();
    };
    const onDrag = (): void => close();
    map.on("movestart", onMove);
    map.on("dragstart", onDrag);
    return () => {
      map.off("movestart", onMove);
      map.off("dragstart", onDrag);
    };
  }, [map, close]);
}

/** The globe's canvas as the focus's way back, when it can take the focus. */
function canvasIfFocusable(map: maplibregl.Map): HTMLElement | null {
  const canvas = map.getCanvas();
  return canvas.tabIndex >= 0 ? canvas : null;
}

/**
 * The other records at one record's own point: those of the press, and over the map what the map draws there, for a mark
 * passes only its own. A mark of the bar asks nothing, for what lies behind the bar is not at the pointer.
 */
function othersAt(one: RecordRef, onMap: boolean, records: readonly RecordRef[], lookup: RecordLookup, map: maplibregl.Map | null): RecordRef[] {
  const place = lookup(one)?.lngLat;
  if (!place) return [];
  const drawn = onMap && map ? recordsNear(map, map.project([place.lng, place.lat])).filter((r) => markable(r, lookup)) : [];
  return [...new Map([...records, ...drawn].map((r) => [recordKey(r), r])).values()].filter((r) => {
    const own = lookup(r)?.lngLat;
    // About a metre: one point in the data, whatever else the pointer's box reaches.
    return !sameRecord(r, one) && !!own && Math.abs(own.lng - place.lng) < 1e-5 && Math.abs(own.lat - place.lat) < 1e-5;
  });
}

const latestFirst = (records: readonly RecordRef[], lookup: RecordLookup): RecordRef[] =>
  [...records].sort((a, b) => (lookup(b)?.time ?? 0) - (lookup(a)?.time ?? 0));

const chevron = (d: string) => (
  <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3 shrink-0">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);
const NEXT = chevron("M4.5 2.5L8 6l-3.5 3.5");
const PREVIOUS = chevron("M7.5 2.5L4 6l3.5 3.5");
const CHECK = (
  <span data-menu-check aria-hidden="true" className="ml-auto flex">
    <MarkGlyph name="check" size={BUTTON_GLYPH_PX} />
  </span>
);

interface MenuProps {
  req: TagMenuRequest;
  records: readonly RecordRef[];
  lookup: RecordLookup;
  map: maplibregl.Map | null;
}

function Menu({ req, records, lookup, map }: MenuProps) {
  const close = useTagMenu((s) => s.close);
  const nodes = useSchema((s) => s.nodes);
  // The menu remounts on each opening, so where it opens is decided once per opening.
  // Only a picked record is held: until one is, the list stands on whichever of them the case still has.
  const [picked, setRecord] = useState<RecordRef | null>(null);
  const record = picked ?? records[0];
  const [view, setView] = useState<View>(records.length > 1 || req.pick ? "first" : "main");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refusal | null>(null);
  // A refusal can come after another record was picked, so it shows only while its own record's menu is up.
  const shown = (view === "main" || view === "paths") && refused?.key === recordKey(record) ? refused : null;
  /** The record last picked from the first list: Back returns the focus to its row. */
  const fromFirst = useRef<RecordRef | null>(null);
  const info = lookup(record);
  // Where the box opened on a list, Back leads to all of that, so the row counts only what the list does not hold.
  const others = useMemo(
    () => othersAt(record, req.onMap === true, records, lookup, map).filter((r) => records.length === 1 || !records.some((x) => sameRecord(x, r))),
    [record, req, records, lookup, map],
  );
  const node = useRecordNode(record);
  const notes = useRecordNotes(record);
  const paths = usePathRows(record, lookup);
  const clock = useMoment();
  // The playhead is read only for a record with no time of its own, so a tick re-renders no other menu.
  const playhead = usePlayhead((s) => (info?.time == null ? s.playhead : 0));
  const root = useRef<HTMLDivElement>(null);
  /** The row that takes the focus after the next render. */
  const focusNext = useRef<string | null>(
    // A mark of the bar also holds records the playhead has not reached: the list begins at the latest one it has.
    // A record with no time has not been passed.
    view === "first" ? listRow(latestFirst(records, lookup).findIndex((r) => (lookup(r)?.time ?? Infinity) <= usePlayhead.getState().playhead)) : "[data-menu-write]",
  );

  // Placed before paint from its own measured size, with the side its tooltips take set on the root before the
  // first focus (the focus tooltip reads it). The box grows as the reasons open and as a second view comes: it
  // keeps its top and its left edge, and moves only as far as it must to stay in the window.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const size = () => ({ w: el.offsetWidth, h: el.offsetHeight });
    const windowSize = () => ({ w: window.innerWidth, h: window.innerHeight });
    const put = (p: { left: number; top: number }) => {
      el.style.left = `${p.left}px`;
      el.style.top = `${p.top}px`;
    };
    const home = placeMenu(size(), windowSize(), { at: req.at, rect: req.rect });
    put(home);
    el.setAttribute("data-tip-beside", home.side);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => put(keepPlace(home, size(), windowSize())));
    watch.observe(el);
    return () => watch.disconnect();
  }, [req]);

  useEffect(() => {
    const want = focusNext.current;
    focusNext.current = null;
    if (want) root.current?.querySelector<HTMLElement>(want)?.focus();
  });

  // After a refusal renders, show the pressed row's new words at once (a press hid its tooltip).
  useLayoutEffect(() => {
    if (!shown) return;
    const { row } = shown;
    const by = row === "pass" || row === "fail" || row === "wait" ? "data-disposition" : "data-menu-row";
    const el = root.current?.querySelector<HTMLElement>(`[${by}="${row}"]`);
    if (el) showTipOn(el);
  }, [shown]);

  useLeaving(root, req, map);

  if (!info) return null;

  const name = longNameOf(info.match);
  const time = info.time !== null ? clock(info.time) : null;
  const pinned = node?.pinned ?? false;
  const listed = latestFirst(view === "first" ? records : others, lookup);
  const canBack = view === "main" ? records.length > 1 : view !== "first";

  /** One store write at a time; a refused one names its row. */
  async function write(row: Refusal["row"], press: () => Promise<{ ok: true } | { ok: false; code: Parameters<typeof statusWord>[0] }>): Promise<void> {
    if (busy) return;
    const key = recordKey(record);
    setBusy(true);
    setRefused(null);
    const r = await press();
    setBusy(false);
    if (!r.ok) setRefused({ key, row, line: statusWord(r.code) });
  }

  function show(next: View, focus: string): void {
    focusNext.current = focus;
    setView(next);
  }
  function back(): void {
    if (view === "main") show("first", listRow(latestFirst(records, lookup).findIndex((r) => sameRecord(r, fromFirst.current ?? record))));
    else show("main", view === "records" ? "[data-menu-more]" : '[data-menu-row="path:choose"]');
  }

  function pick(r: RecordRef): void {
    if (req.pick) {
      req.pick(r);
      leave(req);
      return;
    }
    if (view === "first") fromFirst.current = r;
    setRecord(r);
    show("main", "[data-menu-write]");
  }

  function pressPath(row: PathRow): void {
    if (row.list) return show("paths", "[data-menu-paths] button");
    if (busy || row.why !== undefined) return;
    if (row.leaves) {
      void row.press?.();
      leave(req);
      return;
    }
    const answer = row.press?.();
    if (answer) void write(`path:${row.key}`, () => answer);
  }

  // The record's window and a new note of it, over the menu's spot; the menu's opener is kept for their close.
  function writeNote(): void {
    const box = root.current?.getBoundingClientRect();
    close();
    writeAbout(record, lookup, { at: box ? placeNoteWindow(box, "over") : undefined, opener: req.opener });
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    const target = e.target as HTMLElement;
    if (e.key === "Tab") {
      // While a field is open Tab walks it and the buttons round it; past the ends the menu closes as ever.
      if (root.current?.querySelector("input")) {
        const stops = root.current.querySelectorAll<HTMLElement>("button:not(:disabled), input");
        if (target !== stops[e.shiftKey ? 0 : stops.length - 1]) return;
      }
      e.preventDefault();
      leave(req);
      return;
    }
    // The arrows, Home and End are the field's own while one types.
    if (target.tagName === "INPUT") return;
    // Leaving the menu drops what a field holds, the arrow with Alt, Ctrl or Meta is the browser's, and from one of the
    // three buttons side by side a left arrow reads as a step to its neighbour: so Back answers none of these.
    if (e.key === "ArrowLeft" && canBack && !e.altKey && !e.ctrlKey && !e.metaKey && !root.current?.querySelector("input") && !target.closest("[data-menu-decisions]")) {
      e.preventDefault();
      back();
      return;
    }
    const items = Array.from(root.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    const at = items.findIndex((el) => el === document.activeElement);
    const go = (i: number): void => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at < 0 ? items.length - 1 : at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
  }

  const pathRow = (row: PathRow) => {
    const key = `path:${row.key}` as const;
    return (
      <button
        key={row.key}
        type="button"
        role={row.checked === undefined ? "menuitem" : "menuitemcheckbox"}
        aria-checked={row.checked}
        aria-disabled={busy || row.why !== undefined ? true : undefined}
        data-menu-row={key}
        onClick={() => pressPath(row)}
        {...tip([row.why ?? row.tip, shown?.row === key ? shown.line : null])}
        className={ROW}
      >
        <span className="truncate">{row.label}</span>
        {row.checked ? CHECK : row.list ? <span className="ml-auto flex">{NEXT}</span> : null}
      </button>
    );
  };

  const backRow = canBack ? (
    <button type="button" role="menuitem" data-menu-back onClick={back} {...tip([view === "main" ? BACK_TIP.list : BACK_TIP.menu])} className={ROW}>
      {PREVIOUS}
      {BACK_ROW}
    </button>
  ) : null;

  return (
    <div
      ref={root}
      role="menu"
      aria-label={view === "first" ? LIST_NAME : MENU_NAME(name)}
      data-tag-menu
      onKeyDown={onKeyDown}
      // The second click of a quick pair counts for nothing: the first has already moved what lies under the pointer.
      onClickCapture={(e) => {
        if (e.detail > 1) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: "fixed", zIndex: 1900, left: 0, top: 0, width: "max-content" }}
      className="font-mono"
    >
      <div className="chrome-zoom" style={{ minWidth: 208, maxWidth: view === "first" || view === "records" ? 420 : 280 }}>
        <Panel material="instrument" className="p-1 !rounded-none">
          <div data-menu-scroll className="overflow-y-auto" style={{ maxHeight: "calc(var(--vh-c, 100vh) - 26px)" }}>
            {backRow}
            {view === "first" || view === "records" ? (
              <RecordList records={listed} lookup={lookup} onPick={pick} goes={req.pick !== undefined} />
            ) : view === "paths" ? (
              <div data-menu-paths>{paths.each.map(pathRow)}</div>
            ) : (
              <>
                <div data-menu-head {...tip([HEAD_TIP, kindLabelOf(canonicalKind(record.kind), nodes), time !== null ? timeLine(time) : null])} className="px-2 pb-1 pt-0.5">
                  <div data-menu-name className="line-clamp-2 text-[10px] text-text [overflow-wrap:anywhere]">
                    {name}
                  </div>
                  {time !== null ? (
                    <div data-menu-time className="truncate text-[9px] text-muted">
                      {time}
                    </div>
                  ) : null}
                </div>
                {others.length > 0 ? (
                  <button type="button" role="menuitem" data-menu-more onClick={() => show("records", listRow(0))} {...tip([MORE_TIP])} className={`${ROW} justify-between`}>
                    {moreRow(others.length)}
                    {NEXT}
                  </button>
                ) : null}
                <div data-menu-decisions className="px-1 pb-1">
                  <DispositionButtons
                    value={node?.disposition ?? "none"}
                    busy={busy}
                    onPress={(d) => void write(d, () => useMarksStore.getState().pressDisposition(record, d))}
                    menuItems
                    refused={shown?.row === "pass" || shown?.row === "fail" || shown?.row === "wait" ? { d: shown.row, line: shown.line } : null}
                  />
                </div>
                {node?.disposition === "fail" ? (
                  <div data-menu-reasons className="px-1 pb-1">
                    <CategoryList key={recordKey(record)} record={record} value={node.category} menuItems />
                  </div>
                ) : null}
                <div aria-hidden="true" className="mx-1 my-1 border-t border-panel-border" />
                <button
                  type="button"
                  role="menuitem"
                  data-menu-write
                  onClick={writeNote}
                  {...tip([WRITE_TIP, timeLine(clock(noteTimeFor(info, playhead))), notes.length > 0 ? notesLine(notes.length) : null])}
                  className={ROW}
                >
                  {notes.length > 0 ? WRITE_ROW.another : WRITE_ROW.first}
                </button>
                {paths.rows.map(pathRow)}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={pinned}
                  aria-disabled={busy ? true : undefined}
                  data-menu-row="pin"
                  onClick={() => void write("pin", () => useMarksStore.getState().togglePin(record))}
                  {...tip([pinned ? PIN_TIP.unpin : PIN_TIP.pin, shown?.row === "pin" ? shown.line : null])}
                  className={ROW}
                >
                  <span data-menu-glyph aria-hidden="true" className="flex">
                    <MarkGlyph name="pin" size={BUTTON_GLYPH_PX} />
                  </span>
                  {PIN_ROW}
                  {pinned ? CHECK : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    showAllFields(info.match);
                  }}
                  {...tip([FIELDS_TIP])}
                  className={ROW}
                >
                  {FIELDS_ROW}
                </button>
              </>
            )}
          </div>
          <div role="status" aria-live="polite" className="sr-only">
            {shown?.line ?? ""}
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function TagMenu({ lookup, map }: { lookup: RecordLookup; map: maplibregl.Map | null }): ReactElement | null {
  const req = useTagMenu((s) => s.req);
  const close = useTagMenu((s) => s.close);
  const marksScenario = useMarksStore((s) => s.scenario);
  const notesScenario = useNotesStore((s) => s.scenario);

  // Nothing of a request outlives the component, and a change of story ends it.
  useEffect(() => () => useTagMenu.getState().close(), []);
  useEffect(
    () =>
      useNotesStore.subscribe((s, prev) => {
        if (s.scenario !== prev.scenario) useTagMenu.getState().close();
      }),
    [],
  );

  // A right press on a dot of the globe: the menu opens on the record under it, or on the list of them.
  useEffect(() => {
    if (!map) return;
    return bindTagDoor(map, (records, ev) =>
      useTagMenu.getState().open({ records, door: "globe", at: { x: ev.clientX, y: ev.clientY }, rect: null, onMap: true, opener: canvasIfFocusable(map) }),
    );
  }, [map]);

  // The records the lookup holds among the request's. It opens only while the marks hold the notes' story, so
  // the menu never reads the nodes of another story or nodes not yet loaded.
  const records = useMemo(() => (req ? req.records.filter((r) => markable(r, lookup)) : []), [req, lookup]);
  const valid = records.length > 0 && marksScenario !== null && marksScenario === notesScenario;

  useEffect(() => {
    if (req && !valid) close();
  }, [req, valid, close]);

  if (!req || !valid) return null;
  return <Menu key={req.seq} req={req} records={records} lookup={lookup} map={map} />;
}
