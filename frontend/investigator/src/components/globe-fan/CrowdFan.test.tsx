/**
 * The fan over records that lie on one another: a button for each, in the record's colour, in time order clockwise
 * from the top, with a leg to the place. A press goes to the record and the fan stays. Which press asks for it is
 * lib/globe/globe-press.test.ts's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CrowdFan } from "./CrowdFan";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD } from "../notes/test-support";
import type { Decision } from "../../lib/decisions";
import type { ScenarioNode } from "../../lib/scenarios";
import { moment } from "../../lib/time-words";
import { LIST_NAME } from "../../lib/tooltip-words/tag-menu";
import { useClockForm } from "../../store/clock-form";
import { useCrowdFan } from "../../store/crowd-fan";
import { useDecisionData } from "../../store/decision-data";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useTagMenu } from "../../store/tag-menu";

const lit = vi.hoisted(() => ({ keys: null as ReadonlySet<string> | null }));
vi.mock("../../store/lit", () => ({ useLitKeys: () => lit.keys }));

const STOP_NODE = { kind: "stop", label: "Stop", palette: "#123456", source: "stops" } as ScenarioNode;
/** Stops s-1 to s-8, a minute apart. */
const ENTITIES = Array.from({ length: 8 }, (_, i) => ({
  ...RECORD,
  id: `s-${i + 1}`,
  timestamp: NOTE_TIME + i * 60_000,
  displayMetadata: { ...RECORD.displayMetadata, primaryLabel: `Shop ${i + 1}` },
}));
const lookup = lookupFromContext({ ...CONTEXT, entities: ENTITIES });
const PLAY = NOTE_TIME + 3_600_000;
const ref = (id: string) => ({ kind: "stop", id });
const lngLat = { lng: -95.37, lat: 29.76 };

/** A map 800 by 600 whose place on the screen, and whether it is behind the globe, the test sets. */
function mockMap() {
  const state = { at: { x: 400, y: 300 }, behind: false };
  const canvas = document.createElement("canvas");
  canvas.setAttribute("tabindex", "0");
  const container = document.createElement("div");
  container.appendChild(canvas);
  container.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  document.body.appendChild(container);
  const live = new Set<() => void>();
  const sources = new Set(["ml-generic"]);
  /** The dots that give way, each as "<source> <id>". */
  const fanned = new Set<string>();
  const map = {
    getSource: (id: string) => (sources.has(id) ? {} : undefined),
    setFeatureState: (d: { source: string; id: string }, s: { fanned: boolean }) => void (s.fanned && fanned.add(`${d.source} ${d.id}`)),
    removeFeatureState: (d: { source: string; id: string }, key: string) => {
      if (!sources.has(d.source)) throw new Error(`no source ${d.source}`);
      if (key === "fanned") fanned.delete(`${d.source} ${d.id}`);
    },
    on: (_type: string, fn: () => void) => void live.add(fn),
    off: (_type: string, fn: () => void) => void live.delete(fn),
    project: () => state.at,
    getContainer: () => container,
    getCanvas: () => canvas,
    transform: { isLocationOccluded: () => state.behind },
  };
  const move = () => act(() => live.forEach((fn) => fn()));
  return { map: map as never, state, move, canvas, container, live, sources, fanned };
}

const open = (...ids: string[]) => act(() => useCrowdFan.getState().open({ records: ids.map(ref), lngLat }));
const fan = () => screen.getByRole("toolbar", { name: LIST_NAME });
const dots = () => within(fan()).getAllByRole("button");
const names = () => dots().map((d) => d.getAttribute("aria-label"));
const colour = (d: HTMLElement) => d.querySelector<HTMLElement>("[data-fan-dot]")!.style.backgroundColor;
/** The box round the ring, on the screen. */
const ring = (d: HTMLElement) => {
  const { left, top, width, height } = d.closest<HTMLElement>("[data-tip-beside]")!.style;
  return { left: parseFloat(left), top: parseFloat(top), right: parseFloat(left) + parseFloat(width), bottom: parseFloat(top) + parseFloat(height) };
};
const spot = (d: HTMLElement) => ({ x: ring(d).left + parseFloat(d.style.left) + 12, y: ring(d).top + parseFloat(d.style.top) + 12 });

let g: ReturnType<typeof mockMap>;
const mount = () => render(<CrowdFan map={g.map} lookup={lookup} />);

beforeEach(() => {
  g = mockMap();
  lit.keys = null;
  useCrowdFan.setState({ req: null });
  useTagMenu.setState({ req: null, seq: 0 });
  useSchema.setState({ nodes: [STOP_NODE] });
  usePivotData.setState({ entities: ENTITIES });
  useDecisionData.setState({ all: [] });
  usePlayhead.setState({ playhead: PLAY });
  useClockForm.setState({ h24: false });
});
afterEach(() => {
  cleanup();
  g.container.remove();
});

describe("CrowdFan", () => {
  it("draws nothing until it is asked, then a button and a leg for each record, the earliest at the top", () => {
    mount();
    expect(screen.queryByRole("toolbar")).toBeNull();
    open("s-2", "s-1");
    expect(names()).toEqual(["Shop 1", "Shop 2"]);
    expect(fan().querySelectorAll("line")).toHaveLength(2);
    const [first, second] = dots().map(spot);
    expect(first).toEqual({ x: 400, y: 266 });
    expect(second.x).toBeCloseTo(400);
    expect(second.y).toBeCloseTo(334);
    for (const d of dots()) expect(parseInt(d.style.width, 10)).toBeLessThanOrEqual(26);
    // Its own kind's colour, as the map draws it, and no word beside it.
    expect(colour(dots()[0])).toBe("#123456");
    expect(fan().textContent).toBe("");
  });

  it("says each record's name, kind and time on hover", () => {
    mount();
    open("s-1", "s-2");
    expect(dots()[0].getAttribute("data-tip")).toBe(["Shop 1", "Stop", moment(NOTE_TIME)].join("\n"));
    // It stands beside this box, which holds every button whole, so it covers none of them.
    for (const d of dots()) {
      const { x, y } = spot(d);
      expect(x - 12).toBeGreaterThanOrEqual(ring(d).left);
      expect(y - 12).toBeGreaterThanOrEqual(ring(d).top);
      expect(x + 12).toBeLessThanOrEqual(ring(d).right);
      expect(y + 12).toBeLessThanOrEqual(ring(d).bottom);
    }
  });

  it("hides the dots it stands for while it is open", () => {
    mount();
    open("s-1", "s-2");
    expect([...g.fanned]).toEqual(["ml-generic s-1", "ml-generic s-2"]);
    open("s-2", "s-3");
    expect([...g.fanned].sort()).toEqual(["ml-generic s-2", "ml-generic s-3"]);
    act(() => useCrowdFan.getState().close());
    expect([...g.fanned]).toEqual([]);
  });

  it("asks nothing of a source that a change of theme has taken away", () => {
    mount();
    open("s-1", "s-2");
    g.sources.clear();
    expect(() => act(() => useCrowdFan.getState().close())).not.toThrow();
  });

  it("holds eight", () => {
    mount();
    open(...ENTITIES.map((e) => e.id));
    expect(dots()).toHaveLength(8);
    expect(spot(dots()[0]).y).toBeLessThan(Math.min(...dots().slice(1).map((d) => spot(d).y)));
  });

  it("with one record left to it, opens that record and draws nothing; with none, just closes", () => {
    mount();
    open("s-3", "gone");
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(useCrowdFan.getState().req).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(NOTE_TIME + 120_000);
    open("gone", "lost");
    expect(useCrowdFan.getState().req).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(NOTE_TIME + 120_000);
  });

  it("a press moves the clock and the fan keeps its records, the later ones grey and still pressable", () => {
    mount();
    open("s-1", "s-2", "s-3");
    fireEvent.click(dots()[1]);
    expect(usePlayhead.getState().playhead).toBe(NOTE_TIME + 60_000);
    expect(names()).toEqual(["Shop 1", "Shop 2", "Shop 3"]);
    expect(dots().map(colour)).toEqual(["#123456", "#123456", "var(--unlit)"]);
    fireEvent.click(dots()[2]);
    expect(usePlayhead.getState().playhead).toBe(NOTE_TIME + 120_000);
  });

  it("draws a record that is held against in red and says so, once it is reached; grey wins over red", () => {
    useDecisionData.setState({ all: [{ id: "d", triggerEntityIds: ["s-2", "s-3"] } as unknown as Decision] });
    usePlayhead.setState({ playhead: NOTE_TIME + 60_000 });
    mount();
    open("s-1", "s-2", "s-3");
    expect(dots().map(colour)).toEqual(["#123456", "var(--alarm)", "var(--unlit)"]);
    expect(names()).toEqual(["Shop 1", "in red, Shop 2", "Shop 3"]);
    act(() => usePlayhead.setState({ playhead: PLAY }));
    expect(dots().map(colour)).toEqual(["#123456", "var(--alarm)", "var(--alarm)"]);
    lit.keys = new Set(["stop:s-1", "stop:s-3"]);
    g.move();
    expect(dots().map(colour)).toEqual(["#123456", "var(--unlit)", "var(--alarm)"]);
  });

  it("follows its place as the globe moves, and closes when the place goes behind it", () => {
    mount();
    open("s-1", "s-2");
    g.state.at = { x: 500, y: 200 };
    g.move();
    expect(spot(dots()[0])).toEqual({ x: 500, y: 166 });
    expect(fan().querySelector("line")!.getAttribute("x1")).toBe("500");
    g.state.behind = true;
    g.move();
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(useCrowdFan.getState().req).toBeNull();
  });

  it("moves inward at the edge of the map, its legs still ending at the place", () => {
    g.state.at = { x: 798, y: 2 };
    mount();
    open("s-1", "s-2");
    for (const d of dots().map(spot)) {
      expect(d.x + 12).toBeLessThanOrEqual(800);
      expect(d.y - 12).toBeGreaterThanOrEqual(0);
    }
    for (const l of fan().querySelectorAll("line")) expect([l.getAttribute("x1"), l.getAttribute("y1")]).toEqual(["798", "2"]);
  });

  it("takes the focus on its first button, goes round with the arrows, and Escape hands the focus to the map", () => {
    mount();
    open("s-1", "s-2", "s-3");
    expect(document.activeElement).toBe(dots()[0]);
    expect(dots().map((d) => d.tabIndex)).toEqual([0, -1, -1]);
    fireEvent.keyDown(dots()[0], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(dots()[2]);
    fireEvent.keyDown(dots()[2], { key: "ArrowDown" });
    expect(document.activeElement).toBe(dots()[0]);
    fireEvent.keyDown(dots()[0], { key: "ArrowRight" });
    expect(dots().map((d) => d.tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(document.activeElement).toBe(g.canvas);
  });

  it("another fan takes its place, with the focus on its first button", () => {
    mount();
    open("s-1", "s-2");
    fireEvent.keyDown(dots()[0], { key: "ArrowRight" });
    open("s-4", "s-5");
    expect(names()).toEqual(["Shop 4", "Shop 5"]);
    expect(document.activeElement).toBe(dots()[0]);
  });

  it("closes on a press elsewhere, not on one of its own or of the globe, which the globe answers itself", () => {
    mount();
    open("s-1", "s-2");
    fireEvent.pointerDown(dots()[0]);
    fireEvent.pointerDown(g.canvas);
    expect(fan()).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("a right press on a button opens that record's menu, which then takes Escape for itself", () => {
    mount();
    open("s-1", "s-2");
    fireEvent.contextMenu(dots()[1], { clientX: 5, clientY: 6 });
    expect(useTagMenu.getState().req).toMatchObject({ records: [ref("s-2")], door: "globe", at: { x: 5, y: 6 } });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(fan()).toBeInTheDocument();
  });

  it("takes its listeners off the map when it closes", () => {
    mount();
    open("s-1", "s-2");
    expect(g.live.size).toBeGreaterThan(0);
    act(() => useCrowdFan.getState().close());
    expect(g.live.size).toBe(0);
  });
});
