/**
 * The map side of the investigator's paths: one geojson source, five layers added on top of the stack
 * and one transparent image, the colour repaint after a theme change, and the line's tooltip. A narrow
 * map type (`CustomPathMap`) names only the calls made, so a fake can stand in for the real map.
 *
 *   casing  a solid 4 px line in the theme's ground ink under the whole path, so it reads over any basemap
 *   line    the stretches that have happened: 2 px, whole, the theme's text ink
 *   later   the stretches that have not: 2 px, dashed (6 px on, 6 px off), the theme's grey
 *   hit     an invisible 10 px line over each stretch between two stops, for the hover's words
 *   clear   a symbol layer: an invisible 26 px icon at each circle that keeps its place against basemap
 *           labels (maplibre places from the top layer down), so a label that would sit under a circle is
 *           not drawn
 *
 * It also reads where the panels and windows stand over the map (`roomOn`), and holds the rows of circles
 * as they stand, for the data's tags, which hang under them.
 *
 * What this file does not do: it draws no circle (the markers do), computes no geometry (path-geometry and
 * disc-rows do), and never calls the map without a loaded style. A destructive style swap
 * wipes the source, the layers and the image; `ensureCustomPathLayers` puts back whatever is missing,
 * and the caller decides when to call it (the next frame the map draws with its style loaded).
 *
 * LIMIT: the clearance only holds against label layers that take part in collision; a label layer whose
 * style sets text-allow-overlap true would still draw under a circle.
 */
import { create } from "zustand";
import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from "maplibre-gl";
import { showTipAt } from "../ui/Tip";
import { PITCH, hits, openMap, type Box, type Room, type Row } from "./disc-rows";
import { LINE, type LineFeature, type LngLat } from "./path-geometry";

/** The ids of the one source, the five layers and the image. */
export const CPATH = {
  source: "ffr-custom-paths",
  casing: "ffr-custom-paths-casing",
  line: "ffr-custom-paths-line",
  later: "ffr-custom-paths-later",
  hit: "ffr-custom-paths-hit",
  clear: "ffr-custom-paths-clear",
  image: "ffr-custom-paths-clear",
} as const;

/** The inks the line paints in: the theme's text ink, its grey for what has not happened, the grey of everything beside a lit path, and its background ink. */
export interface PathInk {
  text: string;
  later: string;
  unlit: string;
  bg: string;
}

/** The calls made on the map. The real maplibre Map satisfies it; a test's fake does too. */
export interface CustomPathMap {
  isStyleLoaded(): boolean;
  getSource(id: string): unknown;
  addSource(id: string, spec: SourceSpecification): unknown;
  getLayer(id: string): unknown;
  addLayer(spec: LayerSpecification): unknown;
  moveLayer(id: string): unknown;
  setPaintProperty(layer: string, name: string, value: unknown): unknown;
  hasImage(id: string): boolean;
  addImage(id: string, image: { width: number; height: number; data: Uint8Array }): unknown;
}

/** The one source's data: the lines' features, then a point at each circle for the clearance. */
export function pathData(lines: readonly LineFeature[], circles: readonly LngLat[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [...lines, ...circles.map((at): GeoJSON.Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: at }, properties: { role: "circle" } }))],
  };
}

const role = (r: "run" | "seg" | "circle"): ["==", ["get", string], string] => ["==", ["get", "role"], r];

const stretches = (later: boolean): ExpressionSpecification => ["all", role("seg"), ["==", ["get", "later"], later]];

/** One value for the paths beside a lit one, another for the rest. */
const orUnlit = (unlit: string | number, lit: string | ExpressionSpecification): ExpressionSpecification => ["case", ["==", ["get", "unlit"], true], unlit, lit];
// Whole, so that the grey is the one flat grey of the data's lines and dots beside it.
const STRENGTH = orUnlit(1, ["*", LINE.globe.opacity, ["get", "op"]]);

const layers = (ink: PathInk): LayerSpecification[] => [
  {
    id: CPATH.casing,
    type: "line",
    source: CPATH.source,
    filter: role("run"),
    layout: { "line-cap": "butt", "line-join": "miter" },
    paint: {
      "line-width": LINE.globe.casingWidth,
      "line-color": ink.bg,
      "line-opacity": ["*", LINE.globe.casingOpacity, ["get", "op"]],
    },
  },
  {
    id: CPATH.line,
    type: "line",
    source: CPATH.source,
    filter: stretches(false),
    layout: { "line-cap": "butt", "line-join": "miter" },
    paint: {
      "line-width": LINE.globe.width,
      "line-color": orUnlit(ink.unlit, ink.text),
      "line-opacity": STRENGTH,
    },
  },
  {
    id: CPATH.later,
    type: "line",
    source: CPATH.source,
    filter: stretches(true),
    layout: { "line-cap": "butt", "line-join": "miter" },
    paint: {
      "line-width": LINE.globe.width,
      "line-dasharray": [...LINE.globe.dash],
      "line-color": orUnlit(ink.unlit, ink.later),
      "line-opacity": STRENGTH,
    },
  },
  {
    id: CPATH.hit,
    type: "line",
    source: CPATH.source,
    filter: role("seg"),
    // A line at opacity 0 is still found by a query: maplibre's `isHidden` does not read opacity.
    paint: { "line-width": LINE.globe.hitWidth, "line-color": ink.text, "line-opacity": 0 },
  },
  {
    id: CPATH.clear,
    type: "symbol",
    source: CPATH.source,
    filter: role("circle"),
    layout: {
      "icon-image": CPATH.image,
      "icon-allow-overlap": true,
      "icon-ignore-placement": false,
    },
  },
];

/** The red dot's three layers (lib/globe/setupLayers), lowest first: a path often ends on one. */
const RED_DOT = ["ml-alarm-ring", "ml-alarm-halo", "ml-alarm-dot"];

/** True with the source and all five layers in the style. */
export function hasCustomPathLayers(map: Pick<CustomPathMap, "getSource" | "getLayer">): boolean {
  return map.getSource(CPATH.source) !== undefined && [CPATH.casing, CPATH.line, CPATH.later, CPATH.hit, CPATH.clear].every((id) => map.getLayer(id) !== undefined);
}

/**
 * Makes the source, the image and the five layers exist (each only when missing, layers on top of the
 * stack, the red dots above them) and sets the data; true when all of it is in place.
 *
 * `isStyleLoaded` is false not only while a style loads but whenever any source's tiles are loading or an
 * update is pending, as during a camera fly. So it gates the ADDS only: a source that is already there
 * takes its data at any time (a change dropped while the map is busy would stay dropped, since the next
 * frame finds the layers in place and does nothing). With the source gone (a style swap wiped it) and
 * the style not loaded, nothing is asked of the map and the answer is false.
 */
export function ensureCustomPathLayers(map: CustomPathMap, data: GeoJSON.FeatureCollection, ink: PathInk): boolean {
  const source = map.getSource(CPATH.source) as { setData(d: GeoJSON.FeatureCollection): unknown } | undefined;
  if (source) {
    source.setData(data);
    if (map.hasImage(CPATH.image) && hasCustomPathLayers(map)) return true;
  }
  if (!map.isStyleLoaded()) return false;
  if (!source) map.addSource(CPATH.source, { type: "geojson", data });
  if (!map.hasImage(CPATH.image)) {
    map.addImage(CPATH.image, { width: PITCH, height: PITCH, data: new Uint8Array(PITCH * PITCH * 4) });
  }
  for (const spec of layers(ink)) if (!map.getLayer(spec.id)) map.addLayer(spec);
  for (const id of RED_DOT) if (map.getLayer(id)) map.moveLayer(id);
  return true;
}

/**
 * Repaints the casing and the two lines for a new theme or colour. A layer that is in place takes its paint at
 * any time (not gated by `isStyleLoaded`, which is false whenever tiles load); one that is gone (a style
 * swap wiped it) is skipped, and the layers come back with the new ink.
 */
export function paintCustomPath(map: Pick<CustomPathMap, "getLayer" | "setPaintProperty">, ink: PathInk): void {
  if (map.getLayer(CPATH.casing)) map.setPaintProperty(CPATH.casing, "line-color", ink.bg);
  if (map.getLayer(CPATH.line)) map.setPaintProperty(CPATH.line, "line-color", orUnlit(ink.unlit, ink.text));
  if (map.getLayer(CPATH.later)) map.setPaintProperty(CPATH.later, "line-color", orUnlit(ink.unlit, ink.later));
}

/** The calls the line's tooltip makes: a delegated hover on the hit layer, the map's move, the canvas box. */
export interface LineTipMap {
  on(type: "mousemove", layer: string, listener: (e: LineHover) => void): unknown;
  on(type: "mouseleave", layer: string, listener: () => void): unknown;
  on(type: "movestart", listener: () => void): unknown;
  off(type: "mousemove", layer: string, listener: (e: LineHover) => void): unknown;
  off(type: "mouseleave", layer: string, listener: () => void): unknown;
  off(type: "movestart", listener: () => void): unknown;
  getCanvas(): { getBoundingClientRect(): { left: number; top: number } };
}

/** The part of a delegated hover event read here: where the pointer is and the stretches under it. */
export interface LineHover {
  point: { x: number; y: number };
  features?: readonly { properties?: { [name: string]: unknown } | null }[];
}

/**
 * Binds the line's tooltip: the words of the stretch under the pointer (`wordsOf(path id, from, to)`),
 * placed beside the pointer. It hides only a tooltip it showed itself, as the globe's own tooltip does,
 * so a tooltip that keyboard focus holds on a circle stays. Returns the function that unbinds all three
 * and hides. Binding to a layer that does not exist is harmless (the map's delegated listeners filter to
 * existing layers), so it can be bound before the layers are added and stays bound across a style swap.
 */
export function bindLineTip(map: LineTipMap, wordsOf: (pathId: string, from: number, to: number) => string[]): () => void {
  let shown = false;
  const hide = (): void => {
    if (!shown) return;
    shown = false;
    showTipAt(null);
  };
  const onMove = (e: LineHover): void => {
    const props = e.features?.[0]?.properties;
    if (!props || typeof props.pathId !== "string") return hide();
    const box = map.getCanvas().getBoundingClientRect();
    shown = true;
    showTipAt({ x: box.left + e.point.x, y: box.top + e.point.y }, wordsOf(props.pathId, Number(props.from), Number(props.to)));
  };
  map.on("mousemove", CPATH.hit, onMove);
  map.on("mouseleave", CPATH.hit, hide);
  map.on("movestart", hide);
  return () => {
    map.off("mousemove", CPATH.hit, onMove);
    map.off("mouseleave", CPATH.hit, hide);
    map.off("movestart", hide);
    hide();
  };
}

/** The rows of circles as they stand on the globe; none while no path is drawn. */
export const useRowsOnGlobe = create<{ rows: readonly Row[] }>(() => ({ rows: [] }));

/** The panels and windows a row of circles must not pass under. A menu of the top row covers the map only while it is open. */
const COVERS = "aside, [data-window-frame]";

/** The app's own box, which holds the map and every panel; null where there is none (a test of the map alone). */
const appOf = (): HTMLElement | null => document.querySelector(".top-row")?.parentElement ?? null;

/** An element's box in the map's px. A folded panel keeps its width and is cut at its right side, so the cut is taken off. */
function boxIn(el: Element, origin: DOMRect): Box {
  const r = el.getBoundingClientRect();
  const cut = el instanceof HTMLElement ? /^inset\(\S+ ([\d.]+)px/.exec(el.style.clipPath) : null;
  return { left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left - Number(cut?.[1] ?? 0), bottom: r.bottom - origin.top };
}

/** Where the panels stand over the map now. Null where the map has no app round it. */
export function roomOn(container: HTMLElement): (Room & { bands: Box[] }) | null {
  const app = appOf();
  if (!app) return null;
  const origin = container.getBoundingClientRect();
  const view = { left: 0, top: 0, right: origin.width, bottom: origin.height };
  const boxes = (of: string): Box[] => [...app.querySelectorAll(of)].map((el) => boxIn(el, origin)).filter((b) => b.right > b.left && b.bottom > b.top && hits(b, view));
  const covers = boxes(COVERS);
  const top = Math.max(0, ...boxes(".top-row > *").map((b) => b.bottom));
  const stack = parseFloat(document.documentElement.style.getPropertyValue("--bottom-stack-h")) || 0;
  // The two bands are given too: what opens at a point of the map keeps out of them as the rows do.
  const bands = [{ ...view, bottom: top }, { ...view, top: view.bottom - stack }];
  return { view, covers, free: openMap(view, [...covers, ...bands]), bands };
}

/** How far the panels that stand at the map's left and right side reach into it, in px. */
export function sidesOn(container: HTMLElement): { left: number; right: number } {
  const origin = container.getBoundingClientRect();
  const boxes = [...(appOf()?.querySelectorAll("aside") ?? [])].map((el) => boxIn(el, origin)).filter((b) => b.right > b.left && b.bottom > b.top);
  const middle = origin.width / 2;
  return {
    left: Math.max(0, ...boxes.filter((b) => b.left < middle).map((b) => b.right)),
    right: Math.max(0, ...boxes.filter((b) => b.left >= middle).map((b) => origin.width - b.left)),
  };
}

/**
 * Calls back when a panel comes, goes, folds, moves or changes its size. A window that is dragged writes its place in
 * its own style, as a panel that folds writes its cut. Returns the function that stops it.
 */
export function watchRoom(changed: () => void): () => void {
  const app = appOf();
  if (!app) return () => {};
  const size = new ResizeObserver(changed);
  const style = new MutationObserver(changed);
  const watch = (): void => {
    size.disconnect();
    style.disconnect();
    for (const el of app.querySelectorAll(COVERS)) {
      size.observe(el);
      style.observe(el, { attributes: true, attributeFilter: ["style"] });
    }
    changed();
  };
  const panels = new MutationObserver(watch);
  panels.observe(app, { childList: true });
  watch();
  return () => {
    panels.disconnect();
    size.disconnect();
    style.disconnect();
  };
}
