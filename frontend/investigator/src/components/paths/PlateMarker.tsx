/**
 * One maplibre Marker whose element is a real <button> holding a React-portalled child: a stop's circle, its middle on
 * the record's place, or the button of a long row. The button stops the pointer events the map listens for, so a press
 * never pans the map or reaches a layer beneath it, and activation is a native click (the keyboard's Enter and Space
 * fire the same click). It also stops the pointer's moves, so the map's own hover for the records beneath never
 * replaces its words.
 *
 * The Marker is made once. A new place or offset is set on it, so the button keeps the focus and its tooltip while a
 * row is laid out again.
 *
 * On the far side of the globe the button is see-through and takes no pointer. It is not hidden (as the verdict
 * markers are): a hidden element loses the focus, and the arrow keys go to stops on the far side.
 *
 * What this file does not do: it words nothing and decides nothing; the layer gives it the name, the place, the
 * offset and the child.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import maplibregl from "maplibre-gl";
import { tip } from "../ui/Tip";

// A pointer moving on a circle must not reach the map. maplibre listens for `mousemove` on the canvas
// container, which holds the markers. Without the stop, the map's tooltip for the records under the circle,
// and the path line's own hover, write over the circle's words on every move. `pointerover` and `pointerout`,
// which the tooltip layer reads, are not stopped, and neither is the native `mouseout`, so the map still
// hides a tooltip it had up when the pointer leaves the canvas for a circle. The map's drag reads `mousemove`
// on the document in the capture phase, which a stop here does not reach, so a pan across a circle still pans.
const STOPPED = ["mousedown", "pointerdown", "touchstart", "dblclick", "mousemove"] as const;
// The focus is an outline with a gap: a ring would lie under the circle's own.
const MARKER_CLASS =
  "absolute left-0 top-0 flex p-0 m-0 border-0 rounded-full bg-transparent cursor-pointer focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal [&.maplibregl-marker-covered]:pointer-events-none";

interface Props {
  map: maplibregl.Map;
  lng: number;
  lat: number;
  /** The side of the button that stands at the place, before the offset. */
  anchor?: "center" | "left" | "right";
  /** Px from the place. */
  offset: readonly [number, number];
  /** The button's accessible name. */
  name: string;
  /** The tooltip's lines: a name first, then values. */
  lines: readonly string[];
  /** For the button of a row: whether the row is unfolded. */
  expanded?: boolean;
  tabIndex: number;
  /** Stands above its neighbours. */
  raised?: boolean;
  /** Takes the focus, once it is on the map. */
  take?: boolean;
  onActivate: (button: HTMLElement) => void;
  onMenu: (e: MouseEvent, button: HTMLElement) => void;
  onKey: (e: KeyboardEvent) => void;
  /** The pointer came, or left. */
  onPoint?: (over: boolean) => void;
  /** The focus came, or left. */
  onFocus?: (has: boolean) => void;
  children: ReactNode;
}

export function PlateMarker(props: Props) {
  const { map, lng, lat, anchor = "center", offset, name, lines, expanded, tabIndex, raised = false, take = false, children } = props;
  const [el] = useState(() => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = MARKER_CLASS;
    for (const type of STOPPED) b.addEventListener(type, (e) => e.stopPropagation());
    return b;
  });
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    let over = false;
    const point = (now: boolean): void => {
      if (over === now) return;
      over = now;
      latest.current.onPoint?.(now);
    };
    const on: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void } = {
      click: (e) => {
        e.stopPropagation();
        latest.current.onActivate(el);
      },
      contextmenu: (e) => latest.current.onMenu(e, el),
      keydown: (e) => latest.current.onKey(e),
      pointerenter: () => point(true),
      pointerleave: () => point(false),
      focus: () => latest.current.onFocus?.(true),
      blur: () => latest.current.onFocus?.(false),
    };
    const all = Object.entries(on) as [string, EventListener][];
    for (const [type, fn] of all) el.addEventListener(type, fn);
    return () => {
      for (const [type, fn] of all) el.removeEventListener(type, fn);
      // A circle that goes from under the pointer gets no leave.
      point(false);
    };
  }, [el]);

  useEffect(() => {
    el.setAttribute("aria-label", name);
    el.setAttribute("tabindex", String(tabIndex));
    el.style.setProperty("z-index", raised ? "1" : "");
    if (expanded !== undefined) el.setAttribute("aria-expanded", String(expanded));
  }, [el, name, tabIndex, raised, expanded]);

  // The tooltip sits on the button itself, so hover on the circle and keyboard focus on the button
  // both find it (the tooltip layer looks for `data-tip` on the element and its ancestors).
  const text = lines.join("\n");
  useEffect(() => {
    for (const [k, v] of Object.entries(tip(text.split("\n")))) el.setAttribute(k, v);
    return () => {
      el.removeAttribute("data-tip");
      el.removeAttribute("aria-description");
    };
  }, [el, text]);

  const [dx, dy] = offset;
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const { lng, lat, offset } = latest.current;
    const m = new maplibregl.Marker({ element: el, anchor, offset: [offset[0], offset[1]], opacityWhenCovered: 0 }).setLngLat([lng, lat]).addTo(map);
    marker.current = m;
    return () => {
      marker.current = null;
      m.remove();
    };
  }, [map, el, anchor]);
  useEffect(() => {
    marker.current?.setLngLat([lng, lat]);
  }, [lng, lat]);
  useEffect(() => {
    marker.current?.setOffset([dx, dy]);
  }, [dx, dy]);

  useEffect(() => {
    if (take) el.focus({ preventScroll: true });
  }, [el, take]);

  return createPortal(children, el);
}
