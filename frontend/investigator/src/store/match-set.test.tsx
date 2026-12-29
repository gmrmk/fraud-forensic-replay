/** The open Matches as one set, built from the stores alone. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useTerminalRows } from "../components/match/terminal-rows";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import type { Decision } from "../lib/decisions";
import { verdictNode } from "../lib/verdict-fixtures";
import type { Transaction } from "../types";
import { useDecisionData } from "./decision-data";
import { useMatchSet } from "./match-set";
import { useMatches } from "./matches";
import { usePivotData } from "./pivot-data";
import { usePlayhead } from "./playhead";
import { useSchema } from "./schema";

const tx = (id: string, over: Partial<Transaction> = {}): Transaction =>
  ({ id, card_id: "card-1", mcc: "5411", terminal_id: "T-1", timestamp: "2026-05-26T10:00:00Z", is_fraud: 0, ...over }) as Transaction;

const RULE = { id: "d-1", triggerEntityIds: ["t2"] } as unknown as Decision;
const NOUNS = { holders: [{ field: "card_id", one: "card", many: "cards" }], own: ["card_id"] };

const keys = (set: ReturnType<typeof useMatchSet>) => set?.rows.map((r) => r.key);

beforeEach(() => {
  useMatches.setState({ active: null });
  useSchema.setState({ matchNouns: NOUNS });
  useDecisionData.setState({ all: [RULE] });
  useTerminalRows.setState({ rows: {}, status: { "T-1": "ok" } });
  usePivotData.setState({ transactions: [tx("t1"), tx("t2")], logins: [], accountEvents: [], transfers: [], entities: [] });
});

describe("useMatchSet", () => {
  it("is null while no Matches is open", () => {
    expect(renderHook(() => useMatchSet()).result.current).toBeNull();
  });

  it("holds the open value's rows and who holds it", () => {
    const { result } = renderHook(() => useMatchSet());
    act(() => useMatches.getState().open("mcc", "5411"));
    expect(keys(result.current)).toEqual(["auth:t1", "auth:t2"]);
    expect(result.current?.holders).toEqual([{ n: 1, noun: "card" }]);
  });

  it("is one object for every reader, and stays it while the playhead moves", () => {
    act(() => useMatches.getState().open("mcc", "5411"));
    const first = renderHook(() => useMatchSet());
    const second = renderHook(() => useMatchSet());
    const set = first.result.current;
    expect(second.result.current).toBe(set);
    act(() => usePlayhead.setState({ playhead: 12345 }));
    first.rerender();
    expect(first.result.current).toBe(set);
  });

  it("takes in a terminal's rows of other cards when they arrive", () => {
    const { result } = renderHook(() => useMatchSet());
    act(() => useMatches.getState().open("terminal_id", "T-1"));
    expect(keys(result.current)).toEqual(["auth:t1", "auth:t2"]);
    act(() => useTerminalRows.setState({ rows: { "T-1": [tx("t1"), tx("t9", { card_id: "card-2" })] } }));
    expect(keys(result.current)).toEqual(["auth:t1", "auth:t2", "auth:t9"]);
    expect(result.current?.holders).toEqual([{ n: 2, noun: "cards" }]);
  });

  it("builds the set anew when the records, the decisions or the words of who holds a value change", () => {
    const { result } = renderHook(() => useMatchSet());
    act(() => useMatches.getState().open("mcc", "5411"));
    let held = result.current;
    act(() => usePivotData.setState({ transactions: [tx("t1")] }));
    expect(result.current).not.toBe(held);
    expect(keys(result.current)).toEqual(["auth:t1"]);
    held = result.current;
    act(() => useDecisionData.setState({ all: [] }));
    expect(result.current).not.toBe(held);
    held = result.current;
    act(() => useSchema.setState({ matchNouns: null }));
    expect(result.current).not.toBe(held);
    expect(result.current?.holders).toEqual([]);
  });

  it("holds a rule's matches, and is null for a rule no decision has", () => {
    const { result } = renderHook(() => useMatchSet());
    act(() => useMatches.getState().openRule("d-1"));
    expect(keys(result.current)).toEqual(["auth:t2"]);
    act(() => useMatches.getState().openRule("d-gone"));
    expect(result.current).toBeNull();
  });

  it("holds a tag's decisions, and is built anew when the story's kinds arrive", () => {
    useSchema.setState({ nodes: [] });
    usePivotData.setState({ entities: [manifestRowToEntity(verdictNode, { id: "d1", state: "PASS", worked: "t1", when: "2026-05-26T11:00:00Z" })] });
    const { result } = renderHook(() => useMatchSet());
    act(() => useMatches.getState().openTag(["d1"]));
    expect(result.current).toMatchObject({ noun: "events" });
    act(() => useSchema.setState({ nodes: [verdictNode] }));
    expect(result.current).toMatchObject({ noun: "decisions" });
    expect(keys(result.current)).toEqual(["verdict_export:d1"]);
    expect(result.current?.keys.has("auth:t1")).toBe(true);
  });
});
