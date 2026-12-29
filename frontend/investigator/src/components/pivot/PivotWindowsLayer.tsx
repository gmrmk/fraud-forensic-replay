import { useEffect, useMemo, useReducer } from "react";
import type maplibregl from "maplibre-gl";
import { usePivotStore, type DetailWindowState, type WorkspaceWindow } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { DetailWindow } from "./DetailWindow";
import { NoteWindow } from "../notes/NoteWindow";
import { lookupFromContext } from "../notes/record-lookup";
import { RecordWindow } from "../record-window/RecordWindow";
import { useKindOnPanel } from "../LayerRow";
import { nodeOf } from "../../lib/marks/select";
import { useMarksStore } from "../../store/marks";
import { bringIntoSight } from "../../store/navigation";
import { isOccludedByGlobe } from "../../lib/node-anchor";
import { mapIsFlat } from "../../lib/globe/projection";
import { COLLAPSED_BAR_HEIGHT } from "../../lib/window-dims";
import { takeInitialFocus } from "../../lib/window-focus";
import type { PivotContext } from "../../lib/matches";

interface Props {
  map: maplibregl.Map | null;
  context: PivotContext;
}

/** Renders all workspace windows. Node-anchored (tied) windows follow
 *  map.project(lngLat) + tether offset, re-projected on every camera move
 *  (event-driven; no rAF loop, no clock). Also draws the tethers.
 *
 *  The layer is z-30, over the docked panels; within it, windows stack by the store's z (nextZ>=20). */
export function PivotWindowsLayer({ map, context }: Props) {
  const windows = usePivotStore((s) => s.windows);
  const flagToNode = usePivotStore((s) => s.flagToNode);
  const unflag = usePivotStore((s) => s.unflag);
  const updateOffset = usePivotStore((s) => s.updateOffset);
  const setRecordPinned = usePivotStore((s) => s.setRecordPinned);
  const playhead = usePlayhead((s) => s.playhead);
  const nodes = useMarksStore((s) => s.nodes);
  const kindInk = useKindOnPanel();

  // The record's own window finds its record here: one lookup (and its index) for the case, rebuilt
  // only when the context is.
  const lookup = useMemo(() => lookupFromContext(context), [context]);

  // A record window's pin is its record's pin, whatever changed the node (a press in the window, a
  // press on a mark, a loaded notes file, the first marks load). Writes only where the two differ,
  // so the window list settles after one pass.
  useEffect(() => {
    for (const w of windows) {
      if (w.kind !== "record") continue;
      const want = nodeOf(nodes, w.record)?.pinned ?? false;
      if (w.pinned !== want) setRecordPinned(w.record, want);
    }
  }, [windows, nodes, setRecordPinned]);

  // Re-render on camera change so projections recompute. forceRender is a
  // camera-event counter, not state derived from any clock.
  const [, forceRender] = useReducer((n: number) => n + 1, 0);
  const anyTied = useMemo(
    () => windows.some((w) => w.anchor.type === "node"),
    [windows]
  );

  // Subscribe only while something is node-anchored: screen windows never
  // consume projection output, so camera events would re-render for nothing
  // (Task 6 review M2).
  // A change of shape moves no camera, so the library's projectiontransition re-projects the
  // windows too. Not "render": the ambient pulse fires it on every frame at rest.
  useEffect(() => {
    if (!map || !anyTied) return;
    map.on("move", forceRender);
    map.on("projectiontransition", forceRender);
    // Under reduced motion a turn is one jump, and the one that brings a new window's dot into sight comes before
    // this listener stands.
    forceRender();
    return () => {
      map.off("move", forceRender);
      map.off("projectiontransition", forceRender);
    };
  }, [map, anyTied]);

  // The store places a new popout from the free area around its pin; only this layer can
  // project. This layer paints over the Inspector (z-20) and the case bottom stack, so the area
  // ends at the Inspector's left edge and at the stack's top (App publishes --bottom-stack-h).
  const setPinRoom = usePivotStore((s) => s.setPinRoom);
  useEffect(() => {
    if (!map) return;
    setPinRoom((ll) => {
      const inspector = document.querySelector('aside[aria-label="Inspector"]');
      const stack = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bottom-stack-h"));
      const right = inspector ? inspector.getBoundingClientRect().left : window.innerWidth;
      const bottom = window.innerHeight - (Number.isFinite(stack) ? stack : 0);
      const { lng, lat } = map.getCenter();
      const p = map.project([ll.lng, ll.lat]);
      const seen = (mapIsFlat(map) || !isOccludedByGlobe({ lng, lat }, ll)) && p.x >= 0 && p.x <= right && p.y >= 0 && p.y <= bottom;
      const pin = seen ? p : map.project([lng, lat]);
      return { pinX: pin.x, pinY: pin.y, right, bottom, seen };
    });
    return () => setPinRoom(null);
  }, [map, setPinRoom]);

  function projected(w: WorkspaceWindow): { x: number; y: number; occluded: boolean } | null {
    if (w.anchor.type !== "node" || !map) return null;
    const p = map.project([w.anchor.lngLat.lng, w.anchor.lngLat.lat]);
    const center = map.getCenter();
    // The flat map has no far side, so no window hides there.
    const occluded = !mapIsFlat(map) && isOccludedByGlobe(
      { lng: center.lng, lat: center.lat },
      w.anchor.lngLat
    );
    return { x: p.x + w.anchor.offset.dx, y: p.y + w.anchor.offset.dy, occluded };
  }

  function entityTs(w: WorkspaceWindow): number | null {
    // A record window dims by its record's own time (null for a place, an untimed record, or a record
    // the data does not hold: those never dim).
    if (w.kind === "record") return lookup(w.record)?.time ?? null;
    return w.kind === "detail" && w.entity.timestamp > 0 ? w.entity.timestamp : null;
  }

  /** The pin of a section's window: let go it stays where it is, tied again it stays there too. */
  function togglePin(w: DetailWindowState) {
    if (w.anchor.type === "node") {
      const p = projected(w);
      // Fallback lands the window near the top-left workspace area if the
      // projection is unavailable (map torn down mid-toggle).
      unflag(w.id, p ? { x: p.x, y: p.y } : { x: 120, y: 120 });
      return;
    }
    const place = w.entity.coords;
    // Where the place is, or where the turn brings it.
    const room = place && usePivotStore.getState().pinRoom?.(place);
    if (!room) return;
    bringIntoSight(place);
    flagToNode(w.id, place, { dx: w.anchor.x - room.pinX, dy: w.anchor.y - room.pinY });
  }

  // A press on the map's canvas takes the focus from the card's note only once it has ended as a press.
  // A drag of the globe never takes it: a card that is left goes with its dot to the far side, and an
  // empty field closes, so neither may count as left while the globe is turned.
  useEffect(() => {
    const canvas = map?.getCanvas?.();
    if (!canvas) return;
    const down = (e: MouseEvent) => {
      if (!document.activeElement?.closest("[data-card-note]")) return;
      e.preventDefault(); // the browser moves the focus on this event, not on the pointer's own
      window.addEventListener(
        "mouseup",
        (end) => {
          if (Math.hypot(end.clientX - e.clientX, end.clientY - e.clientY) <= 4) canvas.focus({ preventScroll: true });
        },
        { once: true, capture: true },
      );
    };
    canvas.addEventListener("mousedown", down, true);
    return () => canvas.removeEventListener("mousedown", down, true);
  }, [map]);

  // The cards that are drawn wherever their dot is: their note has changes or is being edited.
  const written = new Set(windows.flatMap((w) => (w.kind === "note" && w.inside && (w.dirty || w.editing) ? [w.inside] : [])));

  // A window whose node is behind the globe hides with it. A focus request it cannot take now is
  // dropped after the commit (render stays pure), so it never steals focus when the pin rotates
  // into view.
  const hiddenIds = windows.filter((w) => projected(w)?.occluded && !written.has(w.id)).map((w) => w.id).join(" ");
  useEffect(() => {
    for (const id of hiddenIds.split(" ")) if (id) takeInitialFocus(id);
  }, [hiddenIds]);

  if (windows.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none z-30">
      {anyTied && map && (
        <svg aria-hidden className="absolute inset-0 w-full h-full">
          {windows.map((w) => {
            if (w.kind === "note" || w.anchor.type !== "node") return null;
            const p = projected(w);
            if (!p || p.occluded) return null;
            const node = map.project([w.anchor.lngLat.lng, w.anchor.lngLat.lat]);
            // The kind the record draws as: a fraud payment's line is the colour of its dot.
            const kind = w.kind === "record" ? (lookup(w.record)?.draw.kind ?? w.record.kind) : w.entity.kind;
            // Stem attaches near the window's top-left: half the header-bar
            // height vertically, a small fixed inset horizontally.
            return (
              <line
                key={w.id}
                x1={node.x} y1={node.y} x2={p.x + 20} y2={p.y + COLLAPSED_BAR_HEIGHT / 2}
                stroke={kindInk(kind)} strokeWidth="1.5" strokeOpacity="0.55" strokeDasharray="4 3"
              />
            );
          })}
        </svg>
      )}
      {windows.map((w) => {
        // A note written in a card is drawn by the card.
        if (w.kind === "note" && w.inside) return null;
        // A node-anchored window has no screen position while there is no map (it stopped for
        // good), and the frame would fall back to the top left corner. Draw nothing; the store
        // keeps the window, so it returns when a map does. A screen-anchored window needs no map.
        // A card that is being written in is drawn all the same, at the place it had.
        const kept = written.has(w.id);
        if (w.anchor.type === "node" && !map && !kept) return null;
        const p = projected(w);
        if (p?.occluded && !kept) return null;
        const ts = entityTs(w);
        const dimmed = ts !== null && ts > playhead; // the window outlives the scrub, dimmed
        const anchor = w.anchor; // narrow once; closures capture the narrowed binding
        const common = {
          screenPos: p && !p.occluded ? { x: p.x, y: p.y } : undefined,
          dimmed,
          onDragTo:
            anchor.type === "node"
              ? (x: number, y: number) => {
                  if (!map) return;
                  const node = map.project([anchor.lngLat.lng, anchor.lngLat.lat]);
                  updateOffset(w.id, x - node.x, y - node.y);
                }
              : undefined,
        };
        if (w.kind === "note") return <NoteWindow key={w.id} window={w} context={context} {...common} />;
        if (w.kind === "record") return <RecordWindow key={w.id} window={w} lookup={lookup} {...common} />;
        return <DetailWindow key={w.id} window={w} onTogglePin={() => togglePin(w)} {...common} />;
      })}
    </div>
  );
}
