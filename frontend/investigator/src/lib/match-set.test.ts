import { describe, it, expect } from "vitest";
import {
  MATCH_PAGE,
  currentIndex,
  fieldMatchSet,
  matchNounsOf,
  ruleMatchSet,
  singular,
  stepIndex,
  tagMatchSet,
  widen,
  windowRound,
  windowWith,
  type MatchNouns,
} from "./match-set";
import type { PivotContext } from "./matches";
import type { Entity } from "./entity";
import type { Decision } from "./decisions";
import type { AccountEvent, LoginEvent, Transaction } from "../types";
import { verdictNode } from "./verdict-fixtures";

const NOON = Date.parse("2026-03-04T12:00:00Z");

function entity(id: string, timestamp: number, fields: Record<string, unknown>, kind = "signin"): Entity {
  return {
    id,
    kind,
    timestamp,
    coords: null,
    fields: { id, ...fields },
    displayMetadata: {
      primaryLabel: id,
      secondaryLabel: "",
      paletteKind: kind,
      pivotableFields: ["net", "principal_id", "session_id"],
    },
  };
}

const context = (entities: Entity[], transactions: Transaction[] = []): PivotContext => ({
  transactions,
  logins: [],
  places: [],
  entities,
});

const nouns: MatchNouns = {
  holders: [
    { field: "principal_id", one: "key", many: "keys" },
    { field: "seat_id", one: "seat", many: "seats" },
  ],
  own: ["principal_id", "seat_id"],
};

/** One key and five seats behind one network, 18 records. */
const net101 = [
  ...Array.from({ length: 6 }, (_, i) => entity(`k-${i}`, NOON + i, { net: "net-101", principal_id: "key-1" })),
  ...Array.from({ length: 12 }, (_, i) =>
    entity(`s-${i}`, NOON + 100 + i, { net: "net-101", seat_id: `seat-${i % 5}` }),
  ),
  entity("other", NOON, { net: "net-200", principal_id: "key-2" }),
];

/** Three records at one time, between an earlier and a later one. */
const threeAtOnce = [
  entity("late", NOON + 10, { net: "n" }),
  entity("b", NOON, { net: "n" }),
  entity("c", NOON, { net: "n" }),
  entity("a", NOON, { net: "n" }),
  entity("early", NOON - 10, { net: "n" }),
];

describe("matchNounsOf", () => {
  it("reads the manifest's value", () => {
    expect(matchNounsOf(JSON.parse(JSON.stringify(nouns)))).toEqual(nouns);
  });

  it.each([
    undefined,
    null,
    "holders",
    [],
    {},
    { holders: [] },
    { own: [] },
    { holders: {}, own: [] },
    { holders: [null], own: [] },
    { holders: [{ field: "seat_id", one: "seat" }], own: [] },
    { holders: [{ field: "", one: "seat", many: "seats" }], own: [] },
    { holders: [{ field: "seat_id", many: "seats" }], own: [] },
    { holders: [], own: "seat_id" },
    { holders: [], own: [3] },
  ])("gives null for %j", (raw) => {
    expect(matchNounsOf(raw)).toBeNull();
  });
});

describe("fieldMatchSet", () => {
  it("counts the holders of a shared value, in the manifest's order", () => {
    const set = fieldMatchSet("net", "net-101", context(net101), nouns);
    expect(set.rows).toHaveLength(18);
    expect(set.keys.size).toBe(18);
    expect(set.keys.has("signin:k-0")).toBe(true);
    expect(set.keys.has("signin:other")).toBe(false);
    expect(set.holders).toEqual([
      { n: 1, noun: "key" },
      { n: 5, noun: "seats" },
    ]);
  });

  it("counts a record under the first holder field it carries", () => {
    const both = [entity("x", NOON, { net: "n", principal_id: "key-1", seat_id: "seat-1" })];
    expect(fieldMatchSet("net", "n", context(both), nouns).holders).toEqual([{ n: 1, noun: "key" }]);
  });

  it("gives no holders for a field whose value belongs to one holder", () => {
    const set = fieldMatchSet("principal_id", "key-1", context(net101), nouns);
    expect(set.rows).toHaveLength(6);
    expect(set.holders).toEqual([]);
  });

  it("counts no holder for a value that is not a word", () => {
    const rows = [entity("x", NOON, { net: "n", principal_id: null }), entity("y", NOON, { net: "n", seat_id: 7 })];
    expect(fieldMatchSet("net", "n", context(rows), nouns).holders).toEqual([]);
  });

  it("gives a row whose time does not parse the time 0", () => {
    const login = { id: "l-1", session_id: "s", timestamp: "not a time" } as LoginEvent;
    const set = fieldMatchSet("session_id", "s", { ...context([]), logins: [login] }, null);
    expect(set.rows[0].time).toBe(0);
  });

  it("gives no holders without nouns, or where no row names one", () => {
    expect(fieldMatchSet("net", "net-101", context(net101), null).holders).toEqual([]);
    expect(fieldMatchSet("net", "n", context(threeAtOnce), nouns).holders).toEqual([]);
  });

  it("orders by time, ties by record key, and carries the record and its match", () => {
    const set = fieldMatchSet("net", "n", context(threeAtOnce), null);
    expect(set.rows.map((r) => r.record.id)).toEqual(["early", "a", "b", "c", "late"]);
    expect(set.rows[0]).toEqual({
      key: "signin:early",
      record: { kind: "signin", id: "early" },
      time: NOON - 10,
      match: { kind: "entity", entity: threeAtOnce[4] },
    });
  });

  it("names a fraud transaction by its stored kind", () => {
    const tx = { id: "tx-1", card_id: "card-1", is_fraud: 1, timestamp: "2026-03-04T12:00:00Z" } as Transaction;
    const [row] = fieldMatchSet("card_id", "card-1", context([], [tx]), null).rows;
    expect(row.record).toEqual({ kind: "auth", id: "tx-1" });
    expect(row.key).toBe("auth:tx-1");
    expect(row.match.kind).toBe("fraud");
    expect(row.time).toBe(NOON);
  });

  it("holds the records of one kind alone where one is asked for", () => {
    const rows = [entity("a", NOON, { net: "n" }), { ...entity("b", NOON + 1, { net: "n" }), kind: "usage" }];
    expect(fieldMatchSet("net", "n", context(rows), null, "usage").rows.map((r) => r.record.id)).toEqual(["b"]);
    expect(fieldMatchSet("net", "n", context(rows), null).rows).toHaveLength(2);
    // A flagged transaction and an ordinary one are two kinds.
    const txs = [{ id: "t-1", mcc: "1", is_fraud: 1, timestamp: "" }, { id: "t-2", mcc: "1", is_fraud: 0, timestamp: "" }] as Transaction[];
    expect(fieldMatchSet("mcc", "1", context([], txs), null, "fraud").rows.map((r) => r.record.id)).toEqual(["t-1"]);
  });

  it("is empty for a value no record holds", () => {
    const set = fieldMatchSet("net", "none", context(net101), nouns);
    expect([set.rows, set.keys.size, set.holders]).toEqual([[], 0, []]);
  });
});

describe("ruleMatchSet", () => {
  const rule = (...ids: string[]) => ({ triggerEntityIds: ids }) as Decision;

  it("holds the triggers and their sessions, each record once", () => {
    const rows = [
      entity("one", NOON + 2, { session_id: "s" }),
      entity("two", NOON + 1, { session_id: "s" }),
      entity("alone", NOON, {}),
      entity("outside", NOON, { session_id: "t" }),
    ];
    const set = ruleMatchSet(rule("one", "two", "alone", "one", "gone"), context(rows));
    expect(set.rows.map((r) => r.record.id)).toEqual(["alone", "two", "one"]);
    expect(set.holders).toEqual([]);
  });

  it("adds the rows of a trigger's session that are not triggers themselves", () => {
    const login = { id: "l-1", session_id: "s", timestamp: "2026-03-04T12:00:00Z" } as LoginEvent;
    const event = { id: "e-1", session_id: "s", timestamp: "2026-03-04T12:01:00Z" } as AccountEvent;
    const set = ruleMatchSet(rule("l-1"), { ...context([]), logins: [login], accountEvents: [event] });
    expect(set.rows.map((r) => r.record.id)).toEqual(["l-1", "e-1"]);
  });

  it("takes a session that is not a word for none", () => {
    const rows = [entity("a", NOON, { session_id: null }), entity("b", NOON, { session_id: null })];
    expect(ruleMatchSet(rule("a"), context(rows)).rows.map((r) => r.record.id)).toEqual(["a"]);
  });

  it("gives a place the time 0", () => {
    const set = ruleMatchSet(rule("p"), context([entity("p", 0, {}, "place")]));
    expect(set.rows[0].time).toBe(0);
  });
});

describe("tagMatchSet", () => {
  const decision = (id: string, at: number, worked: string[]) =>
    entity(id, at, { state: "FAIL", finding: "ATO", subject: "Host a1", worked }, verdictNode.kind);
  const event = (id: string, at: number) => entity(id, at, {});

  it("lists a tag's decisions oldest first, and keeps what they were made on lit with them", () => {
    const rows = [decision("d2", NOON + 5, ["e2"]), decision("d1", NOON, ["e1", "gone"]), event("e1", NOON - 9), event("e2", NOON - 8), event("e3", NOON - 7)];
    const set = tagMatchSet(["d2", "d1"], context(rows), [verdictNode]);
    expect(set.rows.map((r) => r.key)).toEqual(["verdict_export:d1", "verdict_export:d2"]);
    expect(set.noun).toBe("decisions");
    expect([...set.keys].sort()).toEqual(["signin:e1", "signin:e2", "verdict_export:d1", "verdict_export:d2"]);
  });

  it("lists the events that wait at a tag's place, without an id that no record has", () => {
    const set = tagMatchSet(["e2", "gone", "e1"], context([event("e2", NOON), event("e1", NOON - 1)]), [verdictNode]);
    expect(set.rows.map((r) => r.record.id)).toEqual(["e1", "e2"]);
    expect(set.noun).toBe("events");
    expect([...set.keys]).toEqual(["signin:e1", "signin:e2"]);
  });
});

describe("what the rows are called", () => {
  it("matches for a value, events for a rule, and each has its word for one", () => {
    const rows = context([entity("a", NOON, { net: "n" })]);
    expect(fieldMatchSet("net", "n", rows, null).noun).toBe("matches");
    expect(ruleMatchSet({ triggerEntityIds: ["a"] } as Decision, rows).noun).toBe("events");
    expect((["matches", "events", "decisions", "stops"] as const).map(singular)).toEqual(["match", "event", "decision", "stop"]);
  });
});

describe("currentIndex and stepIndex", () => {
  const set = fieldMatchSet("net", "n", context(threeAtOnce), null);

  it("is -1 before the first row", () => {
    expect(currentIndex(set, null, NOON - 11)).toBe(-1);
  });

  it("takes the last row at or before the playhead", () => {
    expect(currentIndex(set, null, NOON)).toBe(3);
    expect(currentIndex(set, null, NOON + 5)).toBe(3);
    expect(currentIndex(set, "signin:gone", NOON + 10)).toBe(4);
  });

  it("takes the selected record only while the clock stands on its time", () => {
    expect(currentIndex(set, "signin:a", NOON)).toBe(1);
    expect(currentIndex(set, "signin:a", NOON + 10)).toBe(4);
  });

  it("takes the selected record while the clock stands where the set was opened, and the clock's own once it moves", () => {
    expect(currentIndex(set, "signin:a", NOON + 10, NOON + 10)).toBe(1);
    expect(currentIndex(set, "signin:a", NOON + 5, NOON + 10)).toBe(3);
    expect(currentIndex(set, "signin:gone", NOON + 10, NOON + 10)).toBe(4);
    expect(currentIndex(set, null, NOON + 10, NOON + 10)).toBe(4);
  });

  it("walks three rows at one time forward and back without a skip", () => {
    const walk = (from: number, turn: 1 | -1) => {
      const seen: string[] = [];
      for (let at = from; ; ) {
        const next = stepIndex(set, at, turn);
        if (next === null) return seen;
        const row = set.rows[next];
        seen.push(row.record.id);
        at = currentIndex(set, row.key, row.time);
      }
    };
    expect(walk(-1, 1)).toEqual(["early", "a", "b", "c", "late"]);
    expect(walk(4, -1)).toEqual(["c", "b", "a", "early"]);
  });

  it("walks past a record without a time, which leaves the clock where it was", () => {
    const rows = [entity("u", 0, { net: "n" }), entity("t1", NOON, { net: "n" }), entity("t2", NOON + 1, { net: "n" })];
    const mixed = fieldMatchSet("net", "n", context(rows), null);
    const walk = (playhead: number, at: number, turn: 1 | -1) => {
      const seen: string[] = [];
      // Bounded, because a step that does not move on would repeat for ever.
      for (let next = stepIndex(mixed, at, turn); next !== null && seen.length < rows.length; ) {
        const row = mixed.rows[next];
        seen.push(row.record.id);
        if (row.time) playhead = row.time;
        next = stepIndex(mixed, currentIndex(mixed, row.key, playhead), turn);
      }
      return seen;
    };
    expect(walk(NOON - 1, currentIndex(mixed, null, NOON - 1), 1)).toEqual(["u", "t1", "t2"]);
    expect(walk(NOON + 1, currentIndex(mixed, null, NOON + 1), -1)).toEqual(["t1", "u"]);
    expect(currentIndex(mixed, null, NOON - 1)).toBe(-1);
    expect(currentIndex(mixed, "signin:u", NOON + 1)).toBe(0);
  });

  it("gives null at both ends", () => {
    expect(stepIndex(set, -1, -1)).toBeNull();
    expect(stepIndex(set, 0, -1)).toBeNull();
    expect(stepIndex(set, 4, 1)).toBeNull();
  });
});

describe("the row window", () => {
  it("opens round the first, a middle and the last of 1,176 rows", () => {
    expect(MATCH_PAGE).toBe(50);
    expect(windowRound(1176, 0)).toEqual({ from: 0, to: 50 });
    expect(windowRound(1176, 588)).toEqual({ from: 563, to: 613 });
    expect(windowRound(1176, 1175)).toEqual({ from: 1126, to: 1176 });
    expect(windowRound(1176, -1)).toEqual({ from: 0, to: 50 });
    expect(windowRound(18, 9)).toEqual({ from: 0, to: 18 });
    expect(windowRound(0, -1)).toEqual({ from: 0, to: 0 });
  });

  it("stays the same object while the row is inside", () => {
    const w = { from: 100, to: 150 };
    for (const at of [100, 125, 149]) expect(windowWith(w, 1176, at)).toBe(w);
    const first = windowRound(1176, 0);
    expect(windowWith(first, 1176, -1)).toBe(first);
    const none = windowRound(0, -1);
    expect(windowWith(none, 0, -1)).toBe(none);
  });

  it("widens by one page for a row just outside, and centres again for one farther off", () => {
    const w = { from: 100, to: 150 };
    expect(windowWith(w, 1176, 150)).toEqual({ from: 100, to: 200 });
    expect(windowWith(w, 1176, 99)).toEqual({ from: 50, to: 150 });
    // One page past either edge is the first row that is too far to widen to.
    expect(windowWith(w, 1176, 200)).toEqual({ from: 175, to: 225 });
    expect(windowWith(w, 1176, 49)).toEqual({ from: 24, to: 74 });
    expect(windowWith(w, 1176, 700)).toEqual({ from: 675, to: 725 });
    expect(windowWith(w, 1176, 10)).toEqual({ from: 0, to: 50 });
  });

  it("is never wider than the set", () => {
    expect(windowWith({ from: 0, to: 50 }, 18, 5)).toEqual({ from: 0, to: 18 });
    expect(windowWith({ from: 100, to: 150 }, 160, 155)).toEqual({ from: 100, to: 160 });
  });

  it("stops at the ends when widened", () => {
    expect(widen({ from: 20, to: 70 }, 100, "earlier")).toEqual({ from: 0, to: 70 });
    expect(widen({ from: 20, to: 70 }, 100, "later")).toEqual({ from: 20, to: 100 });
  });
});
