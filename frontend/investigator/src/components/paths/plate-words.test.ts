/**
 * The words of a stop, shared by the globe, the bar and the list: the tooltip's lines and the accessible name.
 */
import { describe, expect, it } from "vitest";
import { plateWords, type PlateSay } from "./plate-words";
import type { PathStopView } from "../../lib/marks/select";
import type { ScenarioNode } from "../../lib/scenarios";
import { bodyOf, infoOf, makeNote } from "../../lib/notes/test-fixtures";
import { moment } from "../../lib/time-words";
import type { StopFacts } from "../../lib/trail";

const NODES: ScenarioNode[] = [{ kind: "signin", label: "Sign-in", palette: "#00ff00", source: "json" }];
const T = Date.parse("2026-05-21T14:00:00Z");
const HOUR = 3_600_000;
const GO = "Press to go there.";

const stop = (n: number, headline: string, time: number | null = T, lngLat: { lng: number; lat: number } | null = { lng: -95.37, lat: 29.76 }): PathStopView => {
  const info = infoOf({ headline, time, lngLat, draw: { kind: "signin", id: `r${n}`, timestamp: time ?? 0, fields: {} } });
  return { record: { kind: "signin", id: `r${n}` }, n, info, shown: true, onGlobe: true, onTimeline: time !== null };
};
const none: StopFacts = { disposition: "none", category: null, pinned: false, notes: [] };
/** `held` names the facts of a stop by its number. */
const say = (held: Record<number, Partial<StopFacts>> = {}, over: Partial<PlateSay> = {}): PlateSay => ({
  nodes: NODES,
  clock: moment,
  facts: (r) => ({ ...none, ...held[Number(r.id.slice(1))] }),
  ...over,
});
/** A path of `total` stops at one place and one time, the given ones among them. */
const pathOf = (total: number, ...given: PathStopView[]) => ({
  name: "Path 1",
  stops: Array.from({ length: total }, (_, i) => given.find((s) => s.n === i + 1) ?? stop(i + 1, `h${i + 1}`, null, null)),
});

describe("plateWords", () => {
  it("words one stop: its place in the path, its record in the manifest's words, its time, then what a press does", () => {
    const s = stop(2, "192.0.2.7");
    expect(plateWords([s], pathOf(4, s), say()).lines).toEqual(["Stop 2 of 4, Path 1", "Sign-in: 192.0.2.7", `Time: ${moment(T)}`, GO]);
  });

  it("words the time in the clock's form", () => {
    const s = stop(2, "192.0.2.7");
    expect(plateWords([s], pathOf(4, s), say({}, { clock: (ms: number) => moment(ms, "24h") })).lines[2]).toBe(`Time: ${moment(T, "24h")}`);
  });

  it("leaves the time line out for a record with no time", () => {
    const s = stop(1, "192.0.2.7", null);
    expect(plateWords([s], pathOf(2, s), say()).lines).toEqual(["Stop 1 of 2, Path 1", "Sign-in: 192.0.2.7", GO]);
  });

  it("says his decision, how long and how far from the stop before, his notes and the pin", () => {
    const from = stop(1, "192.0.2.6", T - 9 * HOUR);
    const s = stop(2, "192.0.2.7", T, { lng: 3.48, lat: 6.44 });
    const notes = [makeNote({ body: bodyOf("Ask the shop for the receipt.") }), makeNote({ body: bodyOf("Second.") })];
    const held = { 2: { disposition: "fail" as const, category: "Card testing", notes, pinned: true } };
    expect(plateWords([s], pathOf(3, from, s), say(held)).lines).toEqual([
      "Stop 2 of 3, Path 1",
      "Sign-in: 192.0.2.7",
      `Time: ${moment(T)}`,
      "You marked this Fail, Card testing.",
      "From stop 1: 9 h, 6,524 mi",
      "2 notes: Ask the shop for the receipt.",
      "Pinned.",
      GO,
    ]);
  });

  it("names the plate by the stop, its record and his decision", () => {
    const s = stop(2, "192.0.2.7");
    expect(plateWords([s], pathOf(4, s), say()).name).toBe("Stop 2 of 4, Path 1. Sign-in: 192.0.2.7");
    expect(plateWords([s], pathOf(4, s), say({ 2: { disposition: "wait" } })).name).toBe("Stop 2 of 4, Path 1. Sign-in: 192.0.2.7. Waiting");
  });

  it("words a plate for several: the stops it stands for, one numbered line each with his decision, and where a press goes", () => {
    const two = [stop(1, "192.0.2.7"), stop(3, "192.0.2.8")];
    const w = plateWords(two, pathOf(4, ...two), say({ 3: { disposition: "pass" } }));
    expect(w.lines).toEqual(["Stops 1 and 3 of 4, Path 1", "1 Sign-in: 192.0.2.7", "3 Sign-in: 192.0.2.8, Pass", "Press to go to the first of these stops."]);
    expect(w.name).toBe("Stops 1 and 3 of 4, Path 1. 1 Sign-in: 192.0.2.7");
  });

  it("lists at most eight stops of a plate, then how many more", () => {
    const stops = Array.from({ length: 11 }, (_, i) => stop(i + 1, `h${i + 1}`));
    const { lines } = plateWords(stops, { name: "Path 1", stops }, say());
    expect(lines).toHaveLength(1 + 8 + 1 + 1);
    expect(lines[9]).toBe("+3 more");
  });

  it("says another press when the caller's press does something else", () => {
    const s = stop(1, "192.0.2.7");
    expect(plateWords([s], pathOf(2, s), say({}, { press: "Press to show each one." })).lines.at(-1)).toBe("Press to show each one.");
  });
});
