// frontend/investigator/src/lib/globe/tag-door.ts
// The globe's door of the right-click menu: a right press on the map finds the records whose dots lie under
// the pointer and hands them on; the menu lists them when there are several. The seed schema's adapter is here, in one
// place: a built-in halo layer names its records' kind, and the manifest layer carries the kind on each feature.
//
// What this file does not do: it opens nothing itself, selects nothing, moves no camera, and binds nothing
// to a layer (a plain map listener survives a style swap, and the layer list is read at each event). A press
// that landed on a drawn element over the globe (a plate, a pile, a capsule) is not the globe's: it is not
// answered here.
import type maplibregl from "maplibre-gl";
import { canonicalKind, recordKey, type RecordRef } from "../marks/types";

/** A halo layer's records' kind; null where the feature itself carries it (properties.kind, from the manifest). */
export const HALO_KINDS: Readonly<Record<string, string | null>> = {
  "ml-auths-halo": "auth",
  "ml-logins-halo": "login",
  "ml-places-halo": "place",
  "ml-generic-halo": null,
};

/** Half the side of the box queried round the pointer, in screen px. */
const REACH = 3;

interface HitFeature {
  layer: { id: string };
  properties: Record<string, unknown> | null;
}

/** Features in query order to records (canonical kind); a record that comes back twice keeps its first place;
 *  a feature of an unknown layer, with no string id, or (manifest layer) with no string kind is dropped. */
export function recordsAt(features: readonly HitFeature[]): RecordRef[] {
  const seen = new Set<string>();
  const out: RecordRef[] = [];
  for (const f of features) {
    if (!Object.hasOwn(HALO_KINDS, f.layer.id)) continue;
    const id = f.properties?.id;
    const kind = HALO_KINDS[f.layer.id] ?? f.properties?.kind;
    if (typeof id !== "string" || id === "" || typeof kind !== "string" || kind === "") continue;
    const record = { kind: canonicalKind(kind), id };
    const key = recordKey(record);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(record);
  }
  return out;
}

/**
 * The records whose dots lie together at a point of the screen: the 3 px box round it is queried over the halo
 * layers the style holds now, and the nearest place comes first. A feature with no point keeps its query order.
 */
export function recordsNear(map: maplibregl.Map, point: { x: number; y: number }): RecordRef[] {
  const layers = Object.keys(HALO_KINDS).filter((id) => map.getLayer(id));
  if (layers.length === 0) return [];
  const { x, y } = point;
  const hits = map.queryRenderedFeatures(
    [
      [x - REACH, y - REACH],
      [x + REACH, y + REACH],
    ],
    { layers },
  );
  const away = (f: (typeof hits)[number]): number => {
    if (f.geometry?.type !== "Point") return 0;
    const at = map.project(f.geometry.coordinates as [number, number]);
    return Math.hypot(at.x - x, at.y - y);
  };
  return recordsAt([...hits].sort((a, b) => away(a) - away(b)));
}

/**
 * One `contextmenu` listener on the map, with no layer: `onPick` gets the records near the press
 * (`recordsNear`) and the browser's event when any lie there. A press whose target is not the map's canvas landed on a drawn element and is left alone.
 * Returns the function that takes the listener off.
 */
export function bindTagDoor(map: maplibregl.Map, onPick: (records: RecordRef[], ev: MouseEvent) => void): () => void {
  const handler = (e: { point: { x: number; y: number }; originalEvent: MouseEvent }): void => {
    if (e.originalEvent.target !== map.getCanvas()) return;
    const records = recordsNear(map, e.point);
    if (records.length > 0) onPick(records, e.originalEvent);
  };
  map.on("contextmenu", handler);
  return () => {
    map.off("contextmenu", handler);
  };
}
