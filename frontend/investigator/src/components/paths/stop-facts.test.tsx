/** The facts of a stop follow the two stores, and hold still while neither changes. */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { makeNode, makeNote } from "../../lib/notes/test-fixtures";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { useStopFacts } from "./stop-facts";

const marks = useMarksStore.getState();
const notes = useNotesStore.getState();
afterEach(() => {
  useMarksStore.setState(marks, true);
  useNotesStore.setState(notes, true);
});

describe("useStopFacts", () => {
  it("reads the decision from the marks and the words from the notes, and follows both", () => {
    const record = { kind: "auth", id: "tx-1" };
    useMarksStore.setState({ scenario: "card-fraud", nodes: [makeNode({ record, disposition: "wait" })] });
    useNotesStore.setState({ scenario: "card-fraud", notes: [] });
    const { result, rerender } = renderHook(() => useStopFacts());
    const first = result.current;
    expect(first(record)).toEqual({ disposition: "wait", category: null, pinned: false, notes: [] });
    rerender();
    expect(result.current).toBe(first);
    act(() => useNotesStore.setState({ notes: [makeNote({ link: record })] }));
    expect(result.current(record).notes).toHaveLength(1);
  });

  it("takes the notes' story while the marks have not loaded", () => {
    const record = { kind: "auth", id: "tx-1" };
    useMarksStore.setState({ scenario: null, nodes: [] });
    useNotesStore.setState({ scenario: "card-fraud", notes: [makeNote({ link: record })] });
    expect(renderHook(() => useStopFacts()).result.current(record).notes).toHaveLength(1);
  });
});
