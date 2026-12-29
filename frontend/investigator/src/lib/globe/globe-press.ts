/**
 * What a press on the globe does with the dots under it: one record is gone to, two to eight get the fan, and more
 * are listed in the box of the right press, where a press goes to the record. It is one listener on the map with no
 * layer, so that a crowd is answered once and not by every layer that lies under the pointer.
 */
import type maplibregl from "maplibre-gl";
import type { MarkerHandlers } from "../../components/useBloomPulse";
import { useCrowdFan } from "../../store/crowd-fan";
import { useTagMenu } from "../../store/tag-menu";
import { canonicalKind, type RecordRef } from "../marks/types";
import type { EntityMatch } from "../matches";
import { entityLngLat } from "../node-anchor";
import { FAN_MOST } from "./fan-layout";
import { recordsNear } from "./tag-door";

/** The record of a dot as the data holds it now: of a kind the manifest names, else of a built-in one. */
function targetOf(h: MarkerHandlers, { kind, id }: RecordRef): EntityMatch | undefined {
  const entity = h.genericEntities?.find((x) => x.id === id && canonicalKind(x.kind) === kind);
  if (entity) return { kind: "entity", entity };
  if (kind === "auth") {
    const tx = h.transactions.find((x) => x.id === id);
    return tx && { kind: tx.is_fraud ? "fraud" : "auth", tx };
  }
  if (kind === "login") {
    const login = h.logins.find((x) => x.id === id);
    return login && { kind: "login", login };
  }
  const place = kind === "place" ? h.places.find((x) => x.id === id) : undefined;
  return place && { kind: "place", place };
}

export function bindGlobePress(map: maplibregl.Map, handlers: { current: MarkerHandlers | null }): () => void {
  const press = ({ point, originalEvent }: maplibregl.MapMouseEvent): void => {
    // A press on a drawn element over the globe is that element's own, as the right press reads it.
    if (originalEvent.target !== map.getCanvas()) return;
    useCrowdFan.getState().close();
    // The handlers are read at the press, so a listener bound once always sees the current records.
    const h = handlers.current;
    if (!h) return;
    const found = recordsNear(map, point).flatMap((record) => {
      const to = targetOf(h, record);
      return to ? [{ record, to }] : [];
    });
    if (found.length === 0) return;
    if (found.length === 1) return h.navigate(found[0].to);
    const records = found.map((f) => f.record);
    // Every record found here has a dot, so the nearest one has a place.
    if (found.length <= FAN_MOST) return useCrowdFan.getState().open({ records, lngLat: entityLngLat(found[0].to)! });
    useTagMenu.getState().open({
      records,
      door: "globe",
      at: { x: originalEvent.clientX, y: originalEvent.clientY },
      rect: null,
      onMap: true,
      opener: map.getCanvas(),
      pick: (record) => {
        const now = handlers.current;
        const to = now && targetOf(now, record);
        // The record lies where the press was, so the globe stays as it is.
        if (to) now.navigate(to, { pan: false });
      },
    });
  };
  map.on("click", press);
  return () => {
    map.off("click", press);
  };
}
