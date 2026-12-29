import { beforeAll, describe, expect, it } from "vitest";
import { dataPathId, dataPaths, groupPaths, isDataPathId, lineOn, switchGroup, switchLine, type DataPath, type PathGroup } from "./data-paths";
import type { Entity } from "./entity";
import type { ScenarioNode } from "./scenarios";

type At = [number, number];
const NYC: At = [40.7, -74];
const BOSTON: At = [42.4, -71.1];
const TOKYO: At = [35.7, 139.7];

let n = 0;
function ev(kind: string, minute: number, at: At | null, fields: Record<string, unknown> = {}): Entity {
  return {
    id: `${kind}-${++n}`,
    kind,
    timestamp: minute * 60_000,
    coords: at ? { lat: at[0], lng: at[1] } : null,
    fields,
    displayMetadata: { primaryLabel: "", secondaryLabel: "", paletteKind: kind, pivotableFields: [] },
  };
}

const node = (kind: string, extra: Partial<ScenarioNode> & { country?: unknown } = {}): ScenarioNode => ({
  kind,
  label: `${kind} label`,
  palette: "#000000",
  source: "sql",
  ...extra,
});

const SIGNIN = node("signin", { label: "Sign-in", pathBy: "seat_id", country: "country" });

/** One path of two sign-ins for each seat. */
const seats = (names: readonly string[]) => names.flatMap((seat_id) => [ev("signin", 1, NYC, { seat_id }), ev("signin", 2, BOSTON, { seat_id })]);
const pathsOf = (events: Entity[], nodes: ScenarioNode[] = [SIGNIN]) => dataPaths({ signin: events }, ["signin"], nodes, "s1");

describe("dataPaths", () => {
  it("makes one path for each value, with its stops in time order", () => {
    const late = ev("signin", 9, BOSTON, { seat_id: "seat-1" });
    const early = ev("signin", 3, NYC, { seat_id: "seat-1" });
    const [path] = pathsOf([late, early]);
    expect(path).toMatchObject({ id: "data:signin:seat-1", name: "seat-1", kind: "signin", scenario: "s1", seq: 0 });
    expect(path.stops).toEqual([
      { kind: "signin", id: early.id },
      { kind: "signin", id: late.id },
    ]);
    expect(path.miles).toBeGreaterThan(180);
    expect(path.miles).toBeLessThan(200);
  });

  it("makes no path of one event", () => {
    expect(pathsOf([ev("signin", 1, NYC, { seat_id: "a" })])).toEqual([]);
  });

  it("takes no stop from an event without a place or without a time", () => {
    const events = seats(["a"]);
    events.push(ev("signin", 3, null, { seat_id: "a" }), ev("signin", 0, TOKYO, { seat_id: "a" }));
    expect(pathsOf(events)[0].stops).toHaveLength(2);
    expect(pathsOf([ev("signin", 1, NYC, { seat_id: "b" }), ev("signin", 2, null, { seat_id: "b" })])).toEqual([]);
  });

  it("keeps a path of 137 stops whole", () => {
    const events = Array.from({ length: 137 }, (_, i) => ev("signin", i + 1, NYC, { seat_id: "a" }));
    expect(pathsOf(events)[0].stops).toHaveLength(137);
  });

  it("lists the countries in order, with no two alike next to each other", () => {
    const run = (seat_id: string, codes: unknown[]) => codes.map((country, i) => ev("signin", i + 1, NYC, { seat_id, country }));
    expect(pathsOf(run("a", ["JP", "NL", "JP"]))[0].countries).toEqual(["JP", "NL", "JP"]);
    expect(pathsOf(run("a", ["US", "US", "NL"]))[0].countries).toEqual(["US", "NL"]);
    expect(pathsOf(run("a", ["US", null, " US "]))[0].countries).toEqual(["US"]);
    expect(pathsOf(run("a", ["US", "NL"]), [node("signin", { pathBy: "seat_id" })])[0].countries).toEqual([]);
  });

  it("orders a kind by miles, then by name, and lists a path that never moves last with 0 miles", () => {
    const run = (seat_id: string, to: At) => [ev("signin", 1, NYC, { seat_id }), ev("signin", 2, to, { seat_id })];
    const out = pathsOf([...run("still-b", NYC), ...run("near", BOSTON), ...run("still-a", NYC), ...run("far", TOKYO)]);
    expect(out.map((p) => p.name)).toEqual(["far", "near", "still-a", "still-b"]);
    expect(out[3].miles).toBe(0);
  });

  it("puts the most miles first against the order of the names, summing every leg", () => {
    const run = (seat_id: string, lngs: number[]) => lngs.map((lng, i) => ev("signin", i + 1, [0, lng], { seat_id }));
    const out = pathsOf([...run("a-near", [0, 1]), ...run("z-far", [0, 1, 10])]);
    expect(out.map((p) => [p.name, Math.round(p.miles!)])).toEqual([
      ["z-far", 691],
      ["a-near", 69],
    ]);
  });

  it("names a path of a kind without pathBy by the kind's label, or by the kind's own words", () => {
    const events = [ev("key_reach", 1, NYC), ev("key_reach", 2, BOSTON)];
    const [named] = dataPaths({ key_reach: events }, ["key_reach"], [node("key_reach", { label: "Key reach" })], "s1");
    expect(named).toMatchObject({ id: "data:key_reach:", name: "Key reach" });
    expect(dataPaths({ key_reach: events }, ["key_reach"], [], "s1")[0].name).toBe("key reach");
    // A manifest is not checked for this: a name that is not a string would break the sort by name.
    const odd = node("key_reach", { label: 7 as unknown as string });
    expect(dataPaths({ key_reach: events }, ["key_reach"], [odd], "s1")[0].name).toBe("7");
  });

  it("puts the longest first across kinds of one path each, and keeps the manifest's order where a kind has several", () => {
    const run = (kind: string, to: At, fields = {}) => [ev(kind, 1, NYC, fields), ev(kind, 2, to, fields)];
    const nodes = [node("auth"), node("fraud"), SIGNIN];
    const kinds = (signin: Entity[]) => dataPaths({ auth: run("auth", BOSTON), fraud: run("fraud", TOKYO), signin }, ["auth", "fraud", "signin"], nodes, "s1").map((p) => p.kind);
    expect(kinds([])).toEqual(["fraud", "auth"]);
    expect(kinds(seats(["a", "b"]))).toEqual(["auth", "fraud", "signin", "signin"]);
  });

  it("gives a bank story fraud, auth, login and transfer, kinds in the manifest's order and then the rest", () => {
    const two = (kind: string) => [ev(kind, 1, NYC), ev(kind, 2, BOSTON)];
    const byKind = { fraud: two("fraud"), auth: two("auth"), login: two("login"), transfer: [ev("transfer", 1, null), ev("transfer", 2, null)] };
    const nodes = [node("auth"), node("fraud"), node("login")];
    const out = dataPaths(byKind, ["fraud", "transfer", "auth", "login", "account_event"], nodes, "s1");
    expect(out.map((p) => p.kind)).toEqual(["auth", "fraud", "login", "transfer"]);
    // A stop is written as a saved path writes it: a fraud transaction is the record "auth".
    expect(out[1].stops.map((s) => s.kind)).toEqual(["auth", "auth"]);
  });

  it("gives transfers, which have no place, their stops and no miles", () => {
    const transfers = [ev("transfer", 2, null), ev("transfer", 1, null)];
    const [path] = dataPaths({ transfer: transfers }, ["transfer"], [], "s1");
    expect(path.stops.map((s) => s.id)).toEqual([transfers[1].id, transfers[0].id]);
    expect(path.miles).toBeNull();
    expect(path.countries).toEqual([]);
  });

  it("keeps an id of its own for a value that holds a colon", () => {
    const [path] = pathsOf(seats(["net:101"]));
    expect(path.id).toBe("data:signin:net:101");
    expect(path.id).toBe(dataPathId("signin", "net:101"));
    expect(isDataPathId(path.id)).toBe(true);
    expect(isDataPathId("path-0123456789abcdef0123456789abcdef")).toBe(false);
  });
});

const names85 = Array.from({ length: 85 }, (_, i) => `seat-${i}`);

describe("groupPaths", () => {
  it("folds 85 paths of one kind into one group", () => {
    const groups = groupPaths(pathsOf(seats(names85)), [SIGNIN]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ kind: "signin", label: "Sign-in", folded: true, named: true });
    expect(groups[0].paths).toHaveLength(85);
  });

  it("folds only more than eight", () => {
    expect(groupPaths(pathsOf(seats(names85.slice(0, 8))), [SIGNIN])[0].folded).toBe(false);
    expect(groupPaths(pathsOf(seats(names85.slice(0, 9))), [SIGNIN])[0].folded).toBe(true);
  });

  it("names every kind that has pathBy, also with one path, and no kind whose row already has its label", () => {
    const reach = node("key_reach", { label: "Key reach" });
    const byKind = { signin: seats(["a"]), key_reach: [ev("key_reach", 1, NYC), ev("key_reach", 2, BOSTON)] };
    const groups = groupPaths(dataPaths(byKind, ["signin", "key_reach"], [SIGNIN, reach], "s1"), [SIGNIN, reach]);
    expect(groups.map((g) => [g.kind, g.named, g.paths.length])).toEqual([
      ["signin", true, 1],
      ["key_reach", false, 1],
    ]);
  });

  it("gives no name line to a row that has the kind's label because no event has a value", () => {
    const blank = [ev("signin", 1, NYC), ev("signin", 2, BOSTON)];
    expect(groupPaths(pathsOf(blank), [SIGNIN])[0]).toMatchObject({ named: false, paths: [{ name: "Sign-in" }] });
    expect(groupPaths(pathsOf([...blank, ...seats(["a"])]), [SIGNIN])[0].named).toBe(true);
  });
});

const groupOf = (names: readonly string[]): PathGroup => groupPaths(pathsOf(seats(names)), [SIGNIN])[0];
const shownIn = (group: PathGroup, kindOn: boolean, hidden: readonly string[]) =>
  group.paths.filter((p) => lineOn(p, { signin: kindOn }, hidden)).length;

describe("the squares", () => {
  let group: PathGroup;
  let first: DataPath;
  let second: DataPath;
  beforeAll(() => {
    group = groupOf(names85);
    [first, second] = group.paths;
  });

  it("has a line on while its kind is on and it is not hidden", () => {
    expect(lineOn(first, { signin: true }, [])).toBe(true);
    expect(lineOn(first, { signin: false }, [])).toBe(false);
    expect(lineOn(first, {}, [])).toBe(false);
    expect(lineOn(first, { signin: true }, [first.id])).toBe(false);
  });

  it("turns a kind that is off on with its other paths hidden, and leaves what else is hidden", () => {
    const next = switchLine(first, group, { signin: false }, ["path-saved", first.id, second.id]);
    expect(next.kindOn).toBe(true);
    expect(next.hidden).toContain("path-saved");
    expect(new Set(next.hidden).size).toBe(next.hidden.length);
    expect(shownIn(group, next.kindOn, next.hidden)).toBe(1);
    expect(lineOn(first, { signin: true }, next.hidden)).toBe(true);
  });

  it("hides and shows one path of a kind that is on", () => {
    const off = switchLine(first, group, { signin: true }, ["path-saved"]);
    expect(off).toEqual({ kindOn: true, hidden: ["path-saved", first.id] });
    expect(switchLine(first, group, { signin: true }, off.hidden)).toEqual({ kindOn: true, hidden: ["path-saved"] });
  });

  it("switches the kind where it has one path, and does not touch hidden", () => {
    const lone = groupOf(["a"]);
    const path = lone.paths[0];
    expect(switchLine(path, lone, { signin: true }, ["path-saved"])).toEqual({ kindOn: false, hidden: ["path-saved"] });
    expect(switchLine(path, lone, { signin: false }, ["path-saved"])).toEqual({ kindOn: true, hidden: ["path-saved"] });
  });

  it("turns on a lone path left hidden, as a solo can leave one of a large kind", () => {
    const lone = groupOf(["a"]);
    const path = lone.paths[0];
    expect(switchLine(path, lone, { signin: true }, [path.id])).toEqual({ kindOn: true, hidden: [] });
  });

  it("turns every path of 85 on after one row was opened, and then the kind off", () => {
    const opened = switchLine(second, group, { signin: false }, ["path-saved"]);
    expect(shownIn(group, opened.kindOn, opened.hidden)).toBe(1);
    const all = switchGroup(group, { signin: opened.kindOn }, opened.hidden);
    expect(all).toEqual({ kindOn: true, hidden: ["path-saved"] });
    expect(shownIn(group, all.kindOn, all.hidden)).toBe(85);
    expect(switchGroup(group, { signin: all.kindOn }, all.hidden)).toEqual({ kindOn: false, hidden: ["path-saved"] });
  });

  it("turns a kind that is off on with none of its paths hidden", () => {
    expect(switchGroup(group, { signin: false }, [first.id, "path-saved"])).toEqual({ kindOn: true, hidden: ["path-saved"] });
  });

  it("takes all of the kind's ids out of hidden also on a group that a filter has narrowed", () => {
    const opened = switchLine(second, group, { signin: false }, ["path-saved", "data:signin_late:a"]);
    const narrowed = { ...group, paths: group.paths.slice(5, 7) };
    expect(switchGroup(narrowed, { signin: true }, opened.hidden)).toEqual({ kindOn: true, hidden: ["path-saved", "data:signin_late:a"] });
  });
});
