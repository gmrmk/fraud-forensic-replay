/**
 * The investigator's own work in order: a path's stops, what was marked outside it and the notes without a record,
 * each at its place in time, and between two stops how long and how far.
 */
import { describe, expect, it } from "vitest";
import type { RecordInfo } from "../components/notes/record-lookup";
import { yourMarks } from "./marks/select";
import type { CustomPath, RecordNode, RecordRef } from "./marks/types";
import { bodyOf, infoOf, makeNode, makeNote, makePath } from "./notes/test-fixtures";
import type { Note } from "./notes/types";
import { blocksOf, decisionWord, isLater, legOf, legWords, stopFacts, stopsWith } from "./trail";

const HOUR = 3_600_000;
const HOUSTON = { lng: -95.6, lat: 29.76 };
const LEKKI = { lng: 3.48, lat: 6.44 };
const STORY = "card-fraud";
const ref = (id: string): RecordRef => ({ kind: "auth", id });
const spot = (time: number | null, lngLat: RecordInfo["lngLat"] = HOUSTON): RecordInfo => infoOf({ time, lngLat });

describe("stopFacts", () => {
  const nodes = [
    makeNode({ record: ref("a"), disposition: "fail", category: "Card testing", pinned: true }),
    makeNode({ record: ref("a"), disposition: "pass", scenario: "another" }),
  ];
  const notes = [
    makeNote({ id: "late", time: 9, seq: 1, link: { kind: "fraud", id: "a" } }),
    makeNote({ id: "early", time: 1, seq: 2, link: ref("a") }),
    makeNote({ id: "free", link: null }),
    makeNote({ id: "other", link: ref("a"), scenario: "another" }),
  ];
  const facts = stopFacts(STORY, nodes, notes);

  it("gives a record its decision, its pin and its notes in time order, a fraud and an auth one being the same", () => {
    const f = facts({ kind: "fraud", id: "a" });
    expect([f.disposition, f.category, f.pinned]).toEqual(["fail", "Card testing", true]);
    expect(f.notes.map((n) => n.id)).toEqual(["early", "late"]);
  });

  it("gives a record nobody touched nothing", () => {
    expect(facts(ref("b"))).toEqual({ disposition: "none", category: null, pinned: false, notes: [] });
  });
});

describe("legOf and legWords", () => {
  const words = (ms: number | null, miles: number | null) => legWords({ ms, miles });

  it("measures from one stop to the next, and what it cannot measure is null", () => {
    const far = legOf(spot(0), spot(9 * HOUR, LEKKI));
    expect(far.ms).toBe(9 * HOUR);
    expect(Math.round(far.miles ?? 0)).toBe(6537);
    expect(legOf(spot(0), spot(null))).toEqual({ ms: null, miles: 0 });
    expect(legOf(spot(0), spot(1, null))).toEqual({ ms: 1, miles: null });
    expect(legOf(null, spot(1))).toEqual({ ms: null, miles: null });
  });

  it("writes the time in words and the distance", () => {
    expect(words(9.69 * HOUR, 6534.2)).toBe("9 h 41 min, 6,534 mi");
    expect(words(38_000, 0.64)).toBe("38 s, 0.6 mi");
    expect(words(265 * HOUR, null)).toBe("11 days 1 h");
    expect(words(25 * HOUR, null)).toBe("1 day 1 h");
  });

  it("leaves a zero unit out", () => {
    expect(words(3 * HOUR, null)).toBe("3 h");
    expect(words(48 * HOUR, null)).toBe("2 days");
    expect(words(10 * HOUR + 600_000, null)).toBe("10 h 10 min");
  });

  it("says nothing of a distance under 0.05 miles, nor of a place that is missing", () => {
    expect(words(60_000, 0)).toBe("1 min");
    expect(words(60_000, 0.04)).toBe("1 min");
    expect(words(null, null)).toBe("");
  });

  it("says earlier when the path goes back in time", () => {
    expect(words(-2 * HOUR, 12.4)).toBe("2 h earlier, 12 mi");
  });
});

describe("decisionWord", () => {
  it("is the app's word with the reason behind it, and a short reason in capitals keeps them", () => {
    expect(decisionWord({ disposition: "none", category: null })).toBe("");
    expect(decisionWord({ disposition: "wait", category: null })).toBe("Waiting");
    const fail = (category: string | null) => decisionWord({ disposition: "fail", category });
    expect(fail(null)).toBe("Fail");
    expect(fail("KEY TAKEOVER")).toBe("Fail, Key takeover");
    expect(fail("Card testing")).toBe("Fail, Card testing");
    expect(fail("CNP")).toBe("Fail, CNP");
  });
});

describe("isLater", () => {
  it("is true only after the playhead", () => {
    expect([isLater(5, 4), isLater(5, 5), isLater(5, 6), isLater(null, 0)]).toEqual([true, false, false, false]);
  });
});

describe("stopsWith", () => {
  const times: Record<string, number | null> = { a: 1, b: 5, c: 9, x: 6, y: null, z: 99 };
  const timeOf = (r: RecordRef) => times[r.id] ?? null;
  const ids = (one: string, stops = ["a", "b", "c"]) => stopsWith(stops.map(ref), ref(one), timeOf).map((r) => r.id);

  it("puts a record in before the first stop that is later", () => {
    expect(ids("x")).toEqual(["a", "b", "x", "c"]);
  });

  it("puts the latest one, and one without a time, last", () => {
    expect(ids("z")).toEqual(["a", "b", "c", "z"]);
    expect(ids("y")).toEqual(["a", "b", "c", "y"]);
  });

  it("leaves the order he gave the others", () => {
    expect(ids("x", ["b", "a", "c"])).toEqual(["b", "a", "x", "c"]);
  });
});

describe("blocksOf", () => {
  const infos: Record<string, RecordInfo> = {
    a: spot(1 * HOUR),
    b: spot(5 * HOUR, LEKKI),
    c: spot(9 * HOUR, LEKKI),
    out: spot(3 * HOUR),
  };
  const lookup = (r: RecordRef) => infos[r.id] ?? null;
  const blocks = (path: CustomPath | null, nodes: RecordNode[], notes: Note[]) =>
    blocksOf(path, yourMarks(STORY, nodes, notes, lookup), notes, lookup, stopFacts(STORY, nodes, notes));
  const path = makePath({ stops: ["a", "b", "c"].map(ref) });
  const told = (list: ReturnType<typeof blocks>) => list.map((b) => [b.stop?.n ?? null, b.key, b.leg === null ? "" : legWords(b.leg)]);

  it("gives a block for each stop, and the way to the next one under the one that is left", () => {
    expect(told(blocks(path, [], []))).toEqual([
      [1, "auth:a", "4 h, 6,537 mi"],
      [2, "auth:b", "4 h"],
      [3, "auth:c", ""],
    ]);
  });

  it("puts a marked record and a note without a record at their place in time, and cuts no way between two stops", () => {
    const nodes = [makeNode({ record: ref("out"), disposition: "wait" }), makeNode({ record: ref("a"), disposition: "pass" })];
    const notes = [makeNote({ id: "free", time: 7 * HOUR }), makeNote({ id: "words", link: ref("b") })];
    const list = blocks(path, nodes, notes);
    expect(told(list)).toEqual([
      [1, "auth:a", "4 h, 6,537 mi"],
      [null, "auth:out", ""],
      [2, "auth:b", "4 h"],
      [null, `time:${7 * HOUR}`, ""],
      [3, "auth:c", ""],
    ]);
    expect(list.map((b) => b.notes.map((n) => n.id))).toEqual([[], [], ["words"], ["free"], []]);
    expect(list.map((b) => b.stop?.disposition ?? null)).toEqual(["pass", "wait", "none", null, "none"]);
  });

  it("keeps notes of one time in one block, in their order", () => {
    const notes = [makeNote({ id: "second", time: 5, seq: 2 }), makeNote({ id: "first", time: 5, seq: 1, body: bodyOf("One.") })];
    expect(blocks(null, [], notes).map((b) => [b.key, b.time, b.notes.map((n) => n.id)])).toEqual([["time:5", 5, ["first", "second"]]]);
  });

  it("keeps the path's own order, and a record that is not in the data stands where he put it", () => {
    const list = blocks(makePath({ stops: ["c", "gone", "a"].map(ref) }), [], []);
    expect(told(list)).toEqual([
      [1, "auth:c", ""],
      [2, "auth:gone", ""],
      [3, "auth:a", ""],
    ]);
    expect(list[1].stop?.info).toBeNull();
  });

  it("has nothing when nothing is his", () => {
    expect(blocks(null, [], [])).toEqual([]);
  });
});
