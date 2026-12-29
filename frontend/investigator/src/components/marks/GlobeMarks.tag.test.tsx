/**
 * The right-click menu from the plates on the globe: a single plate and a member of an unfolded pile open
 * the menu on their own record (door "plate", the plate's button as the opener, the page's own menu
 * prevented) and open no window; the pile's own plate does nothing. The menu's store is read, not the
 * menu. Maplibre is mocked: a marker puts its element in the map's container, as the marks' other tests do.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import type maplibregl from "maplibre-gl";
import { GlobeMarks } from "./GlobeMarks";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD, SCENARIO } from "../notes/test-support";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePivotData } from "../../store/pivot-data";
import { usePivotStore } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";
import { makeNode } from "../../lib/notes/test-fixtures";
import type { Entity } from "../../lib/entity";
import type { RecordNode } from "../../lib/marks/types";

const live = vi.hoisted(() => ({ els: [] as HTMLElement[] }));
vi.mock("maplibre-gl", () => {
  class Marker {
    el: HTMLElement;
    constructor(opts: { element: HTMLElement }) {
      this.el = opts.element;
    }
    setLngLat() {
      return this;
    }
    addTo(map: { getCanvasContainer(): HTMLElement }) {
      map.getCanvasContainer().appendChild(this.el);
      live.els.push(this.el);
      return this;
    }
    remove() {
      this.el.remove();
      live.els = live.els.filter((e) => e !== this.el);
      return this;
    }
  }
  return { default: { Marker }, Marker };
});

function fakeMap() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  return {
    getCanvasContainer: () => container,
    on: vi.fn(),
    off: vi.fn(),
    project: vi.fn(([lng, lat]: [number, number]) => ({ x: lng * 100, y: -lat * 100 })),
    getCenter: () => ({ lng: -95, lat: 30 }),
  } as unknown as maplibregl.Map;
}

const HOUSTON = { lng: -95.37, lat: 29.76 };
const REF = (id: string) => ({ kind: "stop", id });
const KEY = (id: string) => `stop:${id}`;
/** A record `dx` px right of Houston at the stub's 100 px a degree, `at` seconds after the fixture's time. */
const ent = (id: string, dx: number, at: number): Entity => ({
  ...RECORD,
  id,
  timestamp: NOTE_TIME + at * 1000,
  coords: { lng: HOUSTON.lng + dx / 100, lat: HOUSTON.lat },
  displayMetadata: { ...RECORD.displayMetadata, primaryLabel: `Place ${id}` },
});
// Three records within a pixel or two of one another pile; one alone does not.
const THREE = [ent("hou-1", 0, -50), ent("hou-2", 0.4, -40), ent("hou-3", 0.8, -30)];
const THREE_NODES: RecordNode[] = [
  makeNode({ record: REF("hou-1"), disposition: "pass" }),
  makeNode({ record: REF("hou-2"), disposition: "fail" }),
  makeNode({ record: REF("hou-3"), disposition: "wait" }),
];
const lookupOf = (entities: Entity[]) => lookupFromContext({ ...CONTEXT, entities });

function state(nodes: RecordNode[]) {
  live.els = [];
  usePivotStore.setState({ windows: [], nextZ: 20 });
  usePlayhead.setState({
    playhead: NOTE_TIME + 100000,
    minTime: NOTE_TIME - 100000,
    maxTime: NOTE_TIME + 100000,
    windowMin: NOTE_TIME - 100000,
    windowMax: NOTE_TIME + 100000,
    isPlaying: false,
  });
  useSelection.setState({ selected: null });
  useLayers.setState({ showAuths: true, showLogins: true, showPlaces: false, hiddenKinds: [], hiddenValues: {}, yoursOn: false });
  useSchema.setState({ nodes: [] });
  usePivotData.setState({ entities: [] });
  useNotesStore.setState({ scenario: SCENARIO, notes: [], customCategories: [], error: null });
  useMarksStore.setState({ scenario: SCENARIO, nodes, paths: [] });
  useTagMenu.setState({ req: null, seq: 0 });
}
/** The single plates: buttons that are a marker's own element (a pile's buttons sit inside a div). */
const plates = () => live.els.filter((e) => e.tagName === "BUTTON");
const pileBtn = () => document.querySelector("[data-mark-pile]") as HTMLElement;
const column = () => Array.from(document.querySelectorAll("button[data-mark]")).filter((b) => b.getAttribute("data-mark") !== "") as HTMLElement[];
/** A cancelable right-click, as the browser sends it (and as the menu key does), with its position. */
function rightClick(el: HTMLElement): MouseEvent {
  // happy-dom reports tabIndex -1 for a bare button (a browser says 0): the fixture says it in the markup.
  el.setAttribute("tabindex", "0");
  const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 210, clientY: 63 });
  el.dispatchEvent(ev);
  return ev;
}

describe("a right-click on a single plate on the globe", () => {
  beforeEach(() => state([THREE_NODES[0]]));

  it("opens the menu on its record: door plate, the pointer's place, the plate as the opener, the page's own menu prevented", () => {
    render(<GlobeMarks map={fakeMap()} lookup={lookupOf(THREE)} />);
    expect(plates()).toHaveLength(1);
    const p = plates()[0];
    const ev = rightClick(p);
    const req = useTagMenu.getState().req;
    expect(req?.records).toEqual([REF("hou-1")]);
    expect(req?.door).toBe("plate");
    expect(req?.at).toEqual({ x: 210, y: 63 });
    expect(req?.rect).toBeNull();
    expect(req?.opener).toBe(p);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("opens no window and moves neither the playhead nor the selection; a click still opens the record's window", () => {
    render(<GlobeMarks map={fakeMap()} lookup={lookupOf(THREE)} />);
    const before = usePlayhead.getState().playhead;
    rightClick(plates()[0]);
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(usePlayhead.getState().playhead).toBe(before);
    expect(useSelection.getState().selected).toBeNull();
    fireEvent.click(plates()[0]);
    expect(usePivotStore.getState().windows).toHaveLength(1);
  });

  it("the listener goes with the plate: a right-click on a plate taken off the map opens nothing", () => {
    const { unmount } = render(<GlobeMarks map={fakeMap()} lookup={lookupOf(THREE)} />);
    const p = plates()[0];
    unmount();
    rightClick(p);
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("a plate rebuilt for another marked record opens the record it holds now", () => {
    const lookup = lookupOf(THREE);
    const { rerender } = render(<GlobeMarks map={fakeMap()} lookup={lookup} />);
    const p = plates()[0];
    rightClick(p);
    expect(useTagMenu.getState().req?.records).toEqual([REF("hou-1")]);
    // The same place, now marked on another record only: the marker is rebuilt for the new view.
    useMarksStore.setState({ nodes: [THREE_NODES[1]] });
    rerender(<GlobeMarks map={fakeMap()} lookup={lookup} />);
    useTagMenu.setState({ req: null });
    rightClick(plates()[0]);
    expect(useTagMenu.getState().req?.records).toEqual([REF("hou-2")]);
  });
});

describe("a right-click on a pile on the globe", () => {
  beforeEach(() => state(THREE_NODES));

  it("on the pile's plate opens the menu on the pile's records: no window, still folded", () => {
    render(<GlobeMarks map={fakeMap()} lookup={lookupOf(THREE)} />);
    expect(pileBtn()).not.toBeNull();
    const ev = rightClick(pileBtn());
    const req = useTagMenu.getState().req;
    expect(req?.records.map((r) => r.id).sort()).toEqual(["hou-1", "hou-2", "hou-3"]);
    expect(req?.door).toBe("plate");
    expect(ev.defaultPrevented).toBe(true);
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(pileBtn().getAttribute("aria-expanded")).toBe("false");
  });

  it("on a member's plate in the unfolded column opens the menu on that member's record, and the column stays unfolded", () => {
    render(<GlobeMarks map={fakeMap()} lookup={lookupOf(THREE)} />);
    fireEvent.click(pileBtn());
    expect(column()).toHaveLength(3);
    const m = column().find((b) => b.getAttribute("data-mark") === KEY("hou-2")) as HTMLElement;
    const ev = rightClick(m);
    const req = useTagMenu.getState().req;
    expect(req?.records).toEqual([REF("hou-2")]);
    expect(req?.door).toBe("plate");
    expect(req?.at).toEqual({ x: 210, y: 63 });
    expect(req?.opener).toBe(m);
    expect(ev.defaultPrevented).toBe(true);
    expect(pileBtn().getAttribute("aria-expanded")).toBe("true");
    expect(column()).toHaveLength(3);
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(useSelection.getState().selected).toBeNull();
  });

  it("each member opens the menu on its own record", () => {
    render(<GlobeMarks map={fakeMap()} lookup={lookupOf(THREE)} />);
    fireEvent.click(pileBtn());
    for (const id of ["hou-1", "hou-2", "hou-3"]) {
      rightClick(column().find((b) => b.getAttribute("data-mark") === KEY(id)) as HTMLElement);
      expect(useTagMenu.getState().req?.records).toEqual([REF(id)]);
    }
  });
});
