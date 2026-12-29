/** What stays lit: the open match set, else the stops of the picked path, else everything. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePathSession } from "../components/paths/path-session";
import { makePath } from "../lib/notes/test-fixtures";
import type { Transaction } from "../types";
import { useLitKeys } from "./lit";
import { useMarksStore } from "./marks";
import { useMatches } from "./matches";
import { usePivotData } from "./pivot-data";

const tx = (id: string, mcc: string): Transaction => ({ id, mcc, timestamp: "2026-05-26T10:00:00Z", is_fraud: 0 }) as Transaction;
const path = makePath({ id: "p-1", stops: [{ kind: "auth", id: "t2" }, { kind: "login", id: "l1" }] });

beforeEach(() => {
  useMatches.setState({ active: null });
  usePathSession.setState({ hidden: [], picked: null, shown: null });
  useMarksStore.setState({ paths: [path] });
  usePivotData.setState({ transactions: [tx("t1", "5411"), tx("t2", "5814")], logins: [], accountEvents: [], transfers: [], entities: [] });
});

describe("useLitKeys", () => {
  it("is null, everything lit, with nothing open and nothing picked, though the list falls back to a path", () => {
    expect(renderHook(() => useLitKeys()).result.current).toBeNull();
  });

  it("is the picked path's stops", () => {
    const { result, rerender } = renderHook(() => useLitKeys());
    act(() => usePathSession.getState().pick("p-1"));
    expect([...result.current!]).toEqual(["auth:t2", "login:l1"]);
    const held = result.current;
    rerender();
    expect(result.current).toBe(held);
  });

  it("is the open match set over a picked path, and the path's again after the close", () => {
    const { result } = renderHook(() => useLitKeys());
    act(() => usePathSession.getState().pick("p-1"));
    act(() => useMatches.getState().open("mcc", "5411"));
    expect([...result.current!]).toEqual(["auth:t1"]);
    act(() => useMatches.getState().close());
    expect([...result.current!]).toEqual(["auth:t2", "login:l1"]);
  });
});
