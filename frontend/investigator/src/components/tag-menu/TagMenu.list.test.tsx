/**
 * The right-click menu's globe door and its list: a press that finds one record opens its menu at once, one that
 * finds several lists them first, a pick opens that record's menu, and Back returns to the list. The others at a
 * record's own place are asked of the map there. The menu's own rows are TagMenu.test.tsx's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TagMenu } from "./TagMenu";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD, SCENARIO } from "../notes/test-support";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import type { ScenarioNode } from "../../lib/scenarios";
import { BACK_ROW, BACK_TIP, LIST_NAME, MENU_NAME, PIN_ROW, WRITE_ROW, moreRow } from "../../lib/tooltip-words/tag-menu";
import { useClockForm } from "../../store/clock-form";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePivotStore } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";

const REC = { kind: "stop", id: "rec-1" };
const UNTIMED = { kind: "stop", id: "rec-0" };
const LATE = { kind: "stop", id: "rec-9" };
const GONE = { kind: "stop", id: "rec-404" };
const CTX = {
  ...CONTEXT,
  entities: [
    RECORD,
    { ...RECORD, id: "rec-0", timestamp: 0, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: "Depot" } },
    { ...RECORD, id: "rec-9", timestamp: NOTE_TIME + 60_000, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: "Yard" } },
  ],
};
/** The widest the box may get, as it is laid out. */
const widest = () => (screen.getByRole("menu").firstElementChild as HTMLElement).style.maxWidth;
/** A record at a point of its own, a little way from the others. */
const APART = { kind: "stop", id: "rec-7" };
CTX.entities.push({ ...RECORD, id: "rec-7", timestamp: NOTE_TIME + 120_000, coords: { ...RECORD.coords!, lng: RECORD.coords!.lng + 0.001 }, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: "Kiosk" } });
const lookup = lookupFromContext(CTX);
const STOP_NODE = { kind: "stop", label: "Stop", palette: "accent", source: "stops" } as ScenarioNode;
const PLAY = NOTE_TIME + 3_600_000;

const openers: HTMLElement[] = [];
type OpenOver = Partial<Parameters<ReturnType<typeof useTagMenu.getState>["open"]>[0]>;
/** A request as a door would put it; the opener is a button in the page. */
function open(record: { kind: string; id: string } = REC, over: OpenOver = {}): HTMLElement {
  const opener = document.createElement("button");
  document.body.appendChild(opener);
  openers.push(opener);
  act(() => useTagMenu.getState().open({ records: [record], door: "tick", at: { x: 100, y: 100 }, rect: null, opener, ...over }));
  return opener;
}
const mount = (map: unknown = null) => render(<TagMenu lookup={lookup} map={map as never} />);
const menu = () => screen.getByRole("menu", { name: /^Your mark/ });
const listOf = () => screen.getByRole("group", { name: LIST_NAME });
const rows = () => within(listOf()).getAllByRole("menuitem");
const names = () => rows().map((r) => r.children[0].textContent);
/** The list stands first: the box is named after it and holds nothing else. */
const listFirst = () => {
  const box = screen.getByRole("menu");
  expect(box).toHaveAccessibleName(LIST_NAME);
  expect(within(box).getAllByRole("menuitem")).toEqual(rows());
  return box;
};
const more = (n: number) => within(menu()).getByRole("menuitem", { name: moreRow(n) });
const noMore = () => expect(within(menu()).queryByRole("menuitem", { name: /more at this place/ })).toBeNull();
const back = () => within(menu()).getByRole("menuitem", { name: BACK_ROW });

beforeEach(async () => {
  resetNotesTransport();
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSchema.setState({ nodes: [STOP_NODE] });
  useMarksStore.getState().clear();
  useNotesStore.setState({ scenario: null, notes: [] });
  useSelection.setState({ selected: null });
  useClockForm.setState({ h24: false });
  usePlayhead.setState({ playhead: PLAY });
  useTagMenu.setState({ req: null, seq: 0 });
  startNotesTransport(true);
  await useNotesStore.getState().load(SCENARIO);
  await useMarksStore.getState().load(SCENARIO);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const o of openers.splice(0)) o.remove();
  document.querySelectorAll('aside[aria-label="Inspector"]').forEach((a) => a.remove());
});

/** The map surface the door and the menu touch; `fire` is a right press on the canvas that finds `records`. */
function globe(opts: { focusable?: boolean } = {}) {
  const canvas = document.createElement("canvas");
  if (opts.focusable !== false) canvas.setAttribute("tabindex", "0");
  const handlers = new Map<string, (e?: unknown) => void>();
  const hits: { layer: { id: string }; properties: Record<string, unknown> }[] = [];
  const map = {
    on: vi.fn((name: string, fn: (e?: unknown) => void) => void handlers.set(name, fn)),
    off: vi.fn((name: string) => void handlers.delete(name)),
    getLayer: vi.fn((id: string) => ({ id })),
    queryRenderedFeatures: vi.fn(() => hits),
    project: vi.fn(() => ({ x: 200, y: 300 })),
    getCanvas: () => canvas,
    easeTo: vi.fn(),
    flyTo: vi.fn(),
  };
  const set = (records: { kind: string; id: string }[]): void =>
    void hits.splice(0, hits.length, ...records.map((r) => ({ layer: { id: "ml-generic-halo" }, properties: { id: r.id, kind: r.kind } })));
  const fire = (records: { kind: string; id: string }[], at = { x: 612, y: 340 }): void => {
    set(records);
    act(() => handlers.get("contextmenu")?.({ point: { x: 40, y: 60 }, originalEvent: { target: canvas, clientX: at.x, clientY: at.y } }));
  };
  return { map, canvas, handlers, fire, set };
}

describe("TagMenu: the globe's dots", () => {
  it("a press on one markable record opens its menu at once: door globe, at the press, the canvas as opener", () => {
    const g = globe();
    mount(g.map);
    g.fire([REC], { x: 612, y: 340 });
    expect(screen.getByRole("menu", { name: MENU_NAME("Corner Store") })).toBeInTheDocument();
    noMore();
    const req = useTagMenu.getState().req;
    expect(req).toMatchObject({ door: "globe", at: { x: 612, y: 340 }, rect: null, records: [REC], onMap: true });
    expect(req?.opener).toBe(g.canvas);
  });

  it("the opener is null when the canvas cannot take the focus", () => {
    const g = globe({ focusable: false });
    mount(g.map);
    g.fire([REC]);
    expect(useTagMenu.getState().req?.opener).toBeNull();
  });

  it("over three records of which the lookup lacks one, lists the other two first, the latest on top", () => {
    const g = globe();
    mount(g.map);
    g.fire([UNTIMED, GONE, REC]);
    listFirst();
    expect(names()).toEqual(["Corner Store", "Depot"]);
  });

  it("over three records of which only one is markable, opens its menu at once", () => {
    const g = globe();
    mount(g.map);
    g.fire([GONE, REC, { kind: "stop", id: "rec-405" }]);
    expect(menu()).toHaveAccessibleName(MENU_NAME("Corner Store"));
    noMore();
  });

  it("over records the lookup holds none of, nothing opens", () => {
    const g = globe();
    mount(g.map);
    g.fire([GONE, { kind: "stop", id: "rec-405" }]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("a mark over the map asks at its own record's place, not at the pointer, and its own record comes first", () => {
    const g = globe();
    mount(g.map);
    g.set([LATE]);
    open(REC, { door: "plate", onMap: true, at: { x: 500, y: 90 } });
    expect(g.map.project).toHaveBeenCalledWith([lookup(REC)?.lngLat?.lng, lookup(REC)?.lngLat?.lat]);
    expect(g.map.queryRenderedFeatures).toHaveBeenCalledWith(
      [
        [197, 297],
        [203, 303],
      ],
      expect.anything(),
    );
    expect(menu()).toHaveAccessibleName(MENU_NAME("Corner Store"));
    expect(more(1)).toBeInTheDocument();
  });

  it("lists all that lies under the pointer, and counts at a record's place no other place's and none of the list", () => {
    const g = globe();
    mount(g.map);
    // One stands 80 m from the other two: under the pointer with them, and not at their place.
    g.fire([REC, APART, UNTIMED]);
    expect(names()).toEqual(["Kiosk", "Corner Store", "Depot"]);
    fireEvent.click(rows()[1]);
    noMore();
    cleanup();
    mount(g.map);
    g.set([APART, LATE]);
    open(REC, { door: "plate", onMap: true });
    expect(more(1)).toBeInTheDocument();
  });

  it("a mark of the bar offers no record that lies behind it", () => {
    const g = globe();
    mount(g.map);
    g.set([LATE]);
    open(REC, { door: "plate", onMap: false });
    expect(g.map.queryRenderedFeatures).not.toHaveBeenCalled();
    noMore();
  });

  it("a mark that stands for several lists those alone, and a row counts what else is at a picked one's place", () => {
    const g = globe();
    mount(g.map);
    g.set([LATE]);
    open(REC, { door: "plate", onMap: true, records: [REC, UNTIMED] });
    listFirst();
    expect(names()).toEqual(["Corner Store", "Depot"]);
    fireEvent.click(rows()[0]);
    fireEvent.click(more(1));
    expect(names()).toEqual(["Yard"]);
    // From a record that the first list did not hold, Back still returns there.
    fireEvent.click(rows()[0]);
    expect(menu()).toHaveAccessibleName(MENU_NAME("Yard"));
    fireEvent.click(back());
    listFirst();
    expect(document.activeElement).toBe(rows()[0]);
    cleanup();
    mount(g.map);
    open(REC, { door: "tick", onMap: false, records: [REC, UNTIMED] });
    listFirst();
    expect(names()).toEqual(["Corner Store", "Depot"]);
  });

  it("opens no menu while the marks story is not the notes story", () => {
    const g = globe();
    mount(g.map);
    act(() => useMarksStore.getState().clear());
    g.fire([REC, UNTIMED]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("moves no selection and calls neither easeTo nor flyTo", () => {
    const g = globe();
    mount(g.map);
    g.fire([REC, UNTIMED]);
    fireEvent.click(rows()[1]);
    fireEvent.click(back());
    fireEvent.click(rows()[0]);
    expect(useSelection.getState().selected).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(PLAY);
    expect(g.map.easeTo).not.toHaveBeenCalled();
    expect(g.map.flyTo).not.toHaveBeenCalled();
  });

  it("binds nothing with a null map, binds when a map arrives, and unbinds with the component", () => {
    const g = globe();
    const view = mount(null);
    expect(g.map.on).not.toHaveBeenCalled();
    view.rerender(<TagMenu lookup={lookup} map={g.map as never} />);
    expect(g.handlers.has("contextmenu")).toBe(true);
    view.unmount();
    expect(g.handlers.has("contextmenu")).toBe(false);
  });
});

describe("TagMenu: the list first, then more at this place", () => {
  /** What a press on the map opens over three records: the list. */
  const openList = () => {
    const opener = open(REC, { door: "globe", records: [REC, UNTIMED, LATE], at: { x: 300, y: 200 } });
    mount();
    return opener;
  };
  /** A mark over the map that stands for one record: its menu, and two more at this place. */
  const openThree = () => {
    const g = globe();
    g.set([REC, UNTIMED, LATE]);
    mount(g.map);
    return open(LATE, { door: "plate", onMap: true });
  };

  it("lists every record at the place, the latest first and one with no time last, the focus on the first", () => {
    openList();
    listFirst();
    expect(names()).toEqual(["Yard", "Corner Store", "Depot"]);
    expect(document.activeElement).toBe(rows()[0]);
  });

  it("puts the focus on the right row under the date that heads a one-day list", () => {
    mount();
    open(REC, { records: [REC, LATE] });
    expect(names()).toEqual(["Yard", "Corner Store"]);
    expect(document.activeElement).toBe(rows()[0]);
    fireEvent.click(rows()[1]);
    fireEvent.click(back());
    expect(document.activeElement).toBe(rows()[1]);
  });

  it("a pick opens that record's menu in the same box, the focus on Write a note", () => {
    openList();
    const box = listFirst();
    fireEvent.click(rows()[1]);
    expect(menu()).toBe(box);
    expect(menu()).toHaveAccessibleName(MENU_NAME("Corner Store"));
    expect(document.activeElement).toBe(within(menu()).getByRole("menuitem", { name: WRITE_ROW.first }));
    // The others of the press are under Back, so no row counts them.
    noMore();
  });

  it("Back at the top of that menu and the left arrow return to the list, the focus on the row that was picked", () => {
    openList();
    fireEvent.click(rows()[1]);
    expect(within(menu()).getAllByRole("menuitem")[0]).toBe(back());
    fireEvent.click(back());
    listFirst();
    expect(document.activeElement).toBe(rows()[1]);
    fireEvent.click(rows()[2]);
    expect(menu()).toHaveAccessibleName(MENU_NAME("Depot"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    listFirst();
    expect(document.activeElement).toBe(rows()[2]);
  });

  it("Back puts the focus on the row picked from the first list, also after a record that list does not hold", () => {
    const g = globe();
    mount(g.map);
    g.set([LATE]);
    open(REC, { door: "plate", onMap: true, records: [REC, UNTIMED] });
    fireEvent.click(rows()[1]);
    fireEvent.click(more(1));
    fireEvent.click(rows()[0]);
    expect(menu()).toHaveAccessibleName(MENU_NAME("Yard"));
    fireEvent.click(back());
    listFirst();
    expect(document.activeElement).toBe(rows()[1]);
  });

  it("counts a record with no time as not passed: before every timed one, the list begins on its first row", () => {
    usePlayhead.setState({ playhead: NOTE_TIME - 1 });
    openList();
    expect(names()).toEqual(["Yard", "Corner Store", "Depot"]);
    expect(document.activeElement).toBe(rows()[0]);
  });

  it("says on Back where it leads: to the list from a picked menu, to the menu from a second view", () => {
    openList();
    fireEvent.click(rows()[1]);
    expect(back()).toHaveAttribute("data-tip", BACK_TIP.list);
    cleanup();
    openThree();
    fireEvent.click(more(2));
    expect(back()).toHaveAttribute("data-tip", BACK_TIP.menu);
  });

  it("marks Back's row, for a sheet moves its arrow, and gives the arrow no margin of its own", () => {
    openList();
    fireEvent.click(rows()[1]);
    expect(back()).toHaveAttribute("data-menu-back");
    expect(back().querySelector("svg")?.getAttribute("class")).not.toMatch(/\bm[lx]?-/);
  });

  it("a menu that opened at once has no way back, for there was no list", () => {
    open();
    mount();
    expect(within(menu()).queryByRole("menuitem", { name: BACK_ROW })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(menu()).toHaveAccessibleName(MENU_NAME("Corner Store"));
  });

  it("begins at the latest record the playhead has passed, for a mark of the bar holds later ones too", () => {
    usePlayhead.setState({ playhead: NOTE_TIME });
    openList();
    expect(names()).toEqual(["Yard", "Corner Store", "Depot"]);
    expect(document.activeElement).toBe(rows()[1]);
  });

  it("has no way back from the first list: the left arrow leaves it as it is", () => {
    openList();
    fireEvent.keyDown(rows()[0], { key: "ArrowLeft" });
    listFirst();
    expect(document.activeElement).toBe(rows()[0]);
  });

  it("Escape and Tab in the first list hand the focus to what it was opened from", () => {
    for (const key of ["Escape", "Tab"]) {
      const opener = openList();
      fireEvent.keyDown(rows()[0], { key });
      expect(useTagMenu.getState().req).toBeNull();
      expect(document.activeElement).toBe(opener);
      cleanup();
    }
  });

  it("lists the others, the latest first and one with no time last, under Back", () => {
    openThree();
    expect(menu()).toHaveAccessibleName(MENU_NAME("Yard"));
    fireEvent.click(more(2));
    expect(names()).toEqual(["Corner Store", "Depot"]);
    expect(back()).toBeInTheDocument();
    expect(document.activeElement).toBe(rows()[0]);
  });

  it("a press on a row makes the menu be about it, in the same box, the focus on Write a note", () => {
    openThree();
    const box = menu();
    fireEvent.click(more(2));
    fireEvent.click(rows()[1]);
    expect(menu()).toBe(box);
    expect(menu()).toHaveAccessibleName(MENU_NAME("Depot"));
    expect(document.activeElement).toBe(within(menu()).getByRole("menuitem", { name: WRITE_ROW.first }));
    expect(within(menu()).getByRole("menuitemcheckbox", { name: PIN_ROW })).toBeInTheDocument();
    expect(more(2)).toBeInTheDocument();
  });

  it("Back and the left arrow return, the focus on the row that opened the view", () => {
    openThree();
    fireEvent.click(more(2));
    fireEvent.click(back());
    expect(document.activeElement).toBe(more(2));
    fireEvent.click(more(2));
    fireEvent.keyDown(rows()[0], { key: "ArrowLeft" });
    expect(screen.queryByRole("group", { name: LIST_NAME })).toBeNull();
    expect(document.activeElement).toBe(more(2));
  });

  it("the arrows walk Back and the rows, and Home and End go to the ends", () => {
    openThree();
    fireEvent.click(more(2));
    fireEvent.keyDown(rows()[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(back());
    fireEvent.keyDown(back(), { key: "End" });
    expect(document.activeElement).toBe(rows()[1]);
    fireEvent.keyDown(rows()[1], { key: "ArrowDown" });
    expect(document.activeElement).toBe(back());
  });

  it("Escape, Tab, a press outside and a turn of the wheel outside close it from the second view too", () => {
    for (const leaveBy of [
      () => fireEvent.keyDown(document.body, { key: "Escape" }),
      () => fireEvent.keyDown(rows()[0], { key: "Tab" }),
      () => fireEvent.pointerDown(document.body),
      () => fireEvent.wheel(document.body),
    ]) {
      openThree();
      fireEvent.click(more(2));
      fireEvent.wheel(listOf());
      expect(useTagMenu.getState().req).not.toBeNull();
      leaveBy();
      expect(useTagMenu.getState().req).toBeNull();
      cleanup();
    }
  });

  it("holds all of a long stack: no cap", () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ kind: "stop", id: `m-${i}` }));
    const bigLookup = lookupFromContext({
      ...CONTEXT,
      entities: many.map((r, i) => ({ ...RECORD, id: r.id, timestamp: NOTE_TIME + i, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: `Stop ${i}` } })),
    });
    open(many[0], { door: "globe", records: many });
    render(<TagMenu lookup={bigLookup} map={null} />);
    expect(rows()).toHaveLength(250);
  });

  it("lets the list be wider than the menu, so a long name has room, and gives the menu its own width back", () => {
    mount();
    open(REC, { records: [REC, LATE] });
    expect(widest()).toBe("420px");
    fireEvent.click(rows()[0]);
    expect(widest()).toBe("280px");
  });

  it("keeps the first list when the first record of the press leaves the case, with the others in it", () => {
    const view = mount();
    open(REC, { records: [REC, LATE] });
    view.rerender(<TagMenu lookup={(r) => (r.id === REC.id ? null : lookup(r))} map={null} />);
    expect(names()).toEqual(["Yard"]);
  });
});
