/**
 * The strip while Matches is open: "Match N of M" stands in the place of Event, the arrows walk the
 * matches in time order, and the line is built from the record itself, so a record that is no step of
 * the events (a day of usage, a row of another card) has a line and a step.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TickerBar } from "./TickerBar";
import { usePathSession } from "./paths/path-session";
import { useTerminalRows } from "./match/terminal-rows";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import { makePath } from "../lib/notes/test-fixtures";
import type { Decision } from "../lib/decisions";
import type { ScenarioNode } from "../lib/scenarios";
import { buildTickerStream } from "../lib/ticker-stream";
import { verdictNode } from "../lib/verdict-fixtures";
import { useDataPaths } from "../store/data-paths";
import { useDecisionData } from "../store/decision-data";
import { useLayers } from "../store/layers";
import { useMarksStore } from "../store/marks";
import { useMatches } from "../store/matches";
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
const seenNode: ScenarioNode = {
  kind: "seen", label: "Network seen", palette: "#7c4dff", source: "sql",
  coords: { lat: "lat", lng: "lng" }, timestamp: "timestamp", primary: "${network}", pivotable: ["network"],
};
const dayNode: ScenarioNode = {
  kind: "day", label: "Daily requests", palette: "#00bfa5", source: "sql",
  timestamp: "timestamp", primary: "${requests} requests", magnitude: "requests", pivotable: ["network"],
};

const T = (hm: string) => `2026-06-09T${hm}:00-05:00`;
const MS = (hm: string) => Date.parse(T(hm));
const tx = (id: string, hm: string, mcc: string, lat: number): Transaction =>
  ({
    id, timestamp: T(hm), merchant_name: `Shop ${id}`, mcc, merchant_country: "US", terminal_id: "T-1",
    merchant_lat: lat, merchant_lng: -95, amount: 10, is_fraud: false,
  }) as unknown as Transaction;
// Three of the matches stand at one time.
const TXS = [tx("t1", "08:00", "5411", 10), tx("t2", "11:40", "6011", 20), tx("t3", "11:40", "6011", 20), tx("t4", "11:40", "6011", 20), tx("t5", "13:00", "5411", 30)];
const ITEMS = buildTickerStream({ auth: TXS as unknown as Record<string, unknown>[] }, [authNode]);

const at = (hm: string) => act(() => usePlayhead.setState({ playhead: MS(hm) }));
const open = (field = "mcc", value = "6011") => act(() => useMatches.getState().open(field, value));
const close = () => act(() => useMatches.getState().close());
const flat = (id: string) => (screen.queryByTestId(id)?.textContent ?? "").replace(/\s+/g, " ");
const matches = () => flat("count-matches");
const line = () => flat("ticker-event");
const next = () => fireEvent.click(screen.getByRole("button", { name: /^Next / }));
const previous = () => fireEvent.click(screen.getByRole("button", { name: /^Previous / }));
const nav = () => useNavigation.getState();
const clock = () => usePlayhead.getState().playhead;
const strip = (c: HTMLElement) => c.querySelector(".ticker") as HTMLElement;
const counts = () => [...screen.getByRole("group").children].map((e) => e.getAttribute("data-testid"));

beforeEach(() => {
  useMatches.setState({ active: null });
  useSchema.setState({ nodes: [authNode, fraudNode, verdictNode], matchNouns: null });
  usePivotData.setState({ transactions: TXS, logins: [], accountEvents: [], transfers: [], entities: [] });
  usePlayhead.setState({ playhead: MS("13:30"), minTime: MS("08:00"), maxTime: MS("14:00"), isPlaying: false });
  useNavigation.setState({ panTarget: null, zoomTarget: null, pulseEntityId: null, pulseToken: 0 });
  useSelection.setState({ selected: null });
  useLayers.setState({ hiddenKinds: [], hiddenValues: {} });
  useSolo.setState({ solo: null });
  useDataPaths.setState({ paths: [], all: [] });
  useTerminalRows.setState({ rows: {}, status: { "T-1": "ok" } });
  useMarksStore.setState({ nodes: [], paths: [] });
  usePathSession.setState({ draft: null, hidden: [], shown: null, picked: null });
});
afterEach(() => {
  useMatches.setState({ active: null });
  useMarksStore.setState({ paths: [] });
});

const decide = () =>
  usePivotData.setState({
    entities: [
      manifestRowToEntity(verdictNode, {
        id: "d1", state: "FAIL", finding: "ATO", memo: "note of d1", acct: "a1", worked: "t1", when: T("09:30"), y: 1, x: -90,
      }),
    ],
  });

describe("the Match count", () => {
  it("stands in the place of Event, beside Decision", () => {
    decide();
    render(<TickerBar items={ITEMS} />);
    open();
    expect(counts()).toEqual(["count-matches", "count-decisions"]);
    expect(matches()).toBe("Match 3 of 3");
    expect(screen.queryByTestId("count-events")).toBeNull();
    expect(screen.getByTestId("count-matches")).toHaveAttribute("aria-pressed", "true");
    close();
    expect(counts()).toEqual(["count-events", "count-decisions"]);
  });

  it("without decisions is still a count with its hover words, and the number stands once", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    open();
    expect(counts()).toEqual(["count-matches"]);
    expect(screen.getByTestId("count-matches").getAttribute("data-tip")).toMatch(/^Matches\n.*through the matches/);
    expect(strip(container).textContent?.match(/ of /g)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Previous match" })).not.toHaveAttribute("aria-disabled");
    // The clock stands on the last of the three.
    expect(screen.getByRole("button", { name: "Next match" })).toHaveAttribute("aria-disabled", "true");
  });

  it("is what the arrows walk as soon as Matches opens, also after Decision was lit", () => {
    decide();
    render(<TickerBar items={ITEMS} />);
    fireEvent.click(screen.getByTestId("count-decisions"));
    open();
    expect(screen.getByTestId("count-matches")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Next match" })).toBeInTheDocument();
  });

  it("stands at the record in the Inspector when Matches opens, and the arrows go on from it", () => {
    render(<TickerBar items={ITEMS} />);
    act(() => useSelection.getState().selectTransaction(TXS[2]));
    open();
    expect(matches()).toMatch(/2 of 3$/);
    expect(line()).toContain("Shop t3");
    next();
    expect(useSelection.getState().selected).toMatchObject({ tx: { id: "t4" } });
    expect(matches()).toMatch(/3 of 3$/);
  });

  it("takes the arrows back from Decision at a press", () => {
    decide();
    render(<TickerBar items={ITEMS} />);
    open();
    fireEvent.click(screen.getByTestId("count-decisions"));
    fireEvent.click(screen.getByTestId("count-matches"));
    expect(screen.getByRole("button", { name: "Next match" })).toBeInTheDocument();
  });

  it("leaves no Stop while Matches is open, and gives it back after", () => {
    useMarksStore.setState({ paths: [makePath({ stops: [{ kind: "auth", id: "t1" }, { kind: "auth", id: "t5" }] })] });
    render(<TickerBar items={ITEMS} />);
    expect(screen.getByTestId("count-stops")).toBeInTheDocument();
    open();
    expect(screen.queryByTestId("count-stops")).toBeNull();
    close();
    expect(screen.getByTestId("count-stops")).toBeInTheDocument();
  });
});

describe("the strip while a rule or a tag is open", () => {
  it("counts a rule's events as events, and the arrows walk them", () => {
    useDecisionData.setState({ all: [{ id: "d-1", triggerEntityIds: ["t2", "t5"] } as unknown as Decision] });
    render(<TickerBar items={ITEMS} />);
    act(() => useMatches.getState().openRule("d-1"));
    expect(matches()).toBe("Event 2 of 2");
    expect(screen.queryByTestId("count-events")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Previous event" }));
    expect(nav().pulseEntityId).toBe("t2");
    expect(matches()).toBe("Event 1 of 2");
  });

  it("keeps its own counts, its line and its arrows over a tag's list", () => {
    decide();
    render(<TickerBar items={ITEMS} />);
    const before = [counts(), line(), flat("count-events")];
    act(() => useMatches.getState().openTag(["d1", "t1"]));
    expect([counts(), line(), flat("count-events")]).toEqual(before);
    previous();
    expect(nav().pulseEntityId).toBe("t4");
  });
});

describe("the arrows over the matches", () => {
  it("walk three matches at one time forward and back without a skip, and come no closer", () => {
    render(<TickerBar items={ITEMS} />);
    open();
    for (const [id, n] of [["t3", 2], ["t2", 1]] as const) {
      previous();
      expect(nav().pulseEntityId).toBe(id);
      expect(clock()).toBe(MS("11:40"));
      expect(matches()).toBe(`Match ${n} of 3`);
      expect(line()).toContain(`Shop ${id}`);
    }
    previous();
    expect(nav().pulseToken).toBe(2);
    for (const [id, n] of [["t3", 2], ["t4", 3]] as const) {
      next();
      expect(nav().pulseEntityId).toBe(id);
      expect(matches()).toBe(`Match ${n} of 3`);
    }
    next();
    expect(nav().pulseToken).toBe(4);
    expect(nav().panTarget).toEqual({ lat: 20, lng: -95 });
    expect(nav().zoomTarget).toBeNull();
  });

  it("before the first match the count is 0, no record is spoken of, and Next goes to the first", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    at("09:00");
    open();
    expect(matches()).toBe("Match 0 of 3");
    expect(screen.queryByTestId("ticker-event")).toBeNull();
    previous();
    expect(nav().pulseToken).toBe(0);
    at("07:00");
    expect(strip(container)).not.toBeNull();
    next();
    expect(nav().pulseEntityId).toBe("t2");
    expect(matches()).toBe("Match 1 of 3");
  });

  it("keeps the strip when a match opens before the first event", () => {
    at("07:00");
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(strip(container)).toBeNull();
    open();
    expect(strip(container)).not.toBeNull();
    expect(matches()).toBe("Match 0 of 3");
  });

  it("give a record of usage, which is no step of the events, a line and a step", () => {
    useSchema.setState({ nodes: [seenNode, dayNode] });
    usePivotData.setState({
      transactions: [],
      entities: [
        manifestRowToEntity(seenNode, { id: "n1", timestamp: T("12:00"), network: "net-1", lat: 1, lng: 2 }),
        manifestRowToEntity(dayNode, { id: "d1", timestamp: T("13:00"), network: "net-1", requests: 41 }),
      ],
    });
    render(<TickerBar items={[]} />);
    open("network", "net-1");
    expect(matches()).toBe("Match 2 of 2");
    expect(line()).toContain("Daily requests");
    expect(line()).toContain("41 requests");
    previous();
    expect(nav().pulseEntityId).toBe("n1");
    expect(line()).toContain("Network seen");
    useNavigation.setState({ panTarget: null });
    next();
    expect(nav().pulseEntityId).toBe("d1");
    expect(nav().panTarget).toBeNull();
  });

  it("give a record without a time, which sorts first, a line and no time", () => {
    const keyNode: ScenarioNode = { kind: "key", label: "Key or seat", palette: "#b388ff", source: "sql", primary: "${network}", pivotable: ["network"] };
    useSchema.setState({ nodes: [keyNode, seenNode] });
    usePivotData.setState({
      transactions: [],
      entities: [
        manifestRowToEntity(keyNode, { id: "k1", network: "net-1" }),
        manifestRowToEntity(seenNode, { id: "n1", timestamp: T("12:00"), network: "net-1", lat: 1, lng: 2 }),
      ],
    });
    render(<TickerBar items={[]} />);
    open("network", "net-1");
    previous();
    expect(matches()).toBe("Match 1 of 2");
    expect(line()).toContain("Key or seat");
    expect(line()).toContain("net-1");
    expect(line()).not.toMatch(/1969|1970|Dec 31|Jan 1|[0-9]:[0-9]/);
    // No empty place is kept for the time either: the record's words follow its kind.
    expect(screen.getByTestId("ticker-event").children[1]).toHaveTextContent("net-1");
  });

  it("step through a row of another card at a shared terminal", () => {
    useTerminalRows.setState({ rows: { "T-1": [tx("x9", "13:10", "5411", 40)] }, status: { "T-1": "ok" } });
    render(<TickerBar items={ITEMS} />);
    open("terminal_id", "T-1");
    at("13:05");
    expect(matches()).toBe("Match 5 of 6");
    next();
    expect(nav().pulseEntityId).toBe("x9");
    expect(clock()).toBe(MS("13:10"));
    expect(matches()).toBe("Match 6 of 6");
    expect(line()).toContain("Shop x9");
  });

  it("a press on the line goes to the match", () => {
    render(<TickerBar items={ITEMS} />);
    open();
    fireEvent.click(screen.getByTestId("ticker-event"));
    expect(nav().pulseEntityId).toBe("t4");
    expect(clock()).toBe(MS("11:40"));
    expect(nav().zoomTarget).toBeNull();
  });
});
