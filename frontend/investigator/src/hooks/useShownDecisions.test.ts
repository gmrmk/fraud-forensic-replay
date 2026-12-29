/** The one list of decisions that the globe's tags and the strip's steps read. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useShownDecisions } from "./useShownDecisions";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import { recordNode, verdictNode } from "../lib/verdict-fixtures";
import { useLayers } from "../store/layers";
import { usePivotData } from "../store/pivot-data";
import { usePlayhead } from "../store/playhead";
import { useSchema } from "../store/schema";
import { useSelection } from "../store/selection";
import { useSolo } from "../store/solo";

const T = (hm: string) => `2026-06-09T${hm}:00-05:00`;
const dec = (id: string, acct: string, when: string, worked: string) =>
  manifestRowToEntity(verdictNode, { id, state: "FAIL", finding: "ATO", memo: id, acct, worked, when: T(when), y: 30, x: -90 });
const rec = (id: string, acct: string) => manifestRowToEntity(recordNode, { id, acct, gadget: "g", when: T("07:00"), y: 30, x: -90 });
const entities = [dec("d2", "a2", "10:00", "r2"), dec("d1", "a1", "09:00", "r1"), rec("r1", "a1"), rec("r2", "a2")];
const ids = (list: readonly { id: string }[]) => list.map((d) => d.id);

beforeEach(() => {
  useSchema.setState({ nodes: [recordNode, verdictNode] });
  usePivotData.setState({ entities });
  useLayers.setState({ hiddenKinds: [], hiddenValues: {} });
  useSelection.setState({ selected: null });
  useSolo.setState({ solo: null });
});

describe("useShownDecisions", () => {
  it("lists every decision in time order, and keeps the same list across a tick of the clock", () => {
    const { result } = renderHook(() => useShownDecisions());
    expect(ids(result.current.all)).toEqual(["d1", "d2"]);
    expect(ids(result.current.decisions)).toEqual(["d1", "d2"]);
    expect(result.current.shownEntities).toBe(entities);
    const before = result.current.decisions;
    act(() => usePlayhead.setState({ playhead: Date.parse(T("09:30")) }));
    expect(result.current.decisions).toBe(before);
  });

  it("leaves out what Layers hides, and keeps it in the list of all", () => {
    useLayers.setState({ hiddenKinds: [verdictNode.kind] });
    const { result } = renderHook(() => useShownDecisions());
    expect(ids(result.current.decisions)).toEqual([]);
    expect(ids(result.current.all)).toEqual(["d1", "d2"]);
  });

  it("leaves out what a solo leaves out, and keeps it in the list of all", () => {
    useSolo.setState({ solo: { field: "acct", value: "a2" } });
    const { result } = renderHook(() => useShownDecisions());
    expect(ids(result.current.decisions)).toEqual(["d2"]);
    expect(ids(result.current.all)).toEqual(["d1", "d2"]);
  });
});
