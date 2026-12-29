/**
 * The row of circles over the chart by day. It draws the stops of one path at their times on the bar's own projector,
 * over the real stores. happy-dom lays nothing out, so the row's width is given; that the circles stand over their
 * days, and the bar's height, are checked in a real browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { DayStops } from "./DayStops";
import { CustomPathTimeline } from "../paths/CustomPathTimeline";
import { usePathSession } from "../paths/path-session";
import { manifestRowToEntity } from "../../lib/adapters/manifest-row";
import { recordNode } from "../../lib/verdict-fixtures";
import { makePath } from "../../lib/notes/test-fixtures";
import { makeProjector } from "../../lib/timeline-projector";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useMatches } from "../../store/matches";
import { useMarksStore } from "../../store/marks";
import { useNavigation } from "../../store/navigation";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";

const live = vi.hoisted(() => ({ words: 0 }));
vi.mock("../paths/plate-words", async (orig) => {
  const real = await orig<typeof import("../paths/plate-words")>();
  return {
    ...real,
    plateWords: (...a: Parameters<typeof real.plateWords>) => {
      live.words += 1;
      return real.plateWords(...a);
    },
  };
});

const T0 = Date.parse("2026-05-21T14:00:00Z");
const HOUR = 3_600_000;
const SPAN = 10 * HOUR;
// Stops 1 to 8. Stops 1 to 6 stand within minutes of each other when `close` rows are used.
const row = (n: number, hours: number) => ({ id: `e${n}`, acct: `a${n}`, gadget: "g", when: new Date(T0 + hours * HOUR).toISOString(), y: 29.7, x: -95.4 });
const entities = (hours: number[]) => hours.map((h, i) => manifestRowToEntity(recordNode, row(i + 1, h)));
const ref = (n: number) => ({ kind: "login_like", id: `e${n}` });
const path = (ns: number[], c = "a", seq = 1) => makePath({ id: `path-${c.repeat(32)}`, seq, name: `Path ${seq}`, stops: ns.map(ref) });
const project = makeProjector(T0, T0 + SPAN);
let tall = true;

function seed(hours: number[], ns = hours.map((_, i) => i + 1)) {
  usePivotData.setState({ entities: entities(hours), transactions: [], logins: [], accountEvents: [], transfers: [] });
  useMarksStore.setState({ scenario: "card-fraud", paths: [path(ns)], nodes: [] });
}

beforeEach(() => {
  tall = true;
  live.words = 0;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("min-height") ? tall : false;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  useSchema.setState({ nodes: [recordNode] });
  usePathSession.setState({ draft: null, hidden: [], chosen: null, shown: null, pointed: null, picked: null });
  useDataPaths.setState({ paths: [], all: [] });
  useMatches.setState({ active: null });
  usePlayhead.setState({ playhead: T0 + SPAN, minTime: T0, maxTime: T0 + SPAN, windowMin: T0, windowMax: T0 + SPAN });
  useLayers.setState({ hiddenKinds: [], hiddenValues: {} });
  useSelection.setState({ selected: null });
  useTagMenu.setState({ req: null });
  useNavigation.setState({ navigate: vi.fn(), panTo: vi.fn() });
});
afterEach(() => {
  vi.unstubAllGlobals();
  useMarksStore.setState({ scenario: null, paths: [] });
  usePivotData.setState({ entities: [] });
  document.body.innerHTML = "";
});

const draw = (width = 1000) => render(<DayStops project={project} width={width} />);
const host = (c: HTMLElement) => c.querySelector("[data-day-stops]") as HTMLElement | null;
const buttons = (c: HTMLElement) => [...c.querySelectorAll("[data-day-stops] button")] as HTMLButtonElement[];
/** The middle of a button along the row, from its own style. */
const middle = (b: HTMLElement) => Number.parseFloat(b.style.left) + Number.parseFloat(b.style.width) / 2;
const navigate = () => useNavigation.getState().navigate as unknown as ReturnType<typeof vi.fn>;
const tabbable = (c: HTMLElement) => buttons(c).filter((b) => b.tabIndex === 0);
const clockAt = () => usePlayhead.getState().playhead;

describe("DayStops: where the row stands", () => {
  it("is drawn in a tall window while a path is shown, and nowhere else", () => {
    seed([1, 5]);
    expect(host(draw().container)).not.toBeNull();
    document.body.innerHTML = "";
    tall = false;
    expect(host(draw().container)).toBeNull();
    document.body.innerHTML = "";
    tall = true;
    useMarksStore.setState({ paths: [] });
    expect(host(draw().container)).toBeNull();
  });

  it("keeps its 22 px with no stop in the window and before it is measured", () => {
    seed([1, 5]);
    usePlayhead.setState({ windowMin: T0 + 6 * HOUR });
    const { container } = render(<DayStops project={makeProjector(T0 + 6 * HOUR, T0 + SPAN)} width={1000} />);
    expect(host(container)!.className).toContain("h-[22px]");
    // Over the chart that follows it: the signs hang below the row, and the bars would cover them.
    expect(host(container)).toHaveClass("z-10");
    expect(buttons(container)).toHaveLength(0);
    document.body.innerHTML = "";
    const unmeasured = render(<DayStops project={project} />);
    expect(host(unmeasured.container)!.className).toContain("h-[22px]");
  });

  it("sets each circle over its time, and leaves out a stop outside the window", () => {
    seed([1, 5, 12]);
    const { container } = draw();
    expect(buttons(container).map((b) => b.textContent)).toEqual(["1", "2"]);
    expect(buttons(container).map(middle)).toEqual([100, 500]);
    expect(buttons(container).map((b) => (b.firstElementChild as HTMLElement).getAttribute("data-stop-disc"))).toEqual(["day", "day"]);
  });

  it("gives the button of a single stop 26 px, the circle and the space beside it", () => {
    seed([1, 5]);
    expect(buttons(draw().container).map((b) => b.style.width)).toEqual(["26px", "26px"]);
  });

  it("shows the path the list shows, else the one being drawn", () => {
    seed([1, 3, 5, 7]);
    useMarksStore.setState({ paths: [path([1, 2], "a", 1), path([3, 4], "b", 2)] });
    const { container } = draw();
    expect(buttons(container).map(middle)).toEqual([100, 300]);
    act(() => usePathSession.getState().show(`path-${"b".repeat(32)}`));
    expect(buttons(container).map(middle)).toEqual([500, 700]);
    act(() => {
      usePathSession.getState().start("Path 3");
      usePathSession.getState().addStop(ref(4));
    });
    expect(buttons(container).map(middle)).toEqual([700]);
  });

  it("makes one plate of six that touch, with the pill's words", () => {
    seed([5, 5.01, 5.02, 5.03, 5.04, 5.05, 9]);
    const { container } = draw();
    expect(buttons(container).map((b) => b.textContent)).toEqual(["1 to 6", "7"]);
    expect((buttons(container)[0].firstElementChild as HTMLElement).getAttribute("data-stop-plate")).toBe("day");
  });

  it("draws a stop the playhead has not reached hollow and dashed", () => {
    seed([1, 5]);
    usePlayhead.setState({ playhead: T0 + 2 * HOUR });
    const { container } = draw();
    expect([...container.querySelectorAll("[data-stop-disc]")].map((d) => d.hasAttribute("data-later"))).toEqual([false, true]);
  });

  it("is drawn again only when a stop is passed", () => {
    seed([1, 5]);
    usePlayhead.setState({ playhead: T0 + 2 * HOUR });
    draw();
    const built = live.words;
    for (const h of [2.5, 3, 4.9]) act(() => usePlayhead.setState({ playhead: T0 + h * HOUR }));
    expect(live.words).toBe(built);
    act(() => usePlayhead.setState({ playhead: T0 + 6 * HOUR }));
    expect(live.words).toBeGreaterThan(built);
  });
});

describe("DayStops: presses and words", () => {
  it("goes to the stop on a press and turns the globe without coming closer, a plate to its first stop", () => {
    seed([5, 5.01, 5.02, 5.03, 5.04, 5.05, 9]);
    const { container } = draw();
    fireEvent.click(buttons(container)[0], { detail: 1 });
    expect(navigate().mock.calls[0][0]).toMatchObject({ entity: { id: "e1" } });
    expect(navigate().mock.calls[0][1]).toEqual({ pan: false });
    expect(useNavigation.getState().panTo).toHaveBeenCalled();
    fireEvent.click(buttons(container)[1], { detail: 1 });
    expect(navigate().mock.calls[1][0]).toMatchObject({ entity: { id: "e7" } });
  });

  it("asks for the menu on a right press, with the record, on a plate with all of them", () => {
    seed([5, 5.01, 5.02, 5.03, 5.04, 5.05, 9]);
    const { container } = draw();
    fireEvent.contextMenu(buttons(container)[1], { clientX: 3, clientY: 4 });
    expect(useTagMenu.getState().req).toMatchObject({ records: [ref(7)], door: "tick" });
    fireEvent.contextMenu(buttons(container)[0]);
    expect(useTagMenu.getState().req?.records).toEqual([1, 2, 3, 4, 5, 6].map(ref));
  });

  it("says the words of the stop on hovering, and points at it and lets go", () => {
    seed([1, 5]);
    const { container } = draw();
    const [first] = buttons(container);
    expect(first.getAttribute("data-tip")!.split("\n").slice(0, 2)).toEqual(["Stop 1 of 2, Path 1", "Login-like: e1"]);
    expect(first.getAttribute("aria-label")).toBe("Stop 1 of 2, Path 1. Login-like: e1");
    fireEvent.pointerEnter(first);
    expect(usePathSession.getState().pointed).toBe("login_like:e1");
    expect(container.querySelector("[data-stop-disc][data-on]")?.textContent).toBe("1");
    fireEvent.pointerLeave(first);
    expect(usePathSession.getState().pointed).toBeNull();
  });
});

describe("DayStops: the keyboard", () => {
  it("is one Tab stop, with the arrows along the stops in the order of time and Home and End to the ends", () => {
    // Stop 2 is the earliest: the arrows go by time, not by number.
    seed([5, 1, 9]);
    const { container } = draw();
    expect(tabbable(container).map((b) => b.textContent)).toEqual(["2"]);
    tabbable(container)[0].focus();
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press("ArrowRight");
    expect(document.activeElement?.textContent).toBe("1");
    press("End");
    expect(document.activeElement?.textContent).toBe("3");
    press("ArrowRight");
    expect(document.activeElement?.textContent).toBe("3");
    press("Home");
    expect(document.activeElement?.textContent).toBe("2");
    expect(tabbable(container)).toHaveLength(1);
  });

  it("goes along the stops inside a plate too, words the one it is at, and Enter goes there", () => {
    seed([5, 5.01, 5.02, 5.03, 5.04, 5.05]);
    const { container } = draw();
    const [plate] = buttons(container);
    plate.focus();
    fireEvent.keyDown(plate, { key: "ArrowRight" });
    fireEvent.keyDown(plate, { key: "ArrowRight" });
    expect(document.activeElement).toBe(plate);
    expect(plate.getAttribute("aria-label")).toBe("Stop 3 of 6, Path 1. Login-like: e3");
    fireEvent.click(plate, { detail: 0 });
    expect(navigate().mock.calls[0][0]).toMatchObject({ entity: { id: "e3" } });
    // A pointer means the plate, and goes to its first stop.
    fireEvent.click(plate, { detail: 1 });
    expect(navigate().mock.calls[1][0]).toMatchObject({ entity: { id: "e1" } });
  });

  it("keeps the arrows to itself, so that no other hears them and the clock stands", () => {
    seed([1, 5]);
    const outside = vi.fn();
    const { container } = render(
      <div onKeyDown={outside}>
        <DayStops project={project} width={1000} />
      </div>,
    );
    const at = clockAt();
    for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) expect(fireEvent.keyDown(buttons(container)[0], { key }), key).toBe(false);
    expect(outside).not.toHaveBeenCalled();
    expect(clockAt()).toBe(at);
    fireEvent.keyDown(buttons(container)[0], { key: "a" });
    expect(outside).toHaveBeenCalledTimes(1);
  });
});

describe("the track under the row", () => {
  const onTrack = () =>
    render(<CustomPathTimeline windowMin={T0} span={SPAN} lanes={{ login_like: 50 }} kindFor={(k) => k} ticks={[]} trackPx={{ width: 1000, height: 32 }} />).container;

  it("shows neither line nor circles of the path in the row, and keeps those of the other paths", () => {
    seed([1, 3, 5, 7]);
    useMarksStore.setState({ paths: [path([1, 2], "a", 1), path([3, 4], "b", 2)] });
    const c = onTrack();
    expect([...c.querySelectorAll("button[data-path-plate]")].map((b) => b.getAttribute("data-path-plate"))).toEqual([`path-${"b".repeat(32)}|1`, `path-${"b".repeat(32)}|2`]);
    expect([...c.querySelectorAll("line[data-path-line]")].map((l) => l.getAttribute("data-path-line"))).toEqual([`path-${"b".repeat(32)}`]);
    expect(c.querySelector('[data-path-casing="path-' + "a".repeat(32) + '"]')).toBeNull();
  });

  it("keeps the path on the track in a low window", () => {
    seed([1, 5]);
    tall = false;
    expect(onTrack().querySelectorAll("button[data-path-plate]")).toHaveLength(2);
  });
});

/** A path of the data over these records, picked as a press on its row picks it. */
function pickDataPath(ns: number[]) {
  const id = "data:login_like:g";
  const data = { ...makePath({ id, seq: 0, name: "g", stops: ns.map(ref) }), kind: "login_like", countries: [], miles: 0 };
  useLayers.setState({ pathKinds: { login_like: true } });
  useDataPaths.setState({ paths: [data], all: [data] });
  act(() => usePathSession.getState().pick(id));
}
const matching = () => act(() => useMatches.setState({ active: { mode: "rule", decisionId: "d" } }));

describe("DayStops: a picked path of the data", () => {
  it("draws the circles of the picked path, not those of the saved path the list would show", () => {
    seed([1, 3, 5, 7], [1, 2]);
    const { container } = draw();
    pickDataPath([3, 4]);
    expect(buttons(container).map(middle)).toEqual([500, 700]);
    expect(host(container)!.getAttribute("aria-label")).toContain("g");
  });

  it("leaves that path off the track, and keeps the saved path on it", () => {
    seed([1, 3, 5, 7], [1, 2]);
    pickDataPath([3, 4]);
    const { container } = render(<CustomPathTimeline windowMin={T0} span={SPAN} lanes={{ login_like: 50 }} kindFor={(k) => k} ticks={[]} />);
    expect([...container.querySelectorAll("[data-path-line]")].map((l) => l.getAttribute("data-path-line"))).toEqual([`path-${"a".repeat(32)}`]);
  });
});

describe("DayStops: while Matches is open", () => {
  it("leaves the circles out and keeps the row's room, so the bar keeps its height", () => {
    seed([1, 5]);
    const { container } = draw();
    matching();
    expect(buttons(container)).toHaveLength(0);
    expect(host(container)).toBeNull();
    expect(container.querySelector("[data-day-stops-room]")).toHaveClass("h-[22px]");
    act(() => useMatches.setState({ active: null }));
    expect(buttons(container)).toHaveLength(2);
  });

  it("keeps the circles of a path that is being drawn", () => {
    seed([1, 5]);
    matching();
    act(() => {
      usePathSession.getState().start("Path 2");
      usePathSession.getState().addStop(ref(2));
    });
    expect(buttons(draw().container).map(middle)).toEqual([500]);
  });

  it("draws no saved path on the track, and still draws the draft", () => {
    tall = false;
    seed([1, 3, 5, 7], [1, 2]);
    act(() => {
      usePathSession.getState().start("Path 2");
      usePathSession.getState().addStop(ref(3));
      usePathSession.getState().addStop(ref(4));
    });
    matching();
    const { container } = render(<CustomPathTimeline windowMin={T0} span={SPAN} lanes={{ login_like: 50 }} kindFor={(k) => k} ticks={[]} />);
    expect([...container.querySelectorAll("[data-path-line]")].map((l) => l.getAttribute("data-path-line"))).toEqual(["draft"]);
  });
});
