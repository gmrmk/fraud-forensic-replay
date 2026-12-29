/**
 * The count on an attribute is the number in the head of its Matches, and a terminal's count is over all cards.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, renderHook, screen, act } from "@testing-library/react";
import { AuthInspector } from "../inspector/AuthInspector";
import { FieldMatchBadge } from "./FieldMatchBadge";
import { useTerminalRows } from "./terminal-rows";
import { useMatches } from "../../store/matches";
import { useMatchSet } from "../../store/match-set";
import { usePivotData } from "../../store/pivot-data";
import { manifestRowToEntity } from "../../lib/adapters/manifest-row";
import type { ScenarioNode } from "../../lib/scenarios";
import type { Transaction } from "../../types";

const tx = (id: string, terminal: string, more: Partial<Transaction> = {}): Transaction =>
  ({
    id, card_id: "card-1", timestamp: `2026-05-2${id.length}T10:00:00-05:00`, amount: 10, currency: "USD",
    merchant_name: "Shop", merchant_country: "US", merchant_lat: 29, merchant_lng: -95, mcc: "5411",
    category: "grocery", pos_entry_mode: "chip", terminal_id: terminal, acquirer: "Acq", auth_source: "issuer",
    auth_response_code: "00", network_ref_number: "N", is_card_present: 1, is_3ds: 0, is_fraud: 0,
    risk_score: 0, balance_after: 0, status: "approved", ...more,
  }) as unknown as Transaction;

const decisionNode: ScenarioNode = {
  kind: "decision", label: "Decision", palette: "#fff", source: "json", coords: null,
  timestamp: "at", primary: "${id}", pivotable: ["card_id"],
};
const overlay = manifestRowToEntity(decisionNode, { id: "d1", at: "2026-05-27T10:00:00-05:00", card_id: "card-1" });

const fetchMock = vi.fn();
const answer = (rows: Transaction[]) => Promise.resolve({ ok: true, json: () => Promise.resolve(rows) });
const badge = (field: string) => screen.queryByRole("button", { name: new RegExp(`^Open matches for ${field}=`) });

beforeEach(() => {
  fetchMock.mockReset().mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("fetch", fetchMock);
  useTerminalRows.setState({ rows: {}, status: {} });
  useMatches.setState({ active: null });
  usePivotData.setState({ transactions: [], logins: [], accountEvents: [], transfers: [], entities: [] });
});
afterEach(() => void vi.unstubAllGlobals());

describe("the count on an attribute", () => {
  it("is the number of rows of its open Matches, a story's own records among them", () => {
    const transactions = [tx("a", "T1"), tx("bb", "T1")];
    usePivotData.setState({ transactions, entities: [overlay] });
    render(<AuthInspector tx={transactions[0]} transactions={transactions} />);
    act(() => useMatches.getState().open("card_id", "card-1"));
    const set = renderHook(() => useMatchSet()).result.current;
    expect(set?.rows).toHaveLength(3);
    expect(badge("card_id")?.textContent).toBe("×3");
  });
});

describe("a terminal's count", () => {
  // The terminal once and eight others twice each: nothing apart on this card alone.
  const own = [tx("a", "T1"), ...["T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9"].flatMap((t) => [1, 2].map((i) => tx(`${t}-${i}`, t)))];
  const elsewhere = [1, 2, 3, 4].map((i) => tx(`x${i}`, "T1", { card_id: "card-2" }));
  const show = () => {
    usePivotData.setState({ transactions: own });
    render(<FieldMatchBadge field="terminal_id" value="T1" />);
  };

  it("asks for the rows at once and stands empty while they are awaited", () => {
    show();
    expect(fetchMock).toHaveBeenCalledWith("/api/transactions?terminal_id=T1");
    expect(badge("terminal_id")).toBeNull();
  });

  it("counts every card, and is red by that count", async () => {
    fetchMock.mockReturnValue(answer([own[0], ...elsewhere]));
    show();
    await act(async () => {});
    expect(badge("terminal_id")?.textContent).toBe("×5");
    expect(badge("terminal_id")?.getAttribute("data-tone")).toBe("red");
  });

  it("counts this card's rows when the read fails", async () => {
    fetchMock.mockReturnValue(Promise.resolve({ ok: false, status: 500 }));
    show();
    await act(async () => {});
    expect(badge("terminal_id")?.textContent).toBe("×1");
    expect(badge("terminal_id")?.getAttribute("data-tone")).toBe("cyan");
  });

  it("asks for nothing without a terminal", () => {
    render(<FieldMatchBadge field="terminal_id" value="" />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
