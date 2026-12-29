import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { SrAnnouncer } from "./SrAnnouncer";
import { useDecisionData } from "../store/decision-data";
import { useMatches } from "../store/matches";
import { usePivotData } from "../store/pivot-data";
import { usePlayhead } from "../store/playhead";
import { useSelection } from "../store/selection";
import type { Decision } from "../lib/decisions";
import type { Transaction } from "../types";

const T0 = Date.parse("2026-05-25T10:00:00Z");
const visit = (n: number) =>
  ({ id: `tx-${n}`, mcc: "5812", timestamp: new Date(T0 + n * 60_000).toISOString(), amount: 1, is_fraud: 0 }) as unknown as Transaction;
const said = () => screen.getByRole("status").textContent;
const moveTo = (n: number) => act(() => usePlayhead.setState({ playhead: T0 + n * 60_000 }));

describe("SrAnnouncer", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    useSelection.setState({ selected: null });
    useDecisionData.setState({ all: [] });
    usePivotData.setState({ transactions: [visit(1), visit(2), visit(3)], logins: [], accountEvents: [], transfers: [], entities: [] });
    usePlayhead.setState({ playhead: T0 + 60_000, isPlaying: false, isScrubbing: false });
  });

  it("is a polite status region, silent on mount", () => {
    render(<SrAnnouncer />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(said()).toBe("");
  });

  it("says the head when Matches open, and that they closed", () => {
    render(<SrAnnouncer />);
    act(() => useMatches.getState().open("mcc", "5812"));
    expect(said()).toBe("MCC 5812, 3 matches");
    act(() => useMatches.getState().close());
    expect(said()).toBe("Matches closed");
  });

  it("names the kind where the matches are of one kind", () => {
    render(<SrAnnouncer />);
    act(() => useMatches.getState().open("mcc", "5812", "auth"));
    expect(said()).toMatch(/^MCC 5812, \w+, 3 matches$/);
  });

  it("says the new place at a step", () => {
    render(<SrAnnouncer />);
    act(() => useMatches.getState().open("mcc", "5812"));
    moveTo(2);
    expect(said()).toBe("Match 2 of 3");
  });

  it("says nothing while the case plays, and the place once it stops", () => {
    render(<SrAnnouncer />);
    act(() => useMatches.getState().open("mcc", "5812"));
    act(() => usePlayhead.setState({ isPlaying: true }));
    moveTo(3);
    expect(said()).toBe("MCC 5812, 3 matches");
    act(() => usePlayhead.setState({ isPlaying: false }));
    expect(said()).toBe("Match 3 of 3");
  });

  it("names a rule's Matches by its verdict", () => {
    useDecisionData.setState({ all: [{ id: "decision:r:1", verdict: "REVIEW", triggerEntityIds: ["tx-1"] } as unknown as Decision] });
    render(<SrAnnouncer />);
    act(() => useMatches.getState().openRule("decision:r:1"));
    expect(said()).toBe("Review, 1 event");
  });

  it("counts a tag's records, and says no place, because no step walks them", () => {
    render(<SrAnnouncer />);
    act(() => useMatches.getState().openTag(["tx-1", "tx-2"]));
    expect(said()).toBe("2 events");
    moveTo(2);
    expect(said()).toBe("2 events");
    act(() => useMatches.getState().close());
    expect(said()).toBe("Matches closed");
  });
});
