/**
 * The square plate (StopPlate) and the maplibre Marker that carries a circle on the globe (PlateMarker).
 * The map is a fake and the Marker a recorder, so these tests say what is asked of the map and
 * what is rendered, not what the real globe draws.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type maplibregl from "maplibre-gl";
import { StopDisc } from "./StopDisc";
import { StopPlate } from "./StopPlate";
import { PlateMarker } from "./PlateMarker";
import { TRACK_PLATE } from "./track-geometry";
import { plateLabel } from "../../lib/tooltip-words/paths";

const live = vi.hoisted(() => ({ markers: [] as { el: HTMLElement; opts: Record<string, unknown>; lngLat: [number, number] | null; offset: unknown }[] }));

vi.mock("maplibre-gl", () => {
  class Marker {
    el: HTMLElement;
    opts: Record<string, unknown>;
    lngLat: [number, number] | null = null;
    offset: unknown;
    constructor(opts: { element: HTMLElement; offset?: unknown }) {
      this.el = opts.element;
      this.opts = opts;
      this.offset = opts.offset;
    }
    setOffset(offset: unknown) {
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

function fakeContainerMap() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  return { container, map: { getCanvasContainer: () => container } as unknown as maplibregl.Map };
}

beforeEach(() => {
  document.body.innerHTML = "";
  live.markers = [];
});
afterEach(() => {
  document.body.innerHTML = "";
});

describe("StopPlate", () => {
  it("is a round pill of the circles' height that reads its numbers as a list", () => {
    const { container, rerender } = render(<StopPlate label={plateLabel([1, 3])} size="timeline" />);
    const plate = container.firstElementChild as HTMLElement;
    expect(plate.textContent).toBe("1, 3");
    expect(plate.className).toContain("rounded-full");
    expect(plate.style.borderColor).toBe("var(--text)");
    expect(plate.style.height).toBe(`${TRACK_PLATE.size}px`);
    expect(plate.style.minWidth).toBe(`${TRACK_PLATE.size}px`);
    rerender(<StopPlate label="1, 3" size="day" />);
    expect((container.firstElementChild as HTMLElement).style.height).toBe("20px");
  });

  it("takes an opacity only when given one", () => {
    const { container, rerender } = render(<StopPlate label="1" size="timeline" />);
    expect((container.firstElementChild as HTMLElement).style.opacity).toBe("");
    rerender(<StopPlate label="1" size="timeline" opacity={0.45} />);
    expect((container.firstElementChild as HTMLElement).style.opacity).toBe("0.45");
  });
});

/** What every case gives the marker; a case says what it changes. */
const props = { lng: 0, lat: 0, offset: [0, 0] as const, name: "n", lines: ["n"], tabIndex: 0, onActivate: () => {}, onMenu: () => {}, onKey: () => {} };
const face = <StopDisc n={7} facts={{ disposition: "none", notes: [] }} size="map" />;

describe("PlateMarker", () => {
  it("creates a Marker with its middle on the place, hidden when covered, at the given offset", () => {
    const { map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map} lng={-95.5} lat={29.7} offset={[-26, 0]}>{face}</PlateMarker>);
    expect(live.markers).toHaveLength(1);
    expect(live.markers[0].opts).toMatchObject({ anchor: "center", offset: [-26, 0], opacityWhenCovered: 0 });
    expect(live.markers[0].lngLat).toEqual([-95.5, 29.7]);
  });

  it("is a button with the given name, holding the circle", () => {
    const { map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map} name="Stop 1 of 2, Path 1. Corner" lines={["Stop 1 of 2, Path 1", "Corner"]} tabIndex={-1}>{face}</PlateMarker>);
    const el = live.markers[0].el;
    expect(el.tagName).toBe("BUTTON");
    expect(el.getAttribute("type")).toBe("button");
    expect(el.tabIndex).toBe(-1);
    expect(el.getAttribute("aria-label")).toBe("Stop 1 of 2, Path 1. Corner");
    // The tooltip is on the button itself, so keyboard focus on the button finds it as the hover does.
    expect(el.getAttribute("data-tip")).toBe("Stop 1 of 2, Path 1\nCorner");
    expect(el.getAttribute("aria-description")).toBe("Stop 1 of 2, Path 1. Corner");
    expect(el.textContent).toBe("7");
    expect(el.className).toContain("focus-visible:outline-signal");
  });

  it("is not hidden on the far side, where it would lose the focus: it is see-through and takes no pointer", () => {
    const { map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map}>{face}</PlateMarker>);
    // The verdict markers' class hides a covered marker.
    expect(live.markers[0].el.className).not.toContain("verdict-marker");
    expect(live.markers[0].el.className).toContain("[&.maplibregl-marker-covered]:pointer-events-none");
  });

  it("stops the events the map pans on, so a press never reaches the map", () => {
    const { container, map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map}>{face}</PlateMarker>);
    const seen: string[] = [];
    for (const type of ["mousedown", "pointerdown", "touchstart", "dblclick"]) container.addEventListener(type, () => seen.push(type));
    for (const type of ["mousedown", "pointerdown", "touchstart", "dblclick"]) {
      live.markers[0].el.dispatchEvent(new Event(type, { bubbles: true }));
    }
    expect(seen).toEqual([]);
  });

  it("stops a pointer's move on the circle, so the map's own tooltip never writes over its words", () => {
    const { container, map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map}>{face}</PlateMarker>);
    // maplibre listens for mousemove on the canvas container, which holds the markers.
    const seen: string[] = [];
    container.addEventListener("mousemove", () => seen.push("mousemove"));
    live.markers[0].el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    // A move on the circle's own face (the button's child) is stopped too.
    (live.markers[0].el.firstElementChild as HTMLElement).dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(seen).toEqual([]);
  });

  it("still lets the events the tooltip layer reads reach the document, and the map's mouseout", () => {
    const { container, map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map}>{face}</PlateMarker>);
    const seen: string[] = [];
    const onDocument = (e: Event) => seen.push(`document ${e.type}`);
    document.addEventListener("pointerover", onDocument);
    document.addEventListener("pointerout", onDocument);
    container.addEventListener("mouseout", () => seen.push("container mouseout"));
    try {
      live.markers[0].el.dispatchEvent(new Event("pointerover", { bubbles: true }));
      live.markers[0].el.dispatchEvent(new Event("pointerout", { bubbles: true }));
      live.markers[0].el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    } finally {
      document.removeEventListener("pointerover", onDocument);
      document.removeEventListener("pointerout", onDocument);
    }
    expect(seen).toEqual(["document pointerover", "document pointerout", "container mouseout"]);
  });

  it("calls onActivate once for a click, and does not let the click reach the map", () => {
    const { container, map } = fakeContainerMap();
    const onActivate = vi.fn();
    const outside = vi.fn();
    container.addEventListener("click", outside);
    render(<PlateMarker {...props} map={map} onActivate={onActivate}>{face}</PlateMarker>);
    act(() => live.markers[0].el.click());
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith(live.markers[0].el);
    expect(outside).not.toHaveBeenCalled();
  });

  it("tells when the pointer comes and leaves, and once more when the circle goes from under it", () => {
    const { map } = fakeContainerMap();
    const onPoint = vi.fn();
    const view = render(<PlateMarker {...props} map={map} onPoint={onPoint}>{face}</PlateMarker>);
    const { el } = live.markers[0];
    el.dispatchEvent(new Event("pointerenter"));
    el.dispatchEvent(new Event("pointerleave"));
    el.dispatchEvent(new Event("pointerenter"));
    expect(onPoint.mock.calls).toEqual([[true], [false], [true]]);
    view.unmount();
    expect(onPoint.mock.calls.at(-1)).toEqual([false]);
    expect(onPoint).toHaveBeenCalledTimes(4);
  });

  it("keeps its Marker, its element and the focus when the place and the offset change", () => {
    const { map } = fakeContainerMap();
    const view = render(<PlateMarker {...props} map={map} lng={1} lat={2} name="a">{face}</PlateMarker>);
    const first = live.markers[0];
    first.el.focus();
    view.rerender(<PlateMarker {...props} map={map} lng={3} lat={4} offset={[-52, 26]} name="b">{face}</PlateMarker>);
    expect(live.markers).toEqual([first]);
    expect(first.el.getAttribute("aria-label")).toBe("b");
    expect(first.lngLat).toEqual([3, 4]);
    expect(first.offset).toEqual([-52, 26]);
    expect(document.activeElement).toBe(first.el);
  });

  it("takes the focus when asked to, once it is on the map", () => {
    const { map } = fakeContainerMap();
    render(<PlateMarker {...props} map={map} take>{face}</PlateMarker>);
    expect(document.activeElement).toBe(live.markers[0].el);
  });

  it("removes its Marker on unmount", () => {
    const { map } = fakeContainerMap();
    const view = render(<PlateMarker {...props} map={map}>{face}</PlateMarker>);
    view.unmount();
    expect(live.markers).toEqual([]);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
