/**
 * The strip's second list: the arrows walk the decisions of the case. The clock is the only state:
 * the current decision is the last one the playhead has passed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TickerBar } from "./TickerBar";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import type { Entity } from "../lib/entity";
import { buildTickerStream } from "../lib/ticker-stream";
import { verdictNode } from "../lib/verdict-fixtures";
import type { ScenarioNode } from "../lib/scenarios";
import { useLayers } from "../store/layers";
import { useNavigation } from "../store/navigation";
import { usePivotData } from "../store/pivot-data";
import { usePlayhead } from "../store/playhead";
import { useSchema } from "../store/schema";
import { useSelection } from "../store/selection";
import { useSolo } from "../store/solo";
import { useStripCount } from "../store/strip-count";
import type { Transaction } from "../types";

const authNode: ScenarioNode = {
  kind: "auth", label: "Authorization", palette: "#00e5ff", source: "sql",
  coords: { lat: "merchant_lat", lng: "merchant_lng" }, timestamp: "timestamp",
  primary: "${merchant_name}", secondary: "${mcc}",
};

const T = (hm: string) => `2026-06-09T${hm}:00-05:00`;
const MS = (hm: string) => Date.parse(T(hm));
const tx = (id: string, hm: string, lat: number): Transaction =>
  ({
    id, timestamp: T(hm), merchant_name: `Shop ${id}`, mcc: "5411", merchant_country: "US",
    merchant_lat: lat, merchant_lng: -95, amount: 10, is_fraud: false,
  }) as unknown as Transaction;
const TXS = [tx("t1", "08:00", 10), tx("t2", "10:00", 20), tx("t3", "12:00", 30)];
const ITEMS = buildTickerStream({ auth: TXS as unknown as Record<string, unknown>[] }, [authNode]);

/** A decision at `hm` on one event. Its place is not the record's, so a test can tell the two apart. */
const dec = (id: string, hm: string, worked: string, lat: number): Entity =>
  manifestRowToEntity(verdictNode, {
    id, state: "FAIL", finding: "ATO", memo: `note of ${id}`, acct: "a1", worked, when: T(hm), y: lat, x: -90,
  });
const THREE = [dec("d1", "09:00", "t1", 11), dec("d2", "11:00", "t2", 21), dec("d3", "13:00", "t3", 31)];
const PAIR = [THREE[0], dec("d2a", "11:00", "t1", 22), dec("d2b", "11:00", "t2", 23), THREE[2]];

const at = (hm: string) => act(() => usePlayhead.setState({ playhead: MS(hm) }));
const flat = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ");
const events = () => flat(screen.getByTestId("count-events"));
const decisions = () => flat(screen.getByTestId("count-decisions"));
const light = () => fireEvent.click(screen.getByTestId("count-decisions"));
const next = () => fireEvent.click(screen.getByRole("button", { name: /^Next / }));
const previous = () => fireEvent.click(screen.getByRole("button", { name: /^Previous / }));
/** The note that is seen: the hidden entries only hold the strip's height. */
const note = (c: HTMLElement) =>
  [...c.querySelectorAll("[data-note]")].find((e) => !e.closest("[aria-hidden]"))?.textContent ?? null;
const region = (c: HTMLElement) => c.querySelector("[aria-live='polite']") as HTMLElement;
const clock = () => usePlayhead.getState().playhead;
/** Which arrows have nothing that way: they look and say so. */
const ended = () => [/^Previous /, /^Next /].map((name) => screen.getByRole("button", { name }).getAttribute("aria-disabled") === "true");
const nav = () => useNavigation.getState();
const strip = (c: HTMLElement) => c.querySelector(".ticker") as HTMLElement;

beforeEach(() => {
  useSchema.setState({ nodes: [authNode, verdictNode] });
  usePivotData.setState({ transactions: TXS, logins: [], accountEvents: [], transfers: [], entities: THREE });
  usePlayhead.setState({ playhead: MS("10:30"), minTime: MS("08:00"), maxTime: MS("14:00"), isPlaying: false });
  useNavigation.setState({ panTarget: null, zoomTarget: null, pulseEntityId: null, pulseToken: 0 });
  useSelection.setState({ selected: null });
  useLayers.setState({ hiddenKinds: [], hiddenValues: {} });
  useSolo.setState({ solo: null });
  useStripCount.setState({ list: "events", under: null });
});

describe("TickerBar with the events lit", () => {
  it("shows one event, with the two counts between the arrows", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(screen.getByTestId("ticker-event")).toHaveTextContent("Shop t2");
    expect(screen.getByRole("button", { name: "Previous event" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next event" })).toBeInTheDocument();
    expect(strip(container).className.split(" ")).toContain("h-9");
    expect(screen.getByRole("group", { name: "What the arrows step through" })).toBeInTheDocument();
    expect(events()).toBe("Event 2 of 3");
    expect(decisions()).toBe("Verdict 1 of 3");
    expect(screen.getByTestId("count-events")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("count-decisions")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("count-events").getAttribute("data-tip")).toMatch(/^Events\n/);
    expect(screen.getByTestId("count-decisions").getAttribute("data-tip")).toMatch(/^Decisions\n/);
  });

  it("holds no tag, before and after the decisions were lit", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(container.querySelector("[data-verdict-capsule]")).toBeNull();
    light();
    expect(container.querySelector("[data-verdict-capsule]")).not.toBeNull();
    fireEvent.click(screen.getByTestId("count-events"));
    expect(container.querySelector("[data-verdict-capsule]")).toBeNull();
    expect(screen.getByTestId("ticker-event")).toBeInTheDocument();
  });
});

describe("an arrow with nothing that way", () => {
  it("says so and looks so, over the events and over the decisions", () => {
    render(<TickerBar items={ITEMS} />);
    expect(ended()).toEqual([false, false]);
    at("08:00");
    expect(ended()).toEqual([true, false]);
    at("12:00");
    expect(ended()).toEqual([false, true]);
    expect(screen.getByRole("button", { name: "Next event" }).querySelector("svg")!.classList.contains("opacity-40")).toBe(true);
    light();
    expect(ended()).toEqual([false, false]);
    at("08:30");
    expect(ended()).toEqual([true, false]);
    at("09:00");
    expect(ended()).toEqual([true, false]);
    at("13:00");
    expect(ended()).toEqual([false, true]);
  });
});

describe("where the counts stand", () => {
  /** The strip's parts in their order in the page, which is the order the Tab key takes. */
  const parts = (c: HTMLElement) =>
    [...strip(c).querySelectorAll('[aria-label^="Previous"], [aria-label^="Next"], [role="group"], [data-testid="ticker-event"], .now-label')].map(
      (e) => (e.getAttribute("role") === "group" ? "counts" : (e.getAttribute("aria-label")?.split(" ")[0] ?? (e.classList.contains("now-label") ? "status" : "line"))),
    );

  it("between the two arrows, with the status last", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(parts(container)).toEqual(["Previous", "counts", "Next", "line", "status"]);
  });

  it("a count of one figure keeps the room of two, so nothing beside it moves", () => {
    const many = Array.from({ length: 12 }, (_, i) => tx(`m${i}`, `09:${10 + i}`, 10));
    render(<TickerBar items={buildTickerStream({ auth: many as unknown as Record<string, unknown>[] }, [authNode])} />);
    at("09:18");
    expect(screen.getByTestId("count-events").textContent).toContain("\u20079 of 12");
    at("09:19");
    expect(screen.getByTestId("count-events").textContent).toContain(" 10 of 12");
  });
});

describe("TickerBar with the decisions lit", () => {
  it("moves no clock and no globe when it is lit, and shows the last decision passed", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    expect(clock()).toBe(MS("10:30"));
    expect(nav().pulseToken).toBe(0);
    expect(nav().panTarget).toBeNull();
    expect(note(container)).toBe("note of d1");
    expect(screen.queryByTestId("ticker-event")).toBeNull();
    expect(screen.getByTestId("count-decisions")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Previous decision" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next decision" })).toBeInTheDocument();
    expect(strip(container).className.split(" ")).toContain("min-h-9");
    expect(strip(container).className.split(" ")).not.toContain("h-9");
  });

  it("a step sets the clock to the decision, selects its record and turns the globe to its place", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    next();
    expect(clock()).toBe(MS("11:00"));
    expect(nav().pulseEntityId).toBe("t2");
    expect(useSelection.getState().selected).not.toBeNull();
    expect(nav().panTarget).toEqual({ lat: 21, lng: -90 });
    expect(nav().zoomTarget).toBeNull();
    expect(note(container)).toBe("note of d2");
    expect(decisions()).toBe("Verdict 2 of 3");
    previous();
    expect(clock()).toBe(MS("09:00"));
    expect(nav().panTarget).toEqual({ lat: 11, lng: -90 });
  });

  it("a press on the line is a press on the record, and the clock stays on the decision", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    fireEvent.click(region(container).querySelector("button") as HTMLElement);
    expect(clock()).toBe(MS("09:00"));
    expect(nav().pulseEntityId).toBe("t1");
    expect(nav().panTarget).toEqual({ lat: 10, lng: -95 });
    expect(nav().zoomTarget).toBe(12);
  });

  it("the arrows do nothing at either end", () => {
    render(<TickerBar items={ITEMS} />);
    light();
    at("09:30");
    previous();
    expect(clock()).toBe(MS("09:30"));
    at("13:30");
    next();
    expect(clock()).toBe(MS("13:30"));
    expect(nav().pulseToken).toBe(0);
  });

  it("before the first decision the line is empty, previous does nothing and next goes to the first", () => {
    at("08:30");
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    expect(decisions()).toBe("Verdict 0 of 3");
    expect(region(container)).not.toBeNull();
    expect(region(container).textContent).toBe("");
    previous();
    expect(clock()).toBe(MS("08:30"));
    expect(nav().pulseToken).toBe(0);
    next();
    expect(clock()).toBe(MS("09:00"));
    expect(decisions()).toBe("Verdict 1 of 3");
  });

  it("two decisions at one moment: a step lands on the later one, forwards and backwards", () => {
    usePivotData.setState({ entities: PAIR });
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    const onTheLater = () => {
      expect(clock()).toBe(MS("11:00"));
      expect(nav().pulseEntityId).toBe("t2");
      expect(nav().panTarget).toEqual({ lat: 23, lng: -90 });
      expect(note(container)).toBe("note of d2b");
      expect(decisions()).toBe("Verdict 3 of 4");
    };
    next();
    onTheLater();
    next();
    expect(decisions()).toBe("Verdict 4 of 4");
    previous();
    onTheLater();
    previous();
    expect(clock()).toBe(MS("09:00"));
    expect(decisions()).toBe("Verdict 1 of 4");
  });

  it("a step while the clock runs pauses it", () => {
    usePlayhead.setState({ isPlaying: true });
    render(<TickerBar items={ITEMS} />);
    light();
    expect(usePlayhead.getState().isPlaying).toBe(true);
    next();
    expect(usePlayhead.getState().isPlaying).toBe(false);
  });

  it("builds no date formatter on a tick of the clock", () => {
    render(<TickerBar items={ITEMS} />);
    light();
    const built = vi.spyOn(Intl, "DateTimeFormat");
    for (let i = 0; i < 20; i++) act(() => usePlayhead.setState({ playhead: MS("09:00") + i * 60_000 }));
    expect(built).not.toHaveBeenCalled();
    built.mockRestore();
  });

  it("keeps the live region and its button from step to step", () => {
    at("08:30");
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    const live = region(container);
    next();
    const button = live.querySelector("button");
    expect(button).not.toBeNull();
    next();
    expect(region(container)).toBe(live);
    expect(live.querySelector("button")).toBe(button);
  });

  it("stays while a solo has the clock before its first event, and is not drawn there with the events lit", () => {
    const later = ITEMS.slice(1);
    const { container, rerender } = render(<TickerBar items={later} />);
    light();
    at("08:30");
    rerender(<TickerBar items={later} />);
    expect(strip(container)).not.toBeNull();
    expect(events()).toBe("Event 0 of 2");
    expect(region(container)).not.toBeNull();
    fireEvent.click(screen.getByTestId("count-events"));
    expect(strip(container)).toBeNull();
  });

  it("in a story with no decision the count is plain text", () => {
    usePivotData.setState({ entities: [] });
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByTestId("count-events")).toBeNull();
    expect(screen.queryByTestId("count-decisions")).toBeNull();
    expect(strip(container)).toHaveTextContent("Event 2 of 3");
    expect(screen.getByRole("button", { name: "Previous event" })).toBeInTheDocument();
  });

  it("with every decision hidden in Layers the arrows walk the events again", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    act(() => useLayers.setState({ hiddenKinds: [verdictNode.kind] }));
    expect(screen.queryByRole("group")).toBeNull();
    expect(strip(container)).toHaveTextContent("Event 2 of 3");
    expect(screen.getByRole("button", { name: "Next event" })).toBeInTheDocument();
    expect(strip(container).className.split(" ")).toContain("h-9");
  });
});

// The test page lays nothing out, so these read the classes that decide the drawing.
describe("TickerBar, how the strip is drawn", () => {
  it("gives the label cell room for six letters and the tracking of each", () => {
    const config = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../tailwind.config.js"), "utf8");
    const tracking = Number(/widest: "([\d.]+)em"/.exec(config)?.[1]);
    const { container } = render(<TickerBar items={ITEMS} />);
    const classes = container.querySelector(".now-label")?.className.split(" ");
    expect(classes).toContain(`w-[calc(6ch_+_${(6 * tracking).toFixed(2)}em_+_1.5rem_+_1px)]`);
    expect(classes).toContain("px-3");
  });

  it("breaks a note that is one long word, in the seen entry and in the hidden ones", () => {
    const { container } = render(<TickerBar items={ITEMS} />);
    light();
    const all = [...container.querySelectorAll("[data-note]")];
    expect(all).toHaveLength(THREE.length + 1);
    for (const e of all) expect(e.className.split(" ")).toContain("break-words");
  });

  it("changes each count under the pointer, as the line does", () => {
    render(<TickerBar items={ITEMS} />);
    for (const id of ["count-events", "count-decisions"])
      expect(screen.getByTestId(id).className.split(" ")).toContain("hover:bg-accent/5");
  });
});
