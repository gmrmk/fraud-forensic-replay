/** Which of the investigator's marks give way to a path's circle: a record never has both, and never neither. */
import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useMarkViews } from "./useMarkViews";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD, SCENARIO } from "../notes/test-support";
import { usePathSession } from "../paths/path-session";
import { dataPathId, type DataPath } from "../../lib/data-paths";
import { makeNode, makePath } from "../../lib/notes/test-fixtures";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useMatches } from "../../store/matches";
import { usePlayhead } from "../../store/playhead";
import { useTheme } from "../../store/theme";

const LOOKUP = lookupFromContext(CONTEXT);
const OTHER = { kind: RECORD.kind, id: "other" };
const DATA: DataPath = {
  ...makePath({ id: dataPathId(RECORD.kind, "x"), name: "x", scenario: SCENARIO, stops: [RECORD, OTHER] }), kind: RECORD.kind, countries: [], miles: 0,
};

beforeEach(() => {
  useTheme.setState({ theme: "dark", color: "neon" });
  usePathSession.setState({ draft: null, hidden: [], chosen: null, shown: null, picked: null, pointed: null });
  useMatches.setState({ active: null });
  useDataPaths.getState().set([DATA], [DATA]);
  useLayers.setState({ pathKinds: { [RECORD.kind]: true }, hiddenKinds: [] });
  useMarksStore.setState({ scenario: SCENARIO, paths: [], nodes: [makeNode({ scenario: SCENARIO, record: RECORD, disposition: "fail" })] });
  usePlayhead.setState({ playhead: NOTE_TIME, minTime: NOTE_TIME - 1000, maxTime: NOTE_TIME + 1000 });
});

const globe = (r: { current: ReturnType<typeof useMarkViews> }) => r.current.views.map((v) => v.globe);
const matches = (open: boolean) => act(() => useMatches.setState({ active: open ? { mode: "rule", decisionId: "d" } : null }));

describe("useMarkViews beside the circles of a path", () => {
  it("a stop of a picked path of the data loses its own mark on the globe, and has it back once the path is let go", () => {
    const { result } = renderHook(() => useMarkViews(LOOKUP));
    const own = globe(result);
    expect(own).toHaveLength(1);
    expect(own[0]).not.toBe("none");
    act(() => usePathSession.setState({ picked: DATA.id }));
    expect(globe(result).filter((g) => g !== "none")).toEqual([]);
    act(() => usePathSession.setState({ picked: null }));
    expect(globe(result)).toEqual(own);
  });

  it("a stop of a saved path beside the picked one has its own mark: only the picked path has circles", () => {
    const third = { kind: RECORD.kind, id: "third" };
    const alone = { ...DATA, stops: [OTHER, third] };
    useDataPaths.getState().set([alone], [alone]);
    useMarksStore.setState({ paths: [makePath({ scenario: SCENARIO, stops: [RECORD, OTHER] })] });
    const { result } = renderHook(() => useMarkViews(LOOKUP));
    expect(globe(result).filter((g) => g !== "none")).toEqual([]);
    act(() => usePathSession.setState({ picked: alone.id }));
    expect(globe(result).filter((g) => g !== "none")).toHaveLength(1);
  });

  it("while Matches is open the circles rest, so the mark is back; the draft's circles stay and it gives way to them", () => {
    useMarksStore.setState({ paths: [makePath({ scenario: SCENARIO, stops: [RECORD, OTHER] })] });
    const { result } = renderHook(() => useMarkViews(LOOKUP));
    expect(globe(result).filter((g) => g !== "none")).toEqual([]);
    matches(true);
    expect(globe(result).filter((g) => g !== "none")).toHaveLength(1);
    act(() => usePathSession.getState().start("Path 2"));
    act(() => void usePathSession.getState().addStop(RECORD));
    expect(globe(result).filter((g) => g !== "none")).toEqual([]);
  });
});
