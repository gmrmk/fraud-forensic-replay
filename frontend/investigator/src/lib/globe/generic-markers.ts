/**
 * Generic marker source: the GeoJSON for manifest-declared kinds (sign-ins, key events,
 * usage...) on the one `ml-generic` maplibre source. Colour is a feature
 * property: the story kind's mark for the live theme and mode (theme/kind-ink), else the node's
 * manifest palette, so a new kind needs no layer. Overlay kinds (a
 * decision mapping) draw as badges (components/verdict/GlobeBadgeLayer), not dots.
 */
import type maplibregl from "maplibre-gl";
import type { Entity } from "../entity";
import type { ScenarioNode } from "../scenarios";
import type { MarkerHandlers } from "../../components/useBloomPulse";
import { bindGlobePress } from "./globe-press";
import { isOverlayNode } from "../verdicts";
import { magnitudeOf, markerScale } from "../magnitude";
import { recordKey } from "../marks/types";
import type { KindInk } from "../../theme/kind-ink";

const FALLBACK_COLOR = "#808080";
// No ink: every kind keeps its manifest palette (the call sites that predate the resolver).
const NO_INK: ReadonlyMap<string, KindInk> = new Map();
const NONE_HELD: ReadonlySet<string> = new Set();

/** The entities the globe shows at `playhead`: those with a position whose event
 *  has happened. `windowed` is false until the playhead bounds load, when the
 *  globe shows everything rather than flash empty (same rule as the tx markers). */
export function visibleGeneric(
  entities: readonly Entity[],
  playhead: number,
  windowed: boolean,
): Entity[] {
  return entities.filter((e) => e.coords !== null && (!windowed || e.timestamp <= playhead));
}

/** 1 for a record outside `lit`, the open Matches or the picked path, and 0 for every record while nothing is
 *  open (null). It is a property and not a feature state, because the layers filter on it. */
export const dimOf = (lit: ReadonlySet<string> | null, kind: string, id: string): 0 | 1 =>
  lit === null || lit.has(recordKey({ kind, id })) ? 0 : 1;

/** A place's name: all records with the same coordinates stand at one place. */
const placeKey = (c: NonNullable<Entity["coords"]>): string => `${c.lng},${c.lat}`;

/** The places where at least one record of `alarmed` stands. */
export function redPlaces(entities: readonly Entity[], alarmed: ReadonlySet<string>): Set<string> {
  const red = new Set<string>();
  for (const e of entities) if (e.coords && alarmed.has(e.id)) red.add(placeKey(e.coords));
  return red;
}

/** `magnitudeMax` is the pack's largest value per magnitude kind (lib/magnitude's
 *  magnitudeMaxima over ALL the pack's entities, not the visible ones): a feature of such a
 *  kind carries `scale`, which the circle layers turn into a radius. Other kinds carry none.
 *  Every record at a place where one of `alarmed` stands carries `alarm`: the layers draw such a place as one
 *  red dot in place of its records' own. */
export function genericFC(
  entities: readonly Entity[],
  nodes: readonly ScenarioNode[],
  magnitudeMax: Readonly<Record<string, number>> = {},
  ink: ReadonlyMap<string, KindInk> = NO_INK,
  alarmed: ReadonlySet<string> = NONE_HELD,
  lit: ReadonlySet<string> | null = null,
): GeoJSON.FeatureCollection {
  const byKind = new Map(nodes.map((n) => [n.kind, n]));
  const red = redPlaces(entities, alarmed);
  const features: GeoJSON.Feature[] = [];
  for (const e of entities) {
    const node = byKind.get(e.kind);
    if (!e.coords || (node && isOverlayNode(node))) continue;
    const properties: Record<string, unknown> = {
      id: e.id,
      kind: e.kind,
      color: ink.get(e.kind)?.mark ?? node?.palette ?? FALLBACK_COLOR,
      dim: dimOf(lit, e.kind, e.id),
    };
    if (node?.magnitude) properties.scale = markerScale(magnitudeOf(e, node), magnitudeMax[e.kind] ?? 0);
    if (red.has(placeKey(e.coords))) properties.alarm = 1;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [e.coords.lng, e.coords.lat] },
      properties,
    });
  }
  return { type: "FeatureCollection", features };
}

/** One point for each red place, however many records stand there, with the place as its id: the source of
 *  the halo and of the ring, whose progress is a feature state of that id. A place where no record is lit has
 *  none: its dots are grey, and neither shows. */
export function alarmPlaces(fc: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  const places = new Map<string, GeoJSON.Feature>();
  for (const f of fc.features) {
    if (!f.properties?.alarm || f.properties.dim) continue;
    const geometry = f.geometry as GeoJSON.Point;
    const id = geometry.coordinates.join();
    places.set(id, { type: "Feature", geometry, properties: { id } });
  }
  return { type: "FeatureCollection", features: [...places.values()] };
}

/** The same collection with each feature of a kind that has ink carrying that kind's mark as `color`; a feature
 *  of any other kind is returned as it is. The map style rebuild (GlobeMap's runSetup) uses it to recolour
 *  the snapshot from live state without recomputing the features. */
export function recolourGenericFC(
  fc: GeoJSON.FeatureCollection,
  ink: ReadonlyMap<string, KindInk>,
): GeoJSON.FeatureCollection {
  return {
    ...fc,
    features: fc.features.map((f) => {
      const mark = ink.get(String(f.properties?.kind))?.mark;
      return mark ? { ...f, properties: { ...f.properties, color: mark } } : f;
    }),
  };
}

/**
 * The presses of every layer of dots (lib/globe/globe-press) and the pointer over `ml-generic-halo`. Kept
 * out of setupLayers and returned as a teardown the caller runs before binding again after a basemap swap,
 * since delegated listeners survive setStyle({diff:false}).
 */
export function bindGenericMarkers(map: maplibregl.Map, handlers: { current: MarkerHandlers | null }): () => void {
  const unbindPress = bindGlobePress(map, handlers);
  const subs = [
    map.on("mouseenter", "ml-generic-halo", () => {
      map.getCanvas().style.cursor = "pointer";
    }),
    map.on("mouseleave", "ml-generic-halo", () => {
      map.getCanvas().style.cursor = "";
    }),
  ];
  return () => {
    unbindPress();
    subs.forEach((s) => s.unsubscribe());
  };
}
