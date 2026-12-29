import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { PivotWindowsLayer } from "./PivotWindowsLayer";
import { RECORD, NOTE_TIME } from "../notes/test-support";
import { paletteForKind } from "../../lib/entity-palette";
import { makeNode } from "../../lib/notes/test-fixtures";
import { WINDOW_TITLE } from "../../lib/tooltip-words/record-window";
import { useMarksStore } from "../../store/marks";
import { useNavigation } from "../../store/navigation";
import { useSchema } from "../../store/schema";
import { usePivotStore } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { usePivotData } from "../../store/pivot-data";
import { useSelection } from "../../store/selection";
import type { PivotContext } from "../../lib/matches";
import type { Entity } from "../../lib/entity";
import type maplibregl from "maplibre-gl";
import { popoutOpened } from "../../lib/window-focus";

const emptyContext: PivotContext = { transactions: [], logins: [], places: [] };

const signIn: Entity = {
  id: "si-0628", kind: "signin", timestamp: 0, coords: { lat: 52.3676, lng: 4.9041 },
  fields: { id: "si-0628" },
  displayMetadata: { primaryLabel: "Dana Whitlow", secondaryLabel: "", paletteKind: "signin", pivotableFields: [] },
};
const SIGN_IN = { sectionId: "sign-in", label: "Sign-in" };
/** A section's window that was let go, so it stands on the screen. */
const onScreen = (entity: Entity) => usePivotStore.getState().unflag(usePivotStore.getState().openPopout(entity, SIGN_IN)!, { x: 40, y: 40 });

/** A globe map stub: every pin projects to (100, 100); `center()` says which side faces us. */
function globeMap(center: () => { lng: number; lat: number }, at = { x: 100, y: 100 }): maplibregl.Map {
  return { project: () => at, getCenter: center, on: vi.fn(), off: vi.fn() } as unknown as maplibregl.Map;
}

/** The same stub reporting the flat projection, where no pin lies on a far side. */
function flatMap(center: () => { lng: number; lat: number }): maplibregl.Map {
  return Object.assign(globeMap(center), { getProjection: () => ({ type: "mercator" }) });
}

beforeEach(() => {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSelection.setState({ selected: null });
  usePivotData.setState({ transactions: [], logins: [], accountEvents: [], transfers: [] });
  usePlayhead.setState({
    playhead: Date.parse("2026-05-14T23:00:00Z"),
    minTime: Date.parse("2026-05-14T00:00:00Z"),
    maxTime: Date.parse("2026-05-15T00:00:00Z"),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PivotWindowsLayer - mapping host", () => {
  it("renders nothing when no windows are open", () => {
    const { container } = render(
      <PivotWindowsLayer map={null} context={emptyContext} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("draws a section's window that stands on the screen, with no map", () => {
    onScreen(signIn);
    const { container } = render(
      <PivotWindowsLayer map={null} context={emptyContext} />
    );
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("dims a section's window whose record is ahead of the playhead", () => {
    const later: Entity = {
      id: "ch-0002", kind: "account_change", timestamp: Date.parse("2026-05-15T09:00:00Z"),
      coords: { lat: 52.3676, lng: 4.9041 }, fields: { id: "ch-0002" },
      displayMetadata: { primaryLabel: "Dana Whitlow", secondaryLabel: "", paletteKind: "account_change", pivotableFields: [] },
    };
    usePivotStore.getState().openPopout(later, { sectionId: "account-change", label: "Bank-account change" });
    const { container } = render(
      <PivotWindowsLayer
        map={globeMap(() => ({ lng: 4.9, lat: 52.4 }))}
        context={{ ...emptyContext, entities: [later] }}
      />
    );
    // The window itself stays solid: what lies under it would run through its words.
    const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.hasAttribute("data-later")).toBe(true);
    expect(dialog.style.opacity).toBe("");
  });

  it("a popout opened behind the globe does not take focus later, when its pin rotates into view", () => {
    let center = { lng: -175, lat: -52 }; // the far side of the globe from Amsterdam
    const map = globeMap(() => center);
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const id = usePivotStore.getState().openPopout(signIn, SIGN_IN)!;
    popoutOpened(id, opener);
    const ui = <PivotWindowsLayer map={map} context={emptyContext} />;
    const { container, rerender } = render(ui);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    center = { lng: 4.9, lat: 52.4 };
    rerender(<PivotWindowsLayer map={map} context={{ ...emptyContext }} />);
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("on the flat map draws a window and its stem whose pin is on the globe's far side from the centre", () => {
    const far = () => ({ lng: -175, lat: -52 }); // the far side of the globe from Amsterdam
    usePivotStore.getState().openPopout(signIn, SIGN_IN);
    const globe = render(<PivotWindowsLayer map={globeMap(far)} context={emptyContext} />);
    expect(globe.container.querySelector('[role="dialog"]')).toBeNull();
    expect(globe.container.querySelector("svg line")).toBeNull();
    globe.unmount();
    const { container } = render(<PivotWindowsLayer map={flatMap(far)} context={emptyContext} />);
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.querySelector("svg line")).not.toBeNull();
  });

  describe("the map events a tied window follows", () => {
    const handlerFor = (map: maplibregl.Map, type: string) =>
      (map.on as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c) => c[0] === type)?.[1] as (() => void) | undefined;

    it("does not re-render on the map's render event, which fires on every frame", () => {
      usePivotStore.getState().openPopout(signIn, SIGN_IN);
      const map = globeMap(() => ({ lng: 4.9, lat: 52.4 }));
      render(<PivotWindowsLayer map={map} context={emptyContext} />);
      expect(handlerFor(map, "move")).toBeTypeOf("function");
      expect(handlerFor(map, "render")).toBeUndefined();
    });

    it("redraws a tied window on the library's projectiontransition alone, with no move", () => {
      const projection = { type: "globe" };
      const map = Object.assign(globeMap(() => ({ lng: -175, lat: -52 })), { getProjection: () => projection });
      usePivotStore.getState().openPopout(signIn, SIGN_IN);
      const { container } = render(<PivotWindowsLayer map={map} context={emptyContext} />);
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      const onFlip = handlerFor(map, "projectiontransition");
      expect(onFlip).toBeTypeOf("function");
      projection.type = "mercator";
      act(() => onFlip?.());
      expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    });

    it("removes its projectiontransition listener on unmount", () => {
      usePivotStore.getState().openPopout(signIn, SIGN_IN);
      const map = globeMap(() => ({ lng: 4.9, lat: 52.4 }));
      const { unmount } = render(<PivotWindowsLayer map={map} context={emptyContext} />);
      const onFlip = handlerFor(map, "projectiontransition");
      unmount();
      expect(map.off).toHaveBeenCalledWith("projectiontransition", onFlip);
    });
  });

  it("a focused popout whose pin rotates behind the globe hands focus back to its opener", async () => {
    let center = { lng: 4.9, lat: 52.4 }; // Amsterdam faces the camera
    const map = globeMap(() => center);
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    const id = usePivotStore.getState().openPopout(signIn, SIGN_IN)!;
    popoutOpened(id, opener);
    const { container, rerender } = render(<PivotWindowsLayer map={map} context={emptyContext} />);
    expect(document.activeElement).toBe(container.querySelector('[role="dialog"]'));
    center = { lng: -175, lat: -52 };
    rerender(<PivotWindowsLayer map={map} context={{ ...emptyContext }} />);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
    opener.remove();
  });

  it("draws no frame for a node-anchored window while there is no map, and still draws a screen-anchored one", () => {
    const popoutId = usePivotStore.getState().openPopout(signIn, SIGN_IN)!;
    onScreen({ ...signIn, id: "si-0629" });
    const ws = usePivotStore.getState().windows;
    expect(ws.find((w) => w.id === popoutId)?.anchor.type).toBe("node");
    expect(ws.filter((w) => w.anchor.type === "screen")).toHaveLength(1);

    const { container, rerender } = render(
      <PivotWindowsLayer map={null} context={emptyContext} />
    );
    // Only the one on the screen has a position; the one tied to its place would fall back
    // to the top left corner without a map.
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    // The store keeps the window, so it comes back when a map does.
    expect(usePivotStore.getState().windows).toHaveLength(2);

    rerender(
      <PivotWindowsLayer
        map={globeMap(() => ({ lng: 4.9, lat: 52.4 }))}
        context={emptyContext}
      />
    );
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(2);
  });

  it("measures a new popout's free area: left of the Inspector, above the bottom stack", () => {
    const inspector = document.createElement("aside");
    inspector.setAttribute("aria-label", "Inspector");
    vi.spyOn(inspector, "getBoundingClientRect").mockReturnValue({ left: 700 } as DOMRect);
    document.body.appendChild(inspector);
    document.documentElement.style.setProperty("--bottom-stack-h", "172px");
    try {
      render(<PivotWindowsLayer map={globeMap(() => ({ lng: 0, lat: 0 }), { x: 300, y: 200 })} context={emptyContext} />);
      const room = usePivotStore.getState().pinRoom!;
      expect(room({ lng: 0, lat: 0 })).toEqual({ pinX: 300, pinY: 200, right: 700, bottom: window.innerHeight - 172, seen: true });
      inspector.remove();
      expect(room({ lng: 0, lat: 0 }).right).toBe(window.innerWidth);
    } finally {
      inspector.remove();
      document.documentElement.style.removeProperty("--bottom-stack-h");
    }
  });

  it("a pin out of sight is reported as such, and its window is placed for the middle of the view", () => {
    const middle = { lng: 0, lat: 0 };
    const at = (x: number, y: number) => ({
      ...globeMap(() => middle),
      project: (p: [number, number]) => (p[0] === 0 && p[1] === 0 ? { x: 500, y: 300 } : { x, y }),
    }) as unknown as maplibregl.Map;
    const roomOf = (map: maplibregl.Map, lng: number) => {
      const { unmount } = render(<PivotWindowsLayer map={map} context={emptyContext} />);
      const { pinX, pinY, seen } = usePivotStore.getState().pinRoom!({ lng, lat: 10 });
      unmount();
      return { pinX, pinY, seen };
    };
    expect(roomOf(at(640, 200), 170)).toEqual({ pinX: 500, pinY: 300, seen: false }); // behind the globe
    expect(roomOf(at(-40, 200), 30)).toEqual({ pinX: 500, pinY: 300, seen: false }); // left of the screen
    expect(roomOf(at(640, window.innerHeight + 5), 30)).toEqual({ pinX: 500, pinY: 300, seen: false }); // under its foot
    expect(roomOf(at(640, 200), 30)).toEqual({ pinX: 640, pinY: 200, seen: true });
  });
});

describe("PivotWindowsLayer - the pin of a section's window", () => {
  const held = () => usePivotStore.getState().windows[0];
  const press = (c: HTMLElement, name: string) => fireEvent.click(c.querySelector(`button[aria-label="${name}"]`)!);
  beforeEach(() => useNavigation.setState({ panTarget: null }));

  it("let go, the window stays where it is; pinned again it stays there too, beside its place", () => {
    usePivotStore.getState().openPopout(signIn, SIGN_IN); // 32 px right of its place and 17 above it
    const { container } = render(<PivotWindowsLayer map={globeMap(() => ({ lng: 4.9, lat: 52.4 }))} context={emptyContext} />);
    expect(container.querySelectorAll("line")).toHaveLength(1);
    press(container, "Unpin the window");
    expect(held().anchor).toEqual({ type: "screen", x: 132, y: 83 });
    expect(container.querySelectorAll("line")).toHaveLength(0);
    act(() => usePivotStore.getState().updatePosition(held().id, 300, 240));
    press(container, "Pin the window to its place");
    expect(held().anchor).toEqual({ type: "node", lngLat: signIn.coords, offset: { dx: 200, dy: 140 } });
    expect(useNavigation.getState().panTarget).toBeNull();
  });

  it("pinned again while its place is out of sight, it turns the map there and keeps its spot beside the place's arrival", () => {
    const middle = { lng: -175, lat: -52 }; // the far side of the globe from Amsterdam
    const map = {
      ...globeMap(() => middle),
      project: ([lng]: [number, number]) => (lng === middle.lng ? { x: 500, y: 300 } : { x: 100, y: 100 }),
    } as unknown as maplibregl.Map;
    onScreen(signIn);
    const { container } = render(<PivotWindowsLayer map={map} context={emptyContext} />);
    press(container, "Pin the window to its place");
    expect(useNavigation.getState().panTarget).toEqual(signIn.coords);
    expect(held().anchor).toEqual({ type: "node", lngLat: signIn.coords, offset: { dx: 40 - 500, dy: 40 - 300 } });
  });
});

describe("PivotWindowsLayer - the record's own window", () => {
  const REC = { kind: "stop", id: "rec-1" };
  const recordContext: PivotContext = { ...emptyContext, entities: [RECORD] };
  const hereMap = () => globeMap(() => ({ lng: -95.37, lat: 29.76 }));
  const dialog = (c: HTMLElement) => c.querySelector<HTMLElement>('[role="dialog"]')!;

  beforeEach(() => {
    useMarksStore.getState().clear();
    useSchema.setState({ nodes: [] });
  });

  it("draws the window for a record with a place, tethered by a dashed line in the record kind's colour", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: RECORD.coords, pinned: false });
    const { container } = render(<PivotWindowsLayer map={hereMap()} context={recordContext} />);
    expect(dialog(container).getAttribute("aria-label")).toBe(WINDOW_TITLE("rec-1"));
    const lines = container.querySelectorAll("line");
    expect(lines).toHaveLength(1);
    expect(lines[0].getAttribute("stroke-dasharray")).toBe("4 3");
    expect(lines[0].getAttribute("stroke-width")).toBe("1.5");
    expect(lines[0].getAttribute("stroke-opacity")).toBe("0.55");
    expect(lines[0].getAttribute("stroke")).toBe(paletteForKind("stop").hex);
  });

  it("a record window with no place is held on the screen and draws no tether", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: false, at: { x: 90, y: 90 } });
    const { container } = render(<PivotWindowsLayer map={hereMap()} context={recordContext} />);
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(container.querySelectorAll("line")).toHaveLength(0);
    expect(dialog(container).style.left).toBe("90px");
  });

  it("hides with its point behind the globe, and keeps the window in the store", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: RECORD.coords, pinned: false });
    const { container } = render(<PivotWindowsLayer map={globeMap(() => ({ lng: 84, lat: -30 }))} context={recordContext} />);
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    expect(container.querySelectorAll("line")).toHaveLength(0);
    expect(usePivotStore.getState().windows).toHaveLength(1);
  });

  it("a record the data does not hold still draws its window", () => {
    usePivotStore.getState().openRecord({ kind: "stop", id: "rec-404" }, { lngLat: null, pinned: false, at: { x: 40, y: 40 } });
    const { container } = render(<PivotWindowsLayer map={null} context={recordContext} />);
    expect(dialog(container).textContent).toContain("This record is not in the data.");
  });

  it("dims while the record's time is after the playhead, and not at or before it", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: false, at: { x: 90, y: 90 } });
    usePlayhead.setState({ playhead: NOTE_TIME - 1 });
    const { container } = render(<PivotWindowsLayer map={null} context={recordContext} />);
    expect(dialog(container).hasAttribute("data-later")).toBe(true);
    act(() => usePlayhead.setState({ playhead: NOTE_TIME }));
    expect(dialog(container).hasAttribute("data-later")).toBe(false);
    act(() => usePlayhead.setState({ playhead: NOTE_TIME + 1 }));
    expect(dialog(container).hasAttribute("data-later")).toBe(false);
  });

  it("a record with no time never dims", () => {
    const untimed = { ...RECORD, timestamp: 0 };
    usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: false, at: { x: 90, y: 90 } });
    usePlayhead.setState({ playhead: 1 });
    const { container } = render(<PivotWindowsLayer map={null} context={{ ...emptyContext, entities: [untimed] }} />);
    expect(dialog(container).hasAttribute("data-later")).toBe(false);
  });

  it("keeps every record window's pin equal to its node's, whatever changed the node", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: false, at: { x: 90, y: 90 } });
    render(<PivotWindowsLayer map={null} context={recordContext} />);
    const pinned = () => usePivotStore.getState().windows.flatMap((w) => (w.kind === "record" ? [w.pinned] : []))[0];
    expect(pinned()).toBe(false);
    act(() => useMarksStore.setState({ scenario: "card-fraud", nodes: [makeNode({ pinned: true })] }));
    expect(pinned()).toBe(true);
    act(() => useMarksStore.setState({ nodes: [makeNode({ pinned: false })] }));
    expect(pinned()).toBe(false);
    act(() => useMarksStore.setState({ nodes: [makeNode({ pinned: true })] }));
    expect(pinned()).toBe(true);
    act(() => useMarksStore.setState({ nodes: [] }));
    expect(pinned()).toBe(false);
  });

  it("a pinned record's window is not replaced by another record's, and an unpinned one is", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: false, at: { x: 90, y: 90 } });
    render(<PivotWindowsLayer map={null} context={recordContext} />);
    act(() => useMarksStore.setState({ scenario: "card-fraud", nodes: [makeNode({ pinned: true })] }));
    const ids = () => usePivotStore.getState().windows.map((w) => w.kind === "record" && w.record.id);
    const another = (id: string) => act(() => void usePivotStore.getState().openRecord({ kind: "stop", id }, { lngLat: null, pinned: false }));
    another("rec-2");
    expect(ids()).toEqual(["rec-1", "rec-2"]);
    act(() => useMarksStore.setState({ nodes: [] }));
    another("rec-3");
    expect(ids()).toEqual(["rec-3"]);
  });

  it("takes focus once when asked, and its close hands focus back to the opener and leaves the record's node alone", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    const id = usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: false, at: { x: 90, y: 90 } });
    popoutOpened(id, opener);
    const { container } = render(<PivotWindowsLayer map={null} context={recordContext} />);
    expect(document.activeElement).toBe(dialog(container));
    act(() => useMarksStore.setState({ scenario: "card-fraud", nodes: [makeNode({ disposition: "pass" })] }));
    const held = useMarksStore.getState().nodes;
    fireEvent.click(container.querySelector('button[aria-label="Close window"]')!);
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(document.activeElement).toBe(opener);
    expect(useMarksStore.getState().nodes).toBe(held);
    expect(held[0].disposition).toBe("pass");
    opener.remove();
  });

  it("draws the record window beside a popout in one render, each with its own tether", () => {
    usePivotStore.getState().openRecord(REC, { lngLat: RECORD.coords, pinned: true });
    usePivotStore.getState().openPopout(signIn, SIGN_IN);
    const { container } = render(<PivotWindowsLayer map={hereMap()} context={recordContext} />);
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(2);
    expect(container.querySelectorAll("line")).toHaveLength(2);
    expect(usePivotStore.getState().windows).toHaveLength(2);
  });
});
