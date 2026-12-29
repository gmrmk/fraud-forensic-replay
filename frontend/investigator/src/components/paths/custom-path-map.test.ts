/**
 * The map side of the investigator's paths: the one source, the five layers and the clearance image
 * (ensureCustomPathLayers), the colour repaint (paintCustomPath) and the line's tooltip (bindLineTip).
 * The map is a fake that keeps what it is given, so these tests say what is asked of the map and in
 * what order, not how the real globe draws it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CPATH, ensureCustomPathLayers, paintCustomPath, bindLineTip, hasCustomPathLayers, pathData, roomOn, sidesOn, watchRoom, type LineHover } from "./custom-path-map";
import { LINE } from "./path-geometry";

const tips = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("../ui/Tip", () => ({ showTipAt: (...a: unknown[]) => tips.calls.push(a) }));

const INK = { text: "#e0e0e0", later: "#a0a0a0", unlit: "#4b4e53", bg: "#101010" };
const NEW_INK = { text: "#202020", later: "#606060", unlit: "#b9bcc0", bg: "#f0f0f0" };
/** A lit path's value, and beside it an unlit one's. */
const orUnlit = (unlit: unknown, lit: unknown) => ["case", ["==", ["get", "unlit"], true], unlit, lit];

interface Layer {
  id: string;
  type: string;
  source?: string;
  filter?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
  beforeId?: string;
}

function fakeMap(loaded = true) {
  const log: string[] = [];
  const state = {
    loaded,
    sources: new Map<string, { spec: unknown; setData: ReturnType<typeof vi.fn> }>(),
    layers: [] as Layer[],
    images: new Map<string, { width: number; height: number; data: Uint8Array }>(),
    paint: [] as [string, string, unknown][],
  };
  const map = {
    isStyleLoaded: () => state.loaded,
    getSource: (id: string) => state.sources.get(id),
    addSource: (id: string, spec: unknown) => {
      log.push(`addSource ${id}`);
      state.sources.set(id, { spec, setData: vi.fn() });
    },
    getLayer: (id: string) => state.layers.find((l) => l.id === id),
    addLayer: (spec: Layer, beforeId?: string) => {
      log.push(`addLayer ${spec.id}`);
      state.layers.push({ ...spec, beforeId });
    },
    moveLayer: (id: string) => {
      state.layers.push(...state.layers.splice(state.layers.findIndex((l) => l.id === id), 1));
    },
    setPaintProperty: (layer: string, name: string, value: unknown) => {
      log.push(`paint ${layer} ${name}`);
      state.paint.push([layer, name, value]);
    },
    hasImage: (id: string) => state.images.has(id),
    addImage: (id: string, image: { width: number; height: number; data: Uint8Array }) => {
      log.push(`addImage ${id}`);
      state.images.set(id, image);
    },
  };
  return { map, state, log };
}

const EMPTY = pathData([], []);
const layerOf = (s: ReturnType<typeof fakeMap>["state"], id: string) => s.layers.find((l) => l.id === id)!;

describe("ensureCustomPathLayers", () => {
  it("answers false and adds nothing while the style is not loaded", () => {
    const f = fakeMap(false);
    expect(ensureCustomPathLayers(f.map, EMPTY, INK)).toBe(false);
    expect(f.log).toEqual([]);
  });

  it("adds the source once, the image once and the five layers in order, on top of the stack", () => {
    const f = fakeMap();
    expect(ensureCustomPathLayers(f.map, EMPTY, INK)).toBe(true);
    expect([...f.state.sources.keys()]).toEqual([CPATH.source]);
    expect(f.log.filter((l) => l.startsWith("addImage"))).toEqual([`addImage ${CPATH.image}`]);
    expect(f.state.layers.map((l) => l.id)).toEqual([CPATH.casing, CPATH.line, CPATH.later, CPATH.hit, CPATH.clear]);
    expect(f.state.layers.every((l) => l.beforeId === undefined)).toBe(true);
    expect(f.state.layers.every((l) => l.source === CPATH.source)).toBe(true);
    // The source before every layer that reads it, the image before the layer that names it.
    expect(f.log.indexOf(`addSource ${CPATH.source}`)).toBeLessThan(f.log.indexOf(`addLayer ${CPATH.casing}`));
    expect(f.log.indexOf(`addImage ${CPATH.image}`)).toBeLessThan(f.log.indexOf(`addLayer ${CPATH.clear}`));
  });

  it("leaves the red dots on top, in their own order, so a line does not cross the dot it ends on", () => {
    const f = fakeMap();
    const red = ["ml-alarm-ring", "ml-alarm-halo", "ml-alarm-dot"];
    for (const id of [...red, "ml-bloom-glow"]) f.state.layers.push({ id, type: "circle" });
    ensureCustomPathLayers(f.map, EMPTY, INK);
    expect(f.state.layers.map((l) => l.id)).toEqual(["ml-bloom-glow", CPATH.casing, CPATH.line, CPATH.later, CPATH.hit, CPATH.clear, ...red]);
  });

  it("draws the casing: width 4 in the plate-ground ink at 0.55 of the path's strength, the runs only", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    const casing = layerOf(f.state, CPATH.casing);
    expect(casing.type).toBe("line");
    expect(casing.filter).toEqual(["==", ["get", "role"], "run"]);
    expect(casing.paint).toMatchObject({
      "line-width": LINE.globe.casingWidth,
      "line-color": INK.bg,
      "line-opacity": ["*", LINE.globe.casingOpacity, ["get", "op"]],
    });
    expect(LINE.globe.casingWidth).toBe(4);
    expect(LINE.globe.casingOpacity).toBe(0.55);
    expect(casing.layout).toMatchObject({ "line-cap": "butt", "line-join": "miter" });
  });

  it("draws what has happened whole: width 2, the theme's text ink at 0.9 of the strength, an unlit path in the one flat grey", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    const line = layerOf(f.state, CPATH.line);
    expect(line.type).toBe("line");
    expect(line.filter).toEqual(["all", ["==", ["get", "role"], "seg"], ["==", ["get", "later"], false]]);
    expect(line.paint).toEqual({ "line-width": 2, "line-color": orUnlit(INK.unlit, INK.text), "line-opacity": orUnlit(1, ["*", 0.9, ["get", "op"]]) });
    expect(line.layout).toMatchObject({ "line-cap": "butt", "line-join": "miter" });
  });

  it("draws what has not happened dashed and grey, at the same width", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    const later = layerOf(f.state, CPATH.later);
    expect(later.filter).toEqual(["all", ["==", ["get", "role"], "seg"], ["==", ["get", "later"], true]]);
    expect(later.paint).toEqual({ "line-width": 2, "line-dasharray": [3, 3], "line-color": orUnlit(INK.unlit, INK.later), "line-opacity": orUnlit(1, ["*", 0.9, ["get", "op"]]) });
  });

  it("holds an invisible hit line 10 px wide over the stretches", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    const hit = layerOf(f.state, CPATH.hit);
    expect(hit.type).toBe("line");
    expect(hit.filter).toEqual(["==", ["get", "role"], "seg"]);
    expect(hit.paint).toMatchObject({ "line-width": LINE.globe.hitWidth, "line-opacity": 0 });
    expect(LINE.globe.hitWidth).toBe(10);
  });

  it("holds the clearance symbols: an invisible icon on each circle that keeps its place against labels", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    const clear = layerOf(f.state, CPATH.clear);
    expect(clear.type).toBe("symbol");
    expect(clear.filter).toEqual(["==", ["get", "role"], "circle"]);
    // No anchor and no offset: the icon's middle is on the point, as the circle's is.
    expect(clear.layout).toEqual({ "icon-image": CPATH.image, "icon-allow-overlap": true, "icon-ignore-placement": false });
  });

  it("adds a transparent image as large as a circle and its edge, 26 by 26 px", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    const image = f.state.images.get(CPATH.image)!;
    expect(image.width).toBe(26);
    expect(image.height).toBe(26);
    expect(image.data).toHaveLength(26 * 26 * 4);
    expect([...image.data].every((v) => v === 0)).toBe(true);
  });

  it("sets the data and adds nothing on a second call", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    f.log.length = 0;
    const next = pathData([], []);
    expect(ensureCustomPathLayers(f.map, next, INK)).toBe(true);
    expect(f.log).toEqual([]);
    expect(f.state.sources.get(CPATH.source)!.setData).toHaveBeenCalledWith(next);
  });

  it("sets the data on a source that is in place even while the style is busy (tiles loading, an update pending)", () => {
    // maplibre's isStyleLoaded is false while any source's tiles load or an update is pending, as during
    // a camera fly: a data change made then must still reach the source, and nothing is added.
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    f.log.length = 0;
    f.state.loaded = false;
    const next = pathData([], []);
    expect(ensureCustomPathLayers(f.map, next, INK)).toBe(true);
    expect(f.log).toEqual([]);
    expect(f.state.sources.get(CPATH.source)!.setData).toHaveBeenCalledWith(next);
  });

  it("adds nothing while the style is busy even with the source in place and a layer missing, and says so", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    f.state.layers.pop();
    f.log.length = 0;
    f.state.loaded = false;
    const next = pathData([], []);
    expect(ensureCustomPathLayers(f.map, next, INK)).toBe(false);
    expect(f.log).toEqual([]);
    expect(f.state.sources.get(CPATH.source)!.setData).toHaveBeenCalledWith(next);
  });

  it("puts back what a style swap wiped, and only that", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    // setStyle with no diff wipes the source, the layers and the images.
    f.state.sources.clear();
    f.state.layers.length = 0;
    f.state.images.clear();
    f.log.length = 0;
    expect(ensureCustomPathLayers(f.map, EMPTY, INK)).toBe(true);
    expect(f.log).toEqual([
      `addSource ${CPATH.source}`,
      `addImage ${CPATH.image}`,
      `addLayer ${CPATH.casing}`,
      `addLayer ${CPATH.line}`,
      `addLayer ${CPATH.later}`,
      `addLayer ${CPATH.hit}`,
      `addLayer ${CPATH.clear}`,
    ]);
  });
});

describe("hasCustomPathLayers", () => {
  it("is true only with the source and all five layers", () => {
    const f = fakeMap();
    expect(hasCustomPathLayers(f.map)).toBe(false);
    ensureCustomPathLayers(f.map, EMPTY, INK);
    expect(hasCustomPathLayers(f.map)).toBe(true);
    const all = [...f.state.layers];
    expect(all).toHaveLength(5);
    for (const gone of all) {
      f.state.layers.splice(0, Infinity, ...all.filter((l) => l !== gone));
      expect(hasCustomPathLayers(f.map), gone.id).toBe(false);
    }
  });
});

describe("paintCustomPath", () => {
  it("sets the casing's and the two lines' colours", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    f.state.paint.length = 0;
    paintCustomPath(f.map, NEW_INK);
    expect(f.state.paint).toEqual([
      [CPATH.casing, "line-color", NEW_INK.bg],
      [CPATH.line, "line-color", orUnlit(NEW_INK.unlit, NEW_INK.text)],
      [CPATH.later, "line-color", orUnlit(NEW_INK.unlit, NEW_INK.later)],
    ]);
  });

  it("does nothing when the layers are not there (never added, or wiped by a style swap)", () => {
    const f = fakeMap();
    paintCustomPath(f.map, NEW_INK);
    ensureCustomPathLayers(f.map, EMPTY, INK);
    f.state.loaded = false;
    f.state.layers.length = 0;
    paintCustomPath(f.map, NEW_INK);
    expect(f.state.paint).toEqual([]);
  });

  it("sets the colours on layers that are in place even while the style is busy", () => {
    const f = fakeMap();
    ensureCustomPathLayers(f.map, EMPTY, INK);
    f.state.paint.length = 0;
    f.state.loaded = false;
    paintCustomPath(f.map, NEW_INK);
    expect(f.state.paint).toEqual([
      [CPATH.casing, "line-color", NEW_INK.bg],
      [CPATH.line, "line-color", orUnlit(NEW_INK.unlit, NEW_INK.text)],
      [CPATH.later, "line-color", orUnlit(NEW_INK.unlit, NEW_INK.later)],
    ]);
  });
});

describe("pathData", () => {
  it("is one feature collection of the lines' features, then a point for each circle", () => {
    const run = {
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: [[0, 0], [1, 1]] as [number, number][] },
      properties: { role: "run" as const, pathId: "p", op: 1 },
    };
    const fc = pathData([run], [[3, 4]]);
    expect(fc.type).toBe("FeatureCollection");
    expect(fc.features).toEqual([run, { type: "Feature", geometry: { type: "Point", coordinates: [3, 4] }, properties: { role: "circle" } }]);
  });
});

type Handler = (e: LineHover) => void;
function tipMap() {
  const bound: { type: string; layer: string | null; fn: Handler }[] = [];
  const map = {
    on: (type: string, a: string | Handler, b?: Handler) => {
      bound.push(typeof a === "string" ? { type, layer: a, fn: b! } : { type, layer: null, fn: a });
    },
    off: (type: string, a: string | Handler, b?: Handler) => {
      const fn = typeof a === "string" ? b! : a;
      const at = bound.findIndex((h) => h.type === type && h.fn === fn);
      if (at >= 0) bound.splice(at, 1);
    },
    getCanvas: () => ({ getBoundingClientRect: () => ({ left: 10, top: 20 }) }),
  };
  const fire = (type: string, e?: unknown) => [...bound].filter((h) => h.type === type).forEach((h) => h.fn(e as LineHover));
  return { map, bound, fire };
}
const move = (props: Record<string, unknown>) => ({ point: { x: 100, y: 50 }, features: [{ properties: props }] });

const words = (id: string, from: number, to: number) => [id, `${from} to ${to}`];

describe("bindLineTip", () => {
  beforeEach(() => {
    tips.calls.length = 0;
  });

  it("binds mousemove and mouseleave on the hit layer and movestart on the map", () => {
    const t = tipMap();
    bindLineTip(t.map, words);
    expect(t.bound.map((h) => `${h.type} ${h.layer}`).sort()).toEqual([`mouseleave ${CPATH.hit}`, `mousemove ${CPATH.hit}`, "movestart null"]);
  });

  it("shows the stretch's words beside the pointer, the canvas offset added", () => {
    const t = tipMap();
    bindLineTip(t.map, words);
    t.fire("mousemove", move({ pathId: "path-1", from: 2, to: 3 }));
    expect(tips.calls).toEqual([[{ x: 110, y: 70 }, ["path-1", "2 to 3"]]]);
  });

  it("names the stops a stretch joins across a stop that is not drawn", () => {
    const t = tipMap();
    bindLineTip(t.map, words);
    t.fire("mousemove", move({ pathId: "path-1", from: 1, to: 3 }));
    expect(tips.calls[0][1]).toEqual(["path-1", "1 to 3"]);
  });

  it("hides what it showed on leaving and on the map's move, and only that", () => {
    const t = tipMap();
    bindLineTip(t.map, words);
    t.fire("mouseleave");
    t.fire("movestart");
    expect(tips.calls).toEqual([]);
    t.fire("mousemove", move({ pathId: "path-1", from: 1, to: 2 }));
    tips.calls.length = 0;
    t.fire("mouseleave");
    expect(tips.calls).toEqual([[null]]);
    t.fire("movestart");
    expect(tips.calls).toEqual([[null]]);
    t.fire("mousemove", move({ pathId: "path-1", from: 1, to: 2 }));
    tips.calls.length = 0;
    t.fire("movestart");
    expect(tips.calls).toEqual([[null]]);
  });

  it("shows nothing for a move with no stretch under the pointer", () => {
    const t = tipMap();
    bindLineTip(t.map, words);
    t.fire("mousemove", { point: { x: 1, y: 1 }, features: [] });
    t.fire("mousemove", { point: { x: 1, y: 1 } });
    expect(tips.calls).toEqual([]);
  });

  it("unbinds all three and hides when the returned function is called", () => {
    const t = tipMap();
    const unbind = bindLineTip(t.map, words);
    t.fire("mousemove", move({ pathId: "path-1", from: 1, to: 2 }));
    tips.calls.length = 0;
    unbind();
    expect(t.bound).toEqual([]);
    expect(tips.calls).toEqual([[null]]);
  });
});

describe("the panels over the map", () => {
  const rect = (el: Element, left: number, top: number, width: number, height: number) => {
    el.getBoundingClientRect = () => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => "" });
    return el as HTMLElement;
  };
  /** The app as it stands in the page: the map, the top row, and what a case adds. */
  function app() {
    const root = document.createElement("div");
    const map = rect(document.createElement("div"), 0, 0, 1440, 900);
    const row = document.createElement("div");
    row.className = "top-row";
    row.append(rect(document.createElement("div"), 12, 12, 280, 50));
    root.append(map, row);
    document.body.replaceChildren(root);
    document.documentElement.style.setProperty("--bottom-stack-h", "250px");
    return { root, map };
  }
  const panel = (root: HTMLElement, tag: string, at: [number, number, number, number], attrs: Record<string, string> = {}) => {
    const el = rect(document.createElement(tag), ...at);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    root.append(el);
    return el;
  };

  it("reads the panels and windows over the map, and the open part between them and the bar", () => {
    const { root, map } = app();
    panel(root, "aside", [12, 80, 288, 400]);
    panel(root, "aside", [1108, 12, 320, 500], { "aria-label": "Inspector" });
    panel(root, "div", [500, 300, 260, 200], { "data-window-frame": "w1" });
    // A menu that is open belongs to the top row and closes on the next press: a row does not give way to it.
    panel(root, "div", [500, 60, 260, 200], { role: "dialog" });
    const room = roomOn(map)!;
    expect(room.view).toEqual({ left: 0, top: 0, right: 1440, bottom: 900 });
    expect(room.covers).toEqual([
      { left: 12, top: 80, right: 300, bottom: 480 },
      { left: 1108, top: 12, right: 1428, bottom: 512 },
      { left: 500, top: 300, right: 760, bottom: 500 },
    ]);
    // Under the top row, between the window and the Inspector, down to the bar: larger than the strip over the window.
    expect(room.free).toEqual({ left: 760, top: 62, right: 1108, bottom: 650 });
  });

  it("gives the two bands it keeps clear: down to the foot of the top row, and from the top edge of the bar down", () => {
    const { map } = app();
    expect(roomOn(map)!.bands).toEqual([
      { left: 0, top: 0, right: 1440, bottom: 62 },
      { left: 0, top: 650, right: 1440, bottom: 900 },
    ]);
  });

  it("a folded panel covers its strip only", () => {
    const { root, map } = app();
    const aside = panel(root, "aside", [12, 80, 288, 400]);
    aside.style.clipPath = "inset(0px 244px 0px 0px round 14px)";
    expect(roomOn(map)!.covers).toEqual([{ left: 12, top: 80, right: 56, bottom: 480 }]);
  });

  it("says how far the panels reach in at each side, a folded one with its strip, and no window", () => {
    const { root, map } = app();
    const list = panel(root, "aside", [12, 80, 288, 400]);
    const inspector = panel(root, "aside", [1108, 12, 320, 500]);
    panel(root, "div", [300, 300, 260, 200], { "data-window-frame": "w1" });
    expect(sidesOn(map)).toEqual({ left: 300, right: 332 });
    list.style.clipPath = "inset(0px 244px 0px 0px round 14px)";
    inspector.remove();
    expect(sidesOn(map)).toEqual({ left: 56, right: 0 });
    document.body.replaceChildren(document.createElement("div"));
    expect(sidesOn(document.body.firstElementChild as HTMLElement)).toEqual({ left: 0, right: 0 });
  });

  it("is null for a map with no app round it", () => {
    document.body.replaceChildren(document.createElement("div"));
    expect(roomOn(document.body.firstElementChild as HTMLElement)).toBeNull();
    const changed = vi.fn();
    watchRoom(changed)();
    expect(changed).not.toHaveBeenCalled();
  });

  it("calls back when a panel comes, folds and goes, and no more once it is stopped", async () => {
    const { root } = app();
    const changed = vi.fn();
    const stop = watchRoom(changed);
    const next = async (step: () => void) => {
      changed.mockClear();
      step();
      await new Promise((r) => setTimeout(r, 0));
      return changed.mock.calls.length > 0;
    };
    let aside!: HTMLElement;
    expect(await next(() => (aside = panel(root, "aside", [12, 80, 288, 400])))).toBe(true);
    expect(await next(() => aside.setAttribute("style", "clip-path: inset(0px 244px 0px 0px)"))).toBe(true);
    expect(await next(() => aside.remove())).toBe(true);
    stop();
    expect(await next(() => panel(root, "aside", [12, 80, 288, 400]))).toBe(false);
  });
});
