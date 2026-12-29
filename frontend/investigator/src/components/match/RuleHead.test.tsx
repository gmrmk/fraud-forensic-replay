/** The head of a rule's window: its fixed description, then what it measured, each limit beside its value. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { Decision } from "../../lib/decisions";
import type { PivotContext } from "../../lib/matches";
import type { Transaction } from "../../types";
import { RuleHead } from "./RuleHead";
import { useTerminalRows } from "./terminal-rows";

const visit = (id: string) => ({ id, card_id: "c", terminal_id: "T-1", timestamp: "2026-05-04T10:00:00Z", merchant_name: "Pump", amount: 40, is_fraud: 0 }) as unknown as Transaction;
const context: PivotContext = { transactions: [visit("a"), visit("b")], logins: [], places: [] };
const decision = (over: Partial<Decision> = {}): Decision => ({
  id: "d", rule: { id: "r", label: "r", kind: "k", sop: { what: "The card was used in two places." } },
  subjectPathKind: "auth", triggerEntityIds: [], verdict: "R", decision: "REVIEW", severity: 1,
  thresholds: [{ label: "Speed needed", actual: "675 mph", bound: "over 600 mph" }],
  inputs: [{ label: "Time between", value: "9h 41m" }],
  ...over,
});

afterEach(() => {
  vi.unstubAllGlobals();
  useTerminalRows.setState({ rows: {}, status: {} });
});

describe("RuleHead", () => {
  it("prints the description, then each value with its limit beside it, then the values without one", () => {
    const { container } = render(<RuleHead decision={decision()} context={context} />);
    const text = container.textContent ?? "";
    const at = ["The card was used in two places.", "Speed needed", "675 mph", "over 600 mph", "Time between"].map((s) => text.indexOf(s));
    expect(at.every((i) => i >= 0), text).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("a name, its value and its limit stand in three columns, so a long name breaks in its own and moves no value", () => {
    render(<RuleHead decision={decision()} context={context} />);
    const value = screen.getByText("675 mph");
    expect([...value.parentElement!.children].map((c) => c.textContent)).toEqual(["Speed needed:", "675 mph", "over 600 mph"]);
    expect(value.parentElement!.className).toContain("grid-cols-[minmax(min-content,1fr)_auto_max-content]");
    expect(value.className).not.toContain("whitespace-nowrap");
  });

  it("a rule without a description prints none, and no empty line for it", () => {
    const { container } = render(<RuleHead decision={decision({ rule: { id: "r", label: "r", kind: "k" } })} context={context} />);
    expect(container.querySelector("p")).toBeNull();
    expect(screen.getByText("675 mph")).toBeInTheDocument();
  });

  it("a value that names a column carries its count, and one that does not has none", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false } as Response)));
    const { container } = render(
      <RuleHead decision={decision({ inputs: [{ label: "Terminal", value: "T-1", field: "terminal_id" }, { label: "Dates of use", value: "May 4" }] })} context={context} />,
    );
    // A terminal's count stands once the read of all cards has answered.
    await act(async () => {});
    const counts = [...container.querySelectorAll("[data-badge]")].map((b) => b.textContent);
    expect(counts).toEqual(["×2"]);
  });

  it("a column the app cannot match gets no count", () => {
    const { container } = render(<RuleHead decision={decision({ inputs: [{ label: "Key", value: "k-1", field: "no_such_column" }] })} context={context} />);
    expect(container.querySelector("[data-badge]")).toBeNull();
  });
});
