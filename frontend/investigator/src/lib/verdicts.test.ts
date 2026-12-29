import { describe, it, expect } from "vitest";
import { decisionOf, isOverlayNode, overlaysOf, standingDecisions, statusAddsInformation } from "./verdicts";
import { manifestRowToEntity } from "./adapters/manifest-row";
import { plainNode, verdictNode } from "./verdict-fixtures";

const dec = (id: string, state: string, finding: string, when: string, acct = "a1") =>
  manifestRowToEntity(verdictNode, { id, state, finding, memo: "m", who: "analyst", subject: "S", acct, worked: "ev-7", when, y: 1, x: 2 });

describe("verdict readers", () => {
  it("an overlay node is one that declares a decision mapping", () => {
    expect([verdictNode, plainNode].map(isOverlayNode)).toEqual([true, false]);
  });

  it("reads a decision through the mapping: word from the outcome, tone from the status, the event it worked", () => {
    const d = decisionOf(dec("d1", "FAIL", "COLLUSION", "2026-06-09T09:40:00-05:00"), verdictNode)!;
    expect(d).toMatchObject({ tone: "fail", status: "FAIL", word: "COLLUSION", actor: "analyst", target: "S", keyField: "acct", key: "a1", events: ["ev-7"], atRaw: "2026-06-09T09:40:00-05:00" });
    expect(decisionOf(dec("d2", "pass", "PASSED", "2026-06-09T09:41:00-05:00"), verdictNode)!.tone).toBe("pass");
    expect(decisionOf(dec("d3", "WAITING", "WAITING", "2026-06-09T09:42:00-05:00"), verdictNode)!.tone).toBe("wait");
  });

  it("a decision lists every event it worked: one id, a list of ids, or none", () => {
    const working = (worked: unknown) =>
      decisionOf(manifestRowToEntity(verdictNode, { id: "d9", state: "FAIL", finding: "ATO", acct: "a1", worked, when: "2026-06-09T09:40:00-05:00", y: 1, x: 2 }), verdictNode)!.events;
    expect(working(["ev-7", "ev-9"])).toEqual(["ev-7", "ev-9"]);
    expect(working("ev-7")).toEqual(["ev-7"]);
    expect([working(""), working(null), working(undefined), working([])]).toEqual([[], [], [], []]);
  });

  it("an unknown status is flagged as unknown and keeps its own word", () => {
    expect(decisionOf(dec("d4", "ESCALATED", "REVIEW", "2026-06-09T09:43:00-05:00"), verdictNode)).toMatchObject({ tone: "unknown", word: "REVIEW" });
  });

  it("a node without a mapping reads as null", () => {
    expect(decisionOf(dec("d1", "FAIL", "ATO", "2026-06-09T09:40:00-05:00"), plainNode)).toBeNull();
  });

  it("overlaysOf reads a pack's decisions in time order", () => {
    const a = dec("d2", "PASS", "PASSED", "2026-06-09T10:00:00-05:00");
    const b = dec("d1", "FAIL", "ATO", "2026-06-09T09:00:00-05:00");
    expect(overlaysOf([a, b], [verdictNode]).map((d) => d.id)).toEqual(["d1", "d2"]);
  });
});

describe("statusAddsInformation", () => {
  it.each([
    ["PASSED", "PASS", false],
    ["WAITING", "WAITING", false],
    ["passed", " pass ", false],
    ["ATO", "", false],
    ["ATO", "   ", false],
    ["ATO", "FAIL", true],
    ["FRAUD", "FAIL", true],
    ["KEY TAKEOVER", "FAIL", true],
    [" PASSED ", "PASS", false],
    ["BYPASS", "PASS", true],
  ])("word %j beside status %j adds information: %j", (word, status, adds) => {
    expect(statusAddsInformation(word, status)).toBe(adds);
  });
});

describe("standingDecisions", () => {
  const made = (id: string, at: number, events: string[]) =>
    ({ ...decisionOf(dec(id, "FAIL", "ATO", "2026-06-09T09:40:00-05:00"), verdictNode)!, at, events });
  const stands = (list: ReturnType<typeof made>[], at: number) => standingDecisions(list, at).map((d) => d.id);

  it("a later decision on the same event replaces the earlier one", () => {
    expect(stands([made("d1", 10, ["e1"]), made("d2", 20, ["e1"])], 30)).toEqual(["d2"]);
    expect(stands([made("d2", 20, ["e1"]), made("d1", 10, ["e1"])], 30)).toEqual(["d2"]);
  });

  it("before the later one's moment the earlier one stands", () => {
    expect(stands([made("d1", 10, ["e1"]), made("d2", 20, ["e1"])], 19)).toEqual(["d1"]);
  });

  it("a decision that names two events stands while it is the latest on one of them", () => {
    const list = [made("d1", 10, ["e1", "e2"]), made("d2", 20, ["e1"]), made("d3", 30, ["e2"])];
    expect(stands(list, 25)).toEqual(["d1", "d2"]);
    expect(stands(list, 35)).toEqual(["d2", "d3"]);
  });

  it("a decision that names no event stands once it is reached", () => {
    const list = [made("d1", 10, []), made("d2", 20, [])];
    expect(stands(list, 9)).toEqual([]);
    expect(stands(list, 30)).toEqual(["d1", "d2"]);
  });

  it("of two at one moment the later in the list stands", () => {
    expect(stands([made("d1", 10, ["e1"]), made("d2", 10, ["e1"])], 10)).toEqual(["d2"]);
    expect(stands([made("d2", 10, ["e1"]), made("d1", 10, ["e1"])], 10)).toEqual(["d1"]);
  });
});
