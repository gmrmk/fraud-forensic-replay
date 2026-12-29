/** Shared by the tests of the paths' two geometries: stops as the model's `pathStops` would give them, and a drawn path. */
import type { PathStopView } from "../../lib/marks/select";
import { infoOf, makePath } from "../../lib/notes/test-fixtures";
import type { DrawnStops } from "./path-geometry";

export const HOUSTON = { lng: -95.37, lat: 29.76 };

export interface StopOpts {
  at?: { lng: number; lat: number } | null;
  time?: number | null;
  kind?: string;
  shown?: boolean;
  found?: boolean;
}

/** One stop as the model's `pathStops` would give it. */
export function stop(n: number, o: StopOpts = {}): PathStopView {
  const { at = HOUSTON, time = 1000 * n, kind = "auth", shown = true, found = true } = o;
  const record = { kind, id: `rec-${n}` };
  if (!found) return { record, n, info: null, shown: false, onGlobe: false, onTimeline: false };
  const info = infoOf({
    kind,
    lngLat: at,
    time,
    draw: { kind, id: record.id, timestamp: time ?? 0, fields: {} },
  });
  return { record, n, info, shown, onGlobe: shown && at !== null, onTimeline: shown && time !== null };
}

/** A drawn path with its stops; the path's own stops list is as long as the views, so `total` is right. */
export function item(id: string, name: string, stops: PathStopView[], op = 1): DrawnStops {
  const p = makePath({ id, name, stops: stops.map((s) => s.record) });
  return { path: p, op, stops };
}
export const IDA = "path-a".padEnd(37, "0");
export const IDB = "path-b".padEnd(37, "0");
