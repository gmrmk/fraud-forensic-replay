/**
 * The globe layer of the investigator's paths, mounted on a fake map over the real stores: what it asks
 * of the map, where the circles stand, what a press, a key and a hover on them do, and what it does after a style swap. The map is
 * a fake that keeps what it is given and the Marker a recorder, so these tests say what the layer does,
 * not how the real globe draws it (that needs a real render).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, render } from "@testing-library/react";
import type maplibregl from "maplibre-gl";
import { CustomPathGlobeLayer } from "./CustomPathGlobeLayer";
import { CPATH, useRowsOnGlobe } from "./custom-path-map";
import { DRAFT_ID, DRAFT_OPACITY } from "./path-geometry";
import { shownPathOf, usePathSession } from "./path-session";
import { manifestRowToEntity } from "../../lib/adapters/manifest-row";
import { dataPathId, type DataPath } from "../../lib/data-paths";
import { recordNode } from "../../lib/verdict-fixtures";
import { makeNode, makePath } from "../../lib/notes/test-fixtures";
import { resolvePalette } from "../../theme/resolve";
import { useClockForm } from "../../store/clock-form";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useMatches } from "../../store/matches";
import { useNavigation } from "../../store/navigation";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";
import { useTheme } from "../../store/theme";

const live = vi.hoisted(() => ({
  markers: [] as { el: HTMLElement; opts: Record<string, unknown>; lngLat: [number, number] | null; offset: [number, number] }[],
  words: 0,
}));

vi.mock("maplibre-gl", () => {
  class Marker {
    el: HTMLElement;
    opts: Record<string, unknown>;
    lngLat: [number, number] | null = null;
    offset: [number, number];
    constructor(opts: { element: HTMLElement; offset: [number, number] }) {
      this.el = opts.element;
      this.opts = opts;
      this.offset = opts.offset;
    }
    setOffset(offset: [number, number]) {
      this.offset = offset;
      return this;
    }
    setLngLat(ll: [number, number]) {
      this.lngLat = ll;
      return this;
    }
    addTo(map: { getCanvasContainer(): HTMLElement }) {
      map.getCanvasContainer().appendChild(this.el);
      live.markers.push(this);
      return this;
    }
    remove() {
      this.el.remove();
      live.markers = live.markers.filter((m) => m !== this);
      return this;
    }
  }
  return { default: { Marker }, Marker };
});

const tips = vi.hoisted(() => ({ last: null as string[] | null }));
vi.mock("../ui/Tip", async (orig) => ({ ...(await orig<typeof import("../ui/Tip")>()), showTipAt: (_at: unknown, lines?: string[]) => (tips.last = lines ?? null) }));

// Counts the words built for the circles, so a render of the layer can be counted; the words stay real.
vi.mock("./plate-words", async (orig) => {
  const real = await orig<typeof import("./plate-words")>();
  return {
    ...real,
    plateWords: (...a: Parameters<typeof real.plateWords>) => {
      live.words += 1;
      return real.plateWords(...a);
    },
  };
});

type Handler = (e?: unknown) => void;
interface FakeSource {
  data: GeoJSON.FeatureCollection;
  setData: Mock<[GeoJSON.FeatureCollection], void>;
}

function fakeMap() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const st = {
    loaded: true,
    /** Px to a degree, and the longitude from which a place lies behind the globe. */
    scale: 1000,
    edge: Infinity,
    moving: false,
    sources: new Map<string, FakeSource>(),
    layers: [] as { id: string }[],
    images: new Set<string>(),
    paint: [] as [string, string, unknown][],
    plain: [] as { type: string; fn: Handler }[],
    delegated: [] as { type: string; layer: string; fn: Handler }[],
    calls: [] as string[],
  };
  const map = {
    getCanvasContainer: () => container,
    getContainer: () => container,
    isMoving: () => st.moving,
    project: (p: [number, number] | { lng: number; lat: number }) => {
      const [lng, lat] = Array.isArray(p) ? p : [p.lng, p.lat];
      return { x: 700 + (lng + 95) * st.scale, y: 400 - (lat - 30) * st.scale };
    },
    unproject: ([x, y]: [number, number]) => ({ lng: (x - 700) / st.scale - 95, lat: 30 - (y - 400) / st.scale }),
    transform: { isLocationOccluded: ({ lng }: { lng: number }) => lng > st.edge },
    isStyleLoaded: () => st.loaded,
    getSource: (id: string) => st.sources.get(id),
    addSource: (id: string, spec: { data: GeoJSON.FeatureCollection }) => {
      st.calls.push("addSource");
      const source: FakeSource = {
        data: spec.data,
        setData: vi.fn((d: GeoJSON.FeatureCollection) => {
          source.data = d;
        }),
      };
      st.sources.set(id, source);
    },
    getLayer: (id: string) => st.layers.find((l) => l.id === id),
    addLayer: (spec: { id: string }) => {
      st.calls.push("addLayer");
      st.layers.push({ id: spec.id });
    },
    setPaintProperty: (layer: string, name: string, value: unknown) => st.paint.push([layer, name, value]),
    hasImage: (id: string) => st.images.has(id),
    addImage: (id: string) => {
      st.calls.push("addImage");
      st.images.add(id);
    },
    on: (type: string, a: string | Handler, b?: Handler) => {
      if (typeof a === "string") st.delegated.push({ type, layer: a, fn: b! });
      else st.plain.push({ type, fn: a });
    },
    off: (type: string, a: string | Handler, b?: Handler) => {
      if (typeof a === "string") st.delegated = st.delegated.filter((h) => !(h.type === type && h.layer === a && h.fn === b));
      else st.plain = st.plain.filter((h) => !(h.type === type && h.fn === a));
    },
    getCanvas: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }),
  };
  const fire = (type: string) => [...st.plain].filter((h) => h.type === type).forEach((h) => h.fn());
  /** A style swap: everything the layer added is gone, and the style is loading. */
  const wipe = () => {
    st.sources.clear();
    st.layers.length = 0;
    st.images.clear();
  };
  return { map: map as unknown as maplibregl.Map, st, fire, wipe };
}

/** A Proxy that records every property read on it: the layer must not touch the map at all. */
function touchyMap() {
  const touched: string[] = [];
  const map = new Proxy({}, { get: (_t, k) => (touched.push(String(k)), () => undefined) });
  return { map: map as unknown as maplibregl.Map, touched };
}

const T0 = Date.parse("2026-05-21T14:00:00Z");
const HOUR = 3_600_000;
const row = (n: number) => ({ id: `e${n}`, acct: `a${n}`, gadget: "g", when: new Date(T0 + (n - 1) * HOUR).toISOString(), y: 29.7 + n * 0.05, x: -95.4 + n * 0.1 });
const ENTITIES = [1, 2, 3, 4].map((n) => manifestRowToEntity(recordNode, row(n)));
const ref = (n: number | string) => ({ kind: "login_like", id: typeof n === "number" ? `e${n}` : n });
const PATH_ID = (c: string) => `path-${c.repeat(32)}`;
const path = (c: string, stops: ReturnType<typeof ref>[], seq = 1, name = `Path ${seq}`) => makePath({ id: PATH_ID(c), seq, name, stops });
const FOUR = [ref(1), ref(2), ref(3), ref(4)];
/** One seat's path as the data holds it. */
const dataPath = (stops: ReturnType<typeof ref>[]): DataPath => ({
  ...makePath({ id: dataPathId("login_like", "seat-7259"), seq: 0, name: "seat-7259", stops }), kind: "login_like", countries: ["US"], miles: 12,
});
/** The colour of a line: the lit path's, and beside it an unlit one's. */
const orUnlit = (unlit: string, lit: string) => ["case", ["==", ["get", "unlit"], true], unlit, lit];

const sourceData = (f: ReturnType<typeof fakeMap>) => f.st.sources.get(CPATH.source)!.data.features;
const runs = (f: ReturnType<typeof fakeMap>) => sourceData(f).filter((x) => x.properties?.role === "run");
const discs = () => live.markers.flatMap((m) => [...m.el.querySelectorAll<HTMLElement>("[data-stop-disc]")]);
const numbers = () => discs().map((d) => d.textContent);
/** The marker of a circle by its number (of a path, by its place in the list, when there are two). */
const circle = (n: number | string, nth = 0) => live.markers.filter((m) => m.el.querySelector("[data-stop-disc]")?.textContent === String(n))[nth];
const more = () => live.markers.find((m) => m.el.querySelector("[data-row-more]"))!;
const key = (el: HTMLElement, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
const focused = () => document.activeElement?.textContent;
/** Records at the place of record 1: ids e11, e12 and on, an hour apart. */
const crowd = (n: number) => Array.from({ length: n }, (_, i) => manifestRowToEntity(recordNode, { ...row(11 + i), y: row(1).y, x: row(1).x }));
/** A path with `n` stops at one place, then record 4 elsewhere. */
const crowded = (n: number, c = "a", seq = 1) => path(c, [...Array.from({ length: n }, (_, i) => ref(11 + i)), ref(4)], seq);

function resetStores() {
  useSchema.setState({ nodes: [recordNode] });
  usePivotData.setState({ entities: ENTITIES, transactions: [], logins: [], accountEvents: [], transfers: [] });
  useMarksStore.setState({ scenario: "card-fraud", paths: [], nodes: [] });
  usePathSession.setState({ draft: null, hidden: [], chosen: null, shown: null, pointed: null, picked: null });
  useDataPaths.getState().set([], []);
  useMatches.setState({ active: null });
  useSelection.setState({ selected: null });
  useTagMenu.setState({ req: null });
  usePlayhead.setState({ playhead: T0 + 10 * HOUR, minTime: T0, maxTime: T0 + 10 * HOUR, windowMin: T0, windowMax: T0 + 10 * HOUR });
  useLayers.setState({ hiddenKinds: [], hiddenValues: {} });
  useClockForm.setState({ h24: false });
  useTheme.setState({ theme: "dark", color: useTheme.getState().color });
  useNavigation.setState({ navigate: vi.fn(), panTo: vi.fn() });
}

beforeEach(() => {
  document.body.innerHTML = "";
  live.markers = [];
  live.words = 0;
  resetStores();
});
afterEach(() => {
  document.body.innerHTML = "";
});

describe("CustomPathGlobeLayer draws nothing and asks nothing of the map until a path is drawn", () => {
  it("with no saved path and no draft renders nothing and touches no method of the map", () => {
    const m = touchyMap();
    const { container } = render(<CustomPathGlobeLayer map={m.map} />);
    expect(container.innerHTML).toBe("");
    expect(live.markers).toEqual([]);
    expect(m.touched).toEqual([]);
  });

  it("renders nothing and asks nothing with no map yet", () => {
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    const { container } = render(<CustomPathGlobeLayer map={null} />);
    expect(container.innerHTML).toBe("");
    expect(live.markers).toEqual([]);
  });

  it("with only a hidden path still touches nothing", () => {
    const m = touchyMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    usePathSession.setState({ hidden: [PATH_ID("a")] });
    render(<CustomPathGlobeLayer map={m.map} />);
    expect(m.touched).toEqual([]);
  });
});

describe("CustomPathGlobeLayer draws a saved path", () => {
  it("adds the layers and gives the map the four stops: a run of four points and four circles", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(f.st.layers.map((l) => l.id)).toEqual([CPATH.casing, CPATH.line, CPATH.later, CPATH.hit, CPATH.clear]);
    const run = runs(f);
    expect(run).toHaveLength(1);
    expect((run[0].geometry as GeoJSON.LineString).coordinates).toHaveLength(4);
    expect(live.markers).toHaveLength(4);
    expect(numbers()).toEqual(["1", "2", "3", "4"]);
    expect(document.querySelector("[data-stop-plate]")).toBeNull();
  });

  it("puts each circle on its record's place, its middle on the point", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    for (const m of live.markers) expect(m.opts).toMatchObject({ anchor: "center", offset: [0, 0], opacityWhenCovered: 0 });
    expect(live.markers[0].lngLat).toEqual([ENTITIES[0].coords!.lng, ENTITIES[0].coords!.lat]);
  });

  it("words each circle: its place in the path, its record and its time, on the button", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    const el = live.markers[1].el;
    expect(el.getAttribute("aria-label")).toBe("Stop 2 of 4, Path 1. Login-like: e2");
    expect(el.getAttribute("data-tip")?.split("\n").slice(0, 2)).toEqual(["Stop 2 of 4, Path 1", "Login-like: e2"]);
    expect(el.getAttribute("data-tip")?.split("\n")[2]).toMatch(/^Time: /);
    expect(el.getAttribute("data-tip")?.split("\n")[3]).toMatch(/^From stop 1: \d/);
    // What he put on the record comes from the marks.
    act(() => useMarksStore.setState({ nodes: [makeNode({ record: { kind: ENTITIES[1].kind, id: "e2" }, disposition: "fail" })] }));
    expect(el.getAttribute("data-tip")).toContain("You marked this Fail.");
  });

  it("skips a stop that is not shown: circles 1, 3 and 4 and a run of three points", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", [ref(1), ref("gone"), ref(3), ref(4)])] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(numbers()).toEqual(["1", "3", "4"]);
    expect((runs(f)[0].geometry as GeoJSON.LineString).coordinates).toHaveLength(3);
  });

  it("skips every stop of a kind the Layers switches leave off", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    useLayers.setState({ hiddenKinds: ["login_like"] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(live.markers).toEqual([]);
  });

  it("draws nothing for a path switched off, and draws it again when it is switched on", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(live.markers).toHaveLength(4);
    act(() => usePathSession.getState().toggleHidden(PATH_ID("a")));
    expect(live.markers).toEqual([]);
    expect(sourceData(f)).toEqual([]);
    act(() => usePathSession.getState().toggleHidden(PATH_ID("a")));
    expect(live.markers).toHaveLength(4);
  });

  it("draws a circle in its colour with the path chosen or nothing chosen, and in the one flat grey when another path is", () => {
    const f = fakeMap();
    useMarksStore.setState({
      paths: [path("a", [ref(1), ref(2)], 1), path("b", [ref(3), ref(4)], 2)],
      nodes: [makeNode({ record: ref(1), disposition: "fail" })],
    });
    render(<CustomPathGlobeLayer map={f.map} />);
    const inks = () => discs().map((d) => d.parentElement!.style.getPropertyValue("--text"));
    expect(inks()).toEqual(["", "", "", ""]);
    expect(discs()[0].style.borderColor).toBe("var(--alarm-on-panel)");
    act(() => usePathSession.getState().choose(PATH_ID("b")));
    expect(inks()).toEqual(["var(--unlit)", "var(--unlit)", "", ""]);
    // The grey is one colour, so a decision's own does not stay on it, and nothing is see-through.
    expect(discs()[0].style.borderColor).toBe("var(--text)");
    expect(discs()[0].querySelector("[data-disc-sign]")).toBeNull();
    expect(discs().map((d) => d.parentElement!.style.opacity)).toEqual(["", "", "", ""]);
    // The words keep it.
    expect(live.markers[0].el.getAttribute("aria-label")).toMatch(/fail/i);
    expect(runs(f).map((r) => [r.properties?.pathId, r.properties?.unlit])).toEqual([[PATH_ID("a"), true], [PATH_ID("b"), undefined]]);
  });

  it("draws a picked path of the data as a saved one, alone with its circles, and the lines of the saved ones beside it in the grey", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", [ref(1), ref(2)])] });
    const data = dataPath([ref(2), ref(3), ref(4)]);
    useDataPaths.getState().set([data], [data]);
    useLayers.setState({ pathKinds: { login_like: true } });
    usePathSession.setState({ picked: data.id });
    render(<CustomPathGlobeLayer map={f.map} />);
    // A record that is a stop of both has one number, the picked path's.
    expect(numbers()).toEqual(["1", "2", "3"]);
    expect(runs(f).map((r) => [r.properties?.pathId, r.properties?.unlit])).toEqual([[PATH_ID("a"), true], [data.id, undefined]]);
    expect(live.markers[0].el.getAttribute("aria-label")).toMatch(/^Stop 1 of 3, seat-7259\./);
    // Its line goes by its name: the investigator did not make it.
    const seg = sourceData(f).find((x) => x.properties?.role === "seg" && x.properties.pathId === data.id);
    f.st.delegated.find((h) => h.type === "mousemove")!.fn({ point: { x: 1, y: 1 }, features: [seg] });
    expect(tips.last?.slice(0, 2)).toEqual(["seat-7259", "Stop 1 to stop 2"]);
    // Let go, or its line switched off: the saved path stands alone again.
    act(() => usePathSession.getState().setHidden([data.id]));
    expect(runs(f).map((r) => r.properties?.unlit)).toEqual([undefined]);
    expect(numbers()).toEqual(["1", "2"]);
  });

  it("while Matches is open no saved or picked path is drawn, and the draft is", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", [ref(1), ref(2)])] });
    usePathSession.setState({ picked: PATH_ID("a") });
    act(() => usePathSession.getState().start("Path 2"));
    act(() => void usePathSession.getState().addStop(ref(3)));
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(numbers()).toEqual(["1", "2", "1"]);
    act(() => useMatches.setState({ active: { mode: "rule", decisionId: "d" } }));
    expect(live.markers.map((m) => m.lngLat)).toEqual([[row(3).x, row(3).y]]);
    act(() => useMatches.setState({ active: null }));
    expect(live.markers).toHaveLength(3);
  });

  it("gives the same record's circle in a second path a place below the first", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", [ref(1), ref(2)], 1), path("b", [ref(2), ref(3)], 2)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(live.markers.map((m) => m.offset)).toEqual([[0, 0], [0, 0], [0, 26], [0, 0]]);
  });

  it("two stops of one path at one place stand in a row, each with its own number", () => {
    const f = fakeMap();
    const twin = manifestRowToEntity(recordNode, { ...row(5), y: row(1).y, x: row(1).x });
    usePivotData.setState({ entities: [...ENTITIES, twin] });
    useMarksStore.setState({ paths: [path("a", [ref(1), ref(2), ref(5)])] });
    render(<CustomPathGlobeLayer map={f.map} />);
    // Both lines leave to the right, so the row grows to the left and the last number keeps the point.
    expect(live.markers.map((m) => [m.el.textContent, m.offset])).toEqual([["1", [-26, 0]], ["3", [0, 0]], ["2", [0, 0]]]);
  });

  it("draws the draft: its circles at full strength and its line at 0.6", () => {
    const f = fakeMap();
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(f.st.layers).toEqual([]);
    act(() => {
      usePathSession.getState().start("Path 1");
      usePathSession.getState().addStop(ref(1));
    });
    // One stop: a circle, no line yet.
    expect(numbers()).toEqual(["1"]);
    expect(runs(f)).toEqual([]);
    act(() => {
      usePathSession.getState().addStop(ref(2));
    });
    expect(discs().map((d) => d.parentElement!.style.opacity)).toEqual(["", ""]);
    expect(runs(f).map((r) => [r.properties?.pathId, r.properties?.op])).toEqual([[DRAFT_ID, DRAFT_OPACITY]]);
  });
});

describe("CustomPathGlobeLayer and the playhead", () => {
  const dashed = () => discs().map((d) => d.dataset.later === "true");

  it("the circles of the stops after the playhead are hollow and dashed", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    act(() => usePlayhead.setState({ playhead: T0 + 1.5 * HOUR }));
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(dashed()).toEqual([false, false, true, true]);
  });

  it("the line is whole up to the last stop that has happened and dashed after it", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    act(() => usePlayhead.setState({ playhead: T0 + 1.5 * HOUR }));
    render(<CustomPathGlobeLayer map={f.map} />);
    const later = () => sourceData(f).flatMap((x) => (x.properties?.role === "seg" ? [x.properties.later] : []));
    expect(later()).toEqual([false, true, true]);
    act(() => usePlayhead.setState({ playhead: T0 + 2 * HOUR }));
    expect(later()).toEqual([false, false, true]);
  });

  it("no circle is dashed before the playhead's bounds have loaded", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    act(() => usePlayhead.setState({ playhead: 0, minTime: 0, maxTime: 0 }));
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(dashed()).toEqual([false, false, false, false]);
  });

  it("does not render again for a playhead move between two stop times, and does when it crosses one", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    act(() => usePlayhead.setState({ playhead: T0 + 1.2 * HOUR }));
    render(<CustomPathGlobeLayer map={f.map} />);
    const built = live.words;
    expect(built).toBeGreaterThanOrEqual(4);
    for (const step of [1.3, 1.5, 1.8, 1.99]) act(() => usePlayhead.setState({ playhead: T0 + step * HOUR }));
    expect(live.words).toBe(built);
    act(() => usePlayhead.setState({ playhead: T0 + 2.5 * HOUR }));
    expect(live.words).toBeGreaterThan(built);
    expect(dashed()).toEqual([false, false, false, true]);
  });
});

describe("CustomPathGlobeLayer's press, mode and theme", () => {
  const navigate = () => useNavigation.getState().navigate as unknown as ReturnType<typeof vi.fn>;

  it("a press goes to that stop's record, sets the clock through it and leaves the globe where it is", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => live.markers[1].el.click());
    expect(navigate()).toHaveBeenCalledTimes(1);
    expect(navigate().mock.calls[0]).toMatchObject([{ kind: "entity", entity: { id: "e2" } }, { pan: false }]);
    expect(useNavigation.getState().panTo).not.toHaveBeenCalled();
  });

  it("a press on a circle of another path makes the list show that path; one on the path it shows changes nothing", () => {
    const f = fakeMap();
    const paths = [path("a", [ref(1), ref(2)], 1), path("b", [ref(3), ref(4)], 2)];
    useMarksStore.setState({ paths });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => live.markers[0].el.click());
    expect(usePathSession.getState().shown).toBeNull();
    act(() => live.markers[2].el.click());
    expect(shownPathOf(paths, [], usePathSession.getState().shown)?.id).toBe(PATH_ID("b"));
    expect(usePathSession.getState().picked).toBeNull();
  });

  it("a right press opens the menu on that stop's record, and the focus comes back to the circle", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 7, clientY: 9 });
    act(() => void circle(3).el.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    // The third circle is no Tab stop of its own, and still the menu's opener.
    expect(useTagMenu.getState().req).toMatchObject({ records: [ref(3)], door: "plate", at: { x: 7, y: 9 }, opener: circle(3).el });
  });

  it("repaints the casing and the line when the theme changes", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    f.st.paint.length = 0;
    act(() => useTheme.setState({ theme: "light" }));
    const ink = resolvePalette("light", useTheme.getState().color).neutral;
    expect(f.st.paint).toEqual([
      [CPATH.casing, "line-color", ink.bg],
      [CPATH.line, "line-color", orUnlit(ink.unlit, ink.text)],
      [CPATH.later, "line-color", orUnlit(ink.unlit, ink.textMuted)],
    ]);
  });

  it("puts the layers in with the first drawn frame that finds the style loaded, though the map never comes to rest", () => {
    const f = fakeMap();
    f.st.loaded = false;
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => f.fire("render"));
    expect(f.st.layers).toEqual([]);
    f.st.loaded = true;
    act(() => f.fire("render"));
    expect(f.st.layers.map((l) => l.id)).toEqual([CPATH.casing, CPATH.line, CPATH.later, CPATH.hit, CPATH.clear]);
    expect(runs(f)).toHaveLength(1);
  });

  it("puts the layers back with the map's next drawn frame after a style swap, with the data as it is now", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    f.wipe();
    f.st.loaded = false;
    // While the new style loads the layer asks nothing of the map.
    act(() => useTheme.setState({ theme: "light" }));
    expect(f.st.layers).toEqual([]);
    f.st.loaded = true;
    act(() => f.fire("render"));
    expect(f.st.layers.map((l) => l.id)).toEqual([CPATH.casing, CPATH.line, CPATH.later, CPATH.hit, CPATH.clear]);
    expect(runs(f)).toHaveLength(1);
  });

  it("a change made while the map is busy (a fly after a press) still reaches the source and the paint", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", [ref(1), ref(2)], 1), path("b", [ref(3), ref(4)], 2)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    // isStyleLoaded is false while tiles load or an update is pending; the frames that follow find the
    // layers in place and do nothing, so a change dropped here would stay dropped.
    f.st.loaded = false;
    act(() => usePathSession.getState().choose(PATH_ID("b")));
    expect(runs(f).map((r) => r.properties?.unlit)).toEqual([true, undefined]);
    f.st.paint.length = 0;
    act(() => useTheme.setState({ theme: "light" }));
    const ink = resolvePalette("light", useTheme.getState().color).neutral;
    expect(f.st.paint).toEqual([
      [CPATH.casing, "line-color", ink.bg],
      [CPATH.line, "line-color", orUnlit(ink.unlit, ink.text)],
      [CPATH.later, "line-color", orUnlit(ink.unlit, ink.textMuted)],
    ]);
  });

  it("a drawn frame with the layers in place changes nothing, so the data is not set at every frame", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    const setData = f.st.sources.get(CPATH.source)!.setData;
    const before = setData.mock.calls.length;
    const calls = f.st.calls.length;
    act(() => f.fire("render"));
    act(() => f.fire("render"));
    expect(setData.mock.calls.length).toBe(before);
    expect(f.st.calls.length).toBe(calls);
  });

  it("binds the line's tooltip once the first path is drawn, and unbinds it with the map's other listeners on unmount", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    const view = render(<CustomPathGlobeLayer map={f.map} />);
    expect(f.st.delegated.map((h) => `${h.type} ${h.layer}`).sort()).toEqual([`mouseleave ${CPATH.hit}`, `mousemove ${CPATH.hit}`]);
    expect(f.st.plain.map((h) => h.type).sort()).toEqual(["moveend", "moveend", "movestart", "projectiontransition", "render", "resize", "resize", "zoom"]);
    view.unmount();
    expect(f.st.delegated).toEqual([]);
    expect(f.st.plain).toEqual([]);
  });

  it("hovering a stretch says whose it is, the two stops, how long and how far, as they are now", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", [ref(1), ref("gone"), ref(3)])] });
    render(<CustomPathGlobeLayer map={f.map} />);
    const seg = sourceData(f).find((x) => x.properties?.role === "seg");
    f.st.delegated.find((h) => h.type === "mousemove")!.fn({ point: { x: 1, y: 1 }, features: [seg] });
    expect(tips.last).toEqual(["Your path, Path 1", "Stop 1 to stop 3", expect.stringMatching(/^2 h, \d+ mi$/)]);
  });

  it("binds the tooltip once, however often the path is drawn again", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => usePathSession.getState().choose(PATH_ID("a")));
    act(() => usePathSession.getState().choose(null));
    expect(f.st.delegated).toHaveLength(2);
    expect(f.st.plain.filter((h) => h.type === "render")).toHaveLength(1);
  });
});

describe("CustomPathGlobeLayer: rows of circles", () => {
  /** Seven stops at one place, then one elsewhere to the right. */
  const seven = () => {
    const f = fakeMap();
    usePivotData.setState({ entities: [...ENTITIES, ...crowd(7)] });
    useMarksStore.setState({ paths: [crowded(7)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    return f;
  };

  it("a long row shows three circles and a button for the others, which unfolds it; a second press folds it", () => {
    seven();
    expect(numbers()).toEqual(["5", "6", "7", "8"]);
    expect(more().el.textContent).toBe("4 more");
    expect(more().el.getAttribute("aria-expanded")).toBe("false");
    // Its near edge stands where the next circle's would.
    expect([more().opts.anchor, more().offset]).toEqual(["right", [-67, 0]]);
    act(() => more().el.click());
    expect(numbers()).toHaveLength(8);
    expect(more().el.textContent).toBe("Fewer");
    expect(more().el.getAttribute("aria-expanded")).toBe("true");
    act(() => more().el.click());
    expect(numbers()).toEqual(["5", "6", "7", "8"]);
  });

  it("the button says which stops it holds and what a press does, and its menu holds their records", () => {
    seven();
    const lines = more().el.getAttribute("data-tip")!.split("\n");
    expect(lines[0]).toBe("Stops 1, 2, 3 and 4 of 8, Path 1");
    expect(lines).toHaveLength(6);
    expect(lines[5]).toBe("Press to show these stops.");
    expect(more().el.getAttribute("aria-label")).toMatch(/^4 more\. Stops 1, 2, 3 and 4 of 8, Path 1/);
    act(() => void more().el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
    expect(useTagMenu.getState().req?.records).toEqual([11, 12, 13, 14].map(ref));
    act(() => more().el.click());
    expect(more().el.getAttribute("data-tip")!.split("\n").at(-1)).toBe("Press to show fewer of these stops.");
  });

  it("a short link of the line joins two neighbours, dashed and grey when the later one has not happened", () => {
    const f = fakeMap();
    usePivotData.setState({ entities: [...ENTITIES, ...crowd(3)] });
    useMarksStore.setState({ paths: [crowded(3)] });
    // The three records stand 10, 11 and 12 hours after the first one.
    usePlayhead.setState({ playhead: T0 + 11 * HOUR, maxTime: T0 + 20 * HOUR });
    render(<CustomPathGlobeLayer map={f.map} />);
    const links = () => [1, 2, 3].map((n) => circle(n).el.querySelector<HTMLElement>("[data-row-link]")?.dataset.rowLink ?? null);
    expect(links()).toEqual([null, "whole", "later"]);
    act(() => usePlayhead.setState({ playhead: T0 + 12 * HOUR }));
    expect(links()).toEqual([null, "whole", "whole"]);
  });

  it("stops that lie on one another when the map is far out come apart as it zooms, and keep their buttons", () => {
    const f = fakeMap();
    f.st.scale = 50;
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(live.markers.some((m) => m.offset[0] !== 0)).toBe(true);
    const before = [...live.markers];
    f.st.scale = 1000;
    act(() => f.fire("zoom"));
    expect(live.markers.map((m) => m.offset)).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    expect(live.markers).toEqual(before);
  });

  it("nothing is laid out again at the frames of a turn, and a rest that changes nothing sets no data", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(f.st.plain.some((h) => h.type === "move")).toBe(false);
    const setData = f.st.sources.get(CPATH.source)!.setData;
    const before = setData.mock.calls.length;
    act(() => f.fire("moveend"));
    expect(setData.mock.calls.length).toBe(before);
  });

  it("gives the map a place for each circle where it stands on the screen, for the labels to give way", () => {
    const f = seven();
    const places = sourceData(f).filter((x) => x.properties?.role === "circle").map((x) => (x.geometry as GeoJSON.Point).coordinates);
    const xs = places.map(([lng]) => Math.round(700 + (lng + 95) * 1000));
    // Three of the row, its button, and the last stop.
    expect(xs).toEqual([348, 374, 400, 322, 700]);
  });

  it("tells the data's tags where the rows stand, and takes them back when the paths go", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    const view = render(<CustomPathGlobeLayer map={f.map} />);
    expect(useRowsOnGlobe.getState().rows).toHaveLength(4);
    act(() => usePathSession.getState().toggleHidden(PATH_ID("a")));
    expect(useRowsOnGlobe.getState().rows).toEqual([]);
    act(() => usePathSession.getState().toggleHidden(PATH_ID("a")));
    view.unmount();
    expect(useRowsOnGlobe.getState().rows).toEqual([]);
  });

  it("a path that is removed while it is drawn leaves no circle, no line and no button behind", () => {
    const f = seven();
    act(() => useMarksStore.setState({ paths: [] }));
    expect(live.markers).toEqual([]);
    expect(sourceData(f)).toEqual([]);
  });

  it("a renamed path keeps its circles and says the new name", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    const before = [...live.markers];
    act(() => useMarksStore.setState({ paths: [path("a", FOUR, 1, "Way south")] }));
    expect(live.markers).toEqual(before);
    expect(circle(2).el.getAttribute("aria-label")).toContain("Stop 2 of 4, Way south");
  });
});

describe("CustomPathGlobeLayer: the pointed and the selected stop", () => {
  const rings = () => discs().map((d) => d.dataset.on === "true");

  it("a circle under the pointer is the pointed stop, for the list and the bar too; leaving takes it back", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => void circle(2).el.dispatchEvent(new Event("pointerenter")));
    expect(usePathSession.getState().pointed).toBe("login_like:e2");
    expect(rings()).toEqual([false, true, false, false]);
    expect(circle(2).el.style.zIndex).toBe("1");
    act(() => void circle(2).el.dispatchEvent(new Event("pointerleave")));
    expect(usePathSession.getState().pointed).toBeNull();
    expect(rings()).toEqual([false, false, false, false]);
  });

  it("a stop pointed at elsewhere and the selected one have the second ring, and the button lights for one it holds", () => {
    const f = fakeMap();
    usePivotData.setState({ entities: [...ENTITIES, ...crowd(7)] });
    useMarksStore.setState({ paths: [crowded(7)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => useSelection.setState({ selected: { kind: "entity", entity: ENTITIES[3] } }));
    act(() => usePathSession.getState().point("login_like:e16"));
    expect(rings()).toEqual([false, true, false, true]);
    const lit = () => (more().el.firstElementChild as HTMLElement).style.boxShadow.includes("var(--text)");
    expect(lit()).toBe(false);
    act(() => usePathSession.getState().point("login_like:e11"));
    expect(lit()).toBe(true);
  });
});

describe("CustomPathGlobeLayer: the keyboard", () => {
  const two = (n = 7) => {
    const f = fakeMap();
    usePivotData.setState({ entities: [...ENTITIES, ...crowd(n)] });
    useMarksStore.setState({ paths: [path("b", [ref(1), ref(2)], 1), crowded(n, "a", 2)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    return f;
  };
  const stops = () => live.markers.filter((m) => m.el.tabIndex === 0).map((m) => m.el.textContent);

  it("all circles are one Tab stop: the selected stop's, else the first", () => {
    const f = fakeMap();
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    expect(stops()).toEqual(["1"]);
    act(() => useSelection.setState({ selected: { kind: "entity", entity: ENTITIES[2] } }));
    expect(stops()).toEqual(["3"]);
    act(() => circle(2).el.focus());
    expect(stops()).toEqual(["2"]);
  });

  it("the arrows go along the stops and on to the next path, Home and End to the ends, and stop there", () => {
    two();
    act(() => circle(1).el.focus());
    key(circle(1).el, "ArrowRight");
    expect(focused()).toBe("2");
    // The next path's first stop is folded away: its row unfolds and the circle takes the focus.
    key(document.activeElement as HTMLElement, "ArrowRight");
    expect(focused()).toBe("1");
    expect(document.activeElement).toBe(circle(1, 1).el);
    expect(more().el.textContent).toBe("Fewer");
    key(document.activeElement as HTMLElement, "ArrowRight");
    expect(focused()).toBe("2");
    expect(more().el.textContent).toBe("Fewer");
    key(document.activeElement as HTMLElement, "End");
    expect(focused()).toBe("8");
    // The keys have left the row, so it folds.
    expect(more().el.textContent).toBe("4 more");
    key(document.activeElement as HTMLElement, "ArrowRight");
    expect(focused()).toBe("8");
    key(document.activeElement as HTMLElement, "Home");
    expect(document.activeElement).toBe(circle(1, 0).el);
    key(document.activeElement as HTMLElement, "ArrowLeft");
    expect(document.activeElement).toBe(circle(1, 0).el);
  });

  it("holds the arrow keys back from the map, and leaves the others and those with a modifier alone", () => {
    const f = two();
    const seen: string[] = [];
    f.map.getCanvasContainer().addEventListener("keydown", (e) => seen.push(e.key));
    key(circle(1).el, "ArrowRight");
    key(circle(1).el, "ArrowUp");
    key(circle(1).el, "Escape");
    act(() => void circle(1).el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true })));
    expect(seen).toEqual(["ArrowUp", "Escape", "ArrowLeft"]);
  });

  it("the globe turns to a stop on its far side when the focus comes to it, and not to one in sight", () => {
    const f = fakeMap();
    f.st.edge = -95.05;
    useMarksStore.setState({ paths: [path("a", FOUR)] });
    render(<CustomPathGlobeLayer map={f.map} />);
    const { panTo } = useNavigation.getState();
    act(() => circle(2).el.focus());
    expect(panTo).not.toHaveBeenCalled();
    key(circle(2).el, "End");
    expect(focused()).toBe("4");
    expect(panTo).toHaveBeenCalledWith(ENTITIES[3].coords);
  });

  it("a circle that has the focus is never folded away by a zoom, nor by the button", () => {
    const f = fakeMap();
    f.st.scale = 1000;
    const apart = crowd(6).map((e, i) => ({ ...e, coords: { lng: -95.3 + i * 0.05, lat: 29.75 } }));
    usePivotData.setState({ entities: [...ENTITIES, ...apart] });
    useMarksStore.setState({ paths: [path("a", [11, 12, 13, 14, 15, 16].map(ref))] });
    render(<CustomPathGlobeLayer map={f.map} />);
    act(() => circle(6).el.focus());
    f.st.scale = 10;
    act(() => f.fire("zoom"));
    expect(focused()).toBe("6");
    expect(numbers()).toHaveLength(6);
    act(() => more().el.click());
    // Folded by the button: the focus went to the button first.
    expect(document.activeElement).toBe(more().el);
    expect(numbers()).toHaveLength(3);
    key(more().el, "ArrowRight");
    expect(focused()).toBe("2");
  });
});
