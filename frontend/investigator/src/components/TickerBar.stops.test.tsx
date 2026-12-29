/**
 * The strip's third count: the stops of the path that is shown. The number follows the selected stop while the
 * clock stands on it and the path's own order otherwise, so the arrows also walk a path that goes back in time.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TickerBar } from "./TickerBar";
import { usePathSession } from "./paths/path-session";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import { makePath } from "../lib/notes/test-fixtures";
import type { ScenarioNode } from "../lib/scenarios";
import { buildTickerStream } from "../lib/ticker-stream";
import { verdictNode } from "../lib/verdict-fixtures";
import { useDataPaths } from "../store/data-paths";
import { useLayers } from "../store/layers";
import { useMarksStore } from "../store/marks";
import { useNavigation } from "../store/navigation";
import { usePivotData } from "../store/pivot-data";
import { usePlayhead } from "../store/playhead";
import { useSchema } from "../store/schema";
import { useSelection } from "../store/selection";
import { useSolo } from "../store/solo";
import type { Transaction } from "../types";

const authNode: ScenarioNode = {
  kind: "auth", label: "Authorization", palette: "#00e5ff", source: "sql",
  coords: { lat: "merchant_lat", lng: "merchant_lng" }, timestamp: "timestamp",
  primary: "${merchant_name}", secondary: "${mcc}",
};
const fraudNode: ScenarioNode = { ...authNode, kind: "fraud", label: "Fraud" };

const T = (hm: string) => `2026-06-09T${hm.length === 5 ? `${hm}:00` : hm}-05:00`;
const MS = (hm: string) => Date.parse(T(hm));
const tx = (id: string, hm: string, lat: number, fraud = false): Transaction =>
  ({
    id, timestamp: T(hm), merchant_name: `Shop ${id}`, mcc: "5411", merchant_country: "US",
    merchant_lat: lat, merchant_lng: -95, amount: 10, is_fraud: fraud,
  }) as unknown as Transaction;
/** Six stops at six hours, the fourth of them of the other kind a swipe can be. */
const TXS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"].map((hm, i) => tx(`t${i + 1}`, hm, 10 * (i + 1), i === 3));
const rows = (list: Transaction[]) => list as unknown as Record<string, unknown>[];
const ITEMS = buildTickerStream(
  { auth: rows(TXS.filter((t) => !t.is_fraud)), fraud: rows(TXS.filter((t) => t.is_fraud)) },
  [authNode, fraudNode],
);
const ref = (id: string, kind = "auth") => ({ kind, id });
const SIX = TXS.map((t) => ref(t.id));

const setPath = (stops = SIX) => act(() => useMarksStore.setState({ paths: [makePath({ name: "Pump to Lekki", stops })] }));
const at = (hm: string) => act(() => usePlayhead.setState({ playhead: MS(hm) }));
const flat = (id: string) => (screen.queryByTestId(id)?.textContent ?? "").replace(/\s+/g, " ");
const stops = () => flat("count-stops");
const light = () => fireEvent.click(screen.getByTestId("count-stops"));
const next = () => fireEvent.click(screen.getByRole("button", { name: /^Next / }));
const previous = () => fireEvent.click(screen.getByRole("button", { name: /^Previous / }));
const line = () => flat("ticker-event");
const clock = () => usePlayhead.getState().playhead;
const nav = () => useNavigation.getState();
const strip = (c: HTMLElement) => c.querySelector(".ticker") as HTMLElement;
/** The strip's parts in the order of the page, which is the order the Tab key takes. */
const order = (c: HTMLElement) =>
  [...strip(c).querySelectorAll('button, [data-testid="ticker-event"], .now-label')].map(
    (e) => e.getAttribute("data-testid") ?? e.getAttribute("aria-label") ?? "status",
  );
/** The step that was asked for landed: the record is selected, the clock is on it, the line speaks of it, the zoom is left alone. */
function landed(id: string, hm: string, name: string) {
  expect(nav().pulseEntityId).toBe(id);
  expect(useSelection.getState().selected).not.toBeNull();
  expect(clock()).toBe(MS(hm));
  expect(line()).toContain(name);
  expect(nav().zoomTarget).toBeNull();
}

beforeEach(() => {
  useSchema.setState({ nodes: [authNode, fraudNode, verdictNode] });
  usePivotData.setState({ transactions: TXS, logins: [], accountEvents: [], transfers: [], entities: [] });
  usePlayhead.setState({ playhead: MS("13:30"), minTime: MS("08:00"), maxTime: MS("14:00"), isPlaying: false });
  useNavigation.setState({ panTarget: null, zoomTarget: null, pulseEntityId: null, pulseToken: 0 });
  useSelection.setState({ selected: null });
  useLayers.setState({ hiddenKinds: [], hiddenValues: {} });
  useSolo.setState({ solo: null });
  useMarksStore.setState({ nodes: [], paths: [] });
  useDataPaths.setState({ paths: [], all: [] });
  usePathSession.setState({ draft: null, hidden: [], shown: null, picked: null });
});

const decide = () =>
  usePivotData.setState({
    entities: [
      manifestRowToEntity(verdictNode, {
        id: "d1", state: "FAIL", finding: "ATO", memo: "note of d1", acct: "a1", worked: "t1", when: T("09:30"), y: 1, x: -90,
      }),
    ],
  });

describe("without a path, and with one", () => {
  it("the strip has no third count, and is the same markup after a path came and went", () => {
    for (const decisions of [false, true]) {
      if (decisions) decide();
      const { container, unmount } = render(<TickerBar items={ITEMS} />);
      const before = container.innerHTML;
      expect(screen.queryByTestId("count-stops")).toBeNull();
      expect(screen.queryByRole("group") !== null).toBe(decisions);
      setPath();
      expect(stops()).toBe("Stop 6 of 6");
      act(() => useMarksStore.setState({ paths: [] }));
      expect(container.innerHTML).toBe(before);
      unmount();
    }
  });

  it("a story with decisions gets the three counts in the order Event, Decision, Stop", () => {
    decide();
    setPath();
    render(<TickerBar items={ITEMS} />);
    expect([...screen.getByRole("group").children].map((e) => e.getAttribute("data-testid"))).toEqual(["count-events", "count-decisions", "count-stops"]);
    expect(flat("count-decisions")).toBe("Verdict 1 of 1");
    expect(stops()).toBe("Stop 6 of 6");
  });

  it("a story without decisions gets the pair Event and Stop, and the event count stands once", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(strip(container).textContent).toContain("Event 6 of 6");
    setPath();
    expect([...screen.getByRole("group").children].map((e) => e.getAttribute("data-testid"))).toEqual(["count-events", "count-stops"]);
    expect(strip(container).textContent?.match(/6 of 6/g)).toHaveLength(2);
  });
});

describe("with the stops lit", () => {
  it("lights the third count, names the arrows after it, moves nothing, and keeps one row", () => {
    decide();
    setPath();
    at("13:30");
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(screen.getByTestId("count-stops")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("count-stops").getAttribute("data-tip")).toMatch(/^Stops\n.*stops of the path/);
    light();
    expect(screen.getByTestId("count-stops")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("count-events")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("count-decisions")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Previous stop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next stop" })).toBeInTheDocument();
    expect(clock()).toBe(MS("13:30"));
    expect(nav().pulseToken).toBe(0);
    expect(strip(container).className.split(" ")).toContain("h-9");
  });

  it("the Tab order is the order that is seen", () => {
    setPath();
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    expect(order(container)).toEqual(["Previous stop", "count-events", "count-stops", "Next stop", "ticker-event", "status"]);
  });

  it("the arrows walk from stop to stop down to the first and back to the last", () => {
    setPath();
    render(<TickerBar items={ITEMS} />);
    light();
    const hours = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"];
    for (let n = 5; n >= 1; n--) {
      previous();
      landed(`t${n}`, hours[n - 1], `Shop t${n}`);
      expect(stops()).toBe(`Stop ${n} of 6`);
      expect(nav().panTarget).toEqual({ lat: 10 * n, lng: -95 });
    }
    previous();
    expect(clock()).toBe(MS("08:00"));
    expect(nav().pulseToken).toBe(5);
    expect(screen.getByRole("button", { name: "Previous stop" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Next stop" })).not.toHaveAttribute("aria-disabled");
    for (let n = 2; n <= 6; n++) {
      next();
      landed(`t${n}`, hours[n - 1], `Shop t${n}`);
      expect(stops()).toBe(`Stop ${n} of 6`);
    }
    next();
    expect(nav().pulseToken).toBe(10);
  });

  it("between the third and the fourth stop with nothing selected the number is 3, and Next goes to 4", () => {
    setPath();
    render(<TickerBar items={ITEMS} />);
    light();
    at("10:30");
    expect(stops()).toBe("Stop 3 of 6");
    expect(line()).toContain("Shop t3");
    next();
    landed("t4", "11:00", "Shop t4");
    expect(stops()).toBe("Stop 4 of 6");
  });

  it("walks a path that goes back in time, both ways, to every stop", () => {
    // In the order of the path: 12:00, 09:00, 13:00, 08:00.
    setPath([ref("t5"), ref("t2"), ref("t6"), ref("t1")]);
    at("12:00");
    render(<TickerBar items={ITEMS} />);
    light();
    // The last stop in the path's order that has happened, not the latest in time.
    expect(stops()).toBe("Stop 4 of 4");
    for (const [id, hm] of [["t6", "13:00"], ["t2", "09:00"], ["t5", "12:00"]]) {
      previous();
      landed(id, hm, `Shop ${id}`);
    }
    expect(stops()).toBe("Stop 1 of 4");
    for (const [id, hm] of [["t2", "09:00"], ["t6", "13:00"], ["t1", "08:00"]]) {
      next();
      landed(id, hm, `Shop ${id}`);
    }
    expect(stops()).toBe("Stop 4 of 4");
  });

  it("passes over a stop that is not in the data or has no time, and counts both", () => {
    usePivotData.setState({ entities: [manifestRowToEntity({ ...authNode, kind: "timeless", timestamp: undefined }, { id: "x1" })] });
    useSchema.setState({ nodes: [authNode, fraudNode] });
    setPath([ref("t1"), ref("gone"), ref("x1", "timeless"), ref("t4")]);
    render(<TickerBar items={ITEMS} />);
    light();
    expect(stops()).toBe("Stop 4 of 4");
    previous();
    landed("t1", "08:00", "Shop t1");
    expect(stops()).toBe("Stop 1 of 4");
    next();
    landed("t4", "11:00", "Shop t4");
    expect(stops()).toBe("Stop 4 of 4");
  });

  it("takes the selected stop over another at the same moment, a swipe selected as fraud included", () => {
    usePivotData.setState({ transactions: [tx("a", "09:00", 1, true), tx("b", "09:00", 2)] });
    setPath([ref("a"), ref("b")]);
    at("09:00");
    render(<TickerBar items={ITEMS} />);
    light();
    expect(stops()).toBe("Stop 2 of 2");
    previous();
    expect(nav().pulseEntityId).toBe("a");
    expect(stops()).toBe("Stop 1 of 2");
    expect(line()).toContain("Shop a");
    at("09:30");
    expect(stops()).toBe("Stop 2 of 2");
  });

  it("a press on the line goes to the stop and does not come closer", () => {
    setPath();
    render(<TickerBar items={ITEMS} />);
    light();
    fireEvent.click(screen.getByTestId("ticker-event"));
    landed("t6", "13:00", "Shop t6");
    expect(nav().panTarget).toEqual({ lat: 60, lng: -95 });
  });

  it("before the first stop the line is the events', and before the first event the strip stays", () => {
    setPath([ref("t3"), ref("t4")]);
    at("09:00");
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    expect(stops()).toBe("Stop 0 of 2");
    expect(line()).toContain("Shop t2");
    previous();
    expect(nav().pulseToken).toBe(0);
    at("07:00");
    expect(strip(container)).not.toBeNull();
    expect(screen.queryByTestId("ticker-event")).toBeNull();
    expect(stops()).toBe("Stop 0 of 2");
    next();
    landed("t3", "10:00", "Shop t3");
  });

  it.each([
    ["removed", () => useMarksStore.setState({ paths: [] })],
    ["switched off", () => usePathSession.setState({ hidden: [makePath().id] })],
  ])("when the path is %s the arrows walk the events again", (_how, go) => {
    setPath([ref("t1"), ref("t3")]);
    render(<TickerBar items={ITEMS} />);
    light();
    act(() => void go());
    expect(screen.queryByTestId("count-stops")).toBeNull();
    expect(screen.getByRole("button", { name: "Previous event" })).toBeInTheDocument();
    previous();
    expect(nav().pulseEntityId).toBe("t5");
  });
});

describe("with a picked path", () => {
  const ofData = { ...makePath({ id: "data:auth:pump", seq: 0, name: "pump", stops: [ref("t2"), ref("t3"), ref("t5")] }), kind: "auth", countries: [], miles: 0 };
  const pickData = () => {
    useLayers.setState({ pathKinds: { auth: true } });
    useDataPaths.setState({ paths: [ofData], all: [ofData] });
    act(() => usePathSession.getState().pick(ofData.id));
  };

  it("a path of the data gives Stop N of N, ahead of the path the list would show", () => {
    setPath();
    render(<TickerBar items={ITEMS} />);
    pickData();
    expect(stops()).toBe("Stop 3 of 3");
    previous();
    landed("t3", "10:00", "Shop t3");
    expect(stops()).toBe("Stop 2 of 3");
  });

  it("keeps the strip before the first event, so the path can be walked from there", () => {
    at("07:00");
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(strip(container)).toBeNull();
    pickData();
    expect(strip(container)).not.toBeNull();
    expect(stops()).toBe("Stop 0 of 3");
    // No stop has been reached, so there is none before this one to go to.
    previous();
    expect(nav().pulseToken).toBe(0);
    next();
    expect(nav().pulseEntityId).toBe("t2");
    expect(stops()).toBe("Stop 1 of 3");
    expect(line()).toContain("Shop t2");
  });

  it("lights its own count, and the count from before is lit again when the path is let go", () => {
    render(<TickerBar items={ITEMS} />);
    expect(screen.queryByTestId("count-stops")).toBeNull();
    pickData();
    expect(screen.getByTestId("count-stops")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("count-events"));
    expect(screen.getByTestId("count-events")).toHaveAttribute("aria-pressed", "true");
    act(() => usePathSession.getState().pick(null));
    pickData();
    expect(screen.getByTestId("count-stops")).toHaveAttribute("aria-pressed", "true");
  });
});

/** Six records of one story of its own: five within 17 seconds, then a day of usage with no place, which draws as a bar. */
describe("stops of a story's own kinds, seconds apart and one without a place", () => {
  const seenNode: ScenarioNode = {
    kind: "seen", label: "Network seen", palette: "#7c4dff", source: "sql",
    coords: { lat: "lat", lng: "lng" }, timestamp: "timestamp", primary: "${network}",
  };
  const dayNode: ScenarioNode = {
    kind: "day", label: "Daily requests", palette: "#00bfa5", source: "sql",
    timestamp: "timestamp", primary: "${requests} requests", magnitude: "requests",
  };
  const times = ["12:00:00", "12:00:04", "12:00:07", "12:00:12", "12:00:17"];
  const seen = times.map((hm, i) => ({ id: `n${i + 1}`, timestamp: T(hm), network: `net ${i + 1}`, lat: i + 1, lng: 2 }));
  const day = { id: "d1", timestamp: T("13:00"), requests: 41 };

  it("reaches every one of them, speaks of the right one, and leaves the globe for the one without a place", () => {
    useSchema.setState({ nodes: [seenNode, dayNode] });
    usePivotData.setState({
      transactions: [],
      entities: [...seen.map((r) => manifestRowToEntity(seenNode, r)), manifestRowToEntity(dayNode, day)],
    });
    setPath([...seen.map((r) => ref(r.id, "seen")), ref("d1", "day")]);
    render(<TickerBar items={buildTickerStream({ seen }, [seenNode])} />);
    light();
    expect(stops()).toBe("Stop 6 of 6");
    expect(line()).toContain("Daily requests");
    expect(line()).toContain("41 requests");
    for (let n = 5; n >= 1; n--) {
      previous();
      landed(`n${n}`, times[n - 1], `net ${n}`);
      expect(stops()).toBe(`Stop ${n} of 6`);
    }
    for (let n = 2; n <= 5; n++) {
      next();
      landed(`n${n}`, times[n - 1], `net ${n}`);
    }
    useNavigation.setState({ panTarget: null });
    next();
    landed("d1", "13:00", "41 requests");
    expect(nav().panTarget).toBeNull();
    expect(stops()).toBe("Stop 6 of 6");
  });
});
