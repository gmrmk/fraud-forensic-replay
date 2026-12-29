import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TransferInspector } from "./TransferInspector";
import { useMatches } from "../../store/matches";
import type { Transfer } from "../../types";
import { usePivotData } from "../../store/pivot-data";

function makeTransfer(overrides: Partial<Transfer> = {}): Transfer {
  return {
    id: "tr_test_1",
    account_id: "acct_test_1",
    timestamp: "2026-06-08T16:30:00Z",
    amount: 250.0,
    payee_id: "payee_test_1",
    rail: "tamsinmere",
    status: "sent",
    decline_reason: null,
    session_id: "sess_tr_test",
    is_fraud: 0,
    ...overrides,
  };
}

describe("TransferInspector session button", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("opens the session's Matches on click, reflects aria-pressed, and closes them on the next", () => {
    const transfer = makeTransfer();
    render(<TransferInspector transfer={transfer} />);

    const button = screen.getByRole("button", { name: "Open session thread sess_tr_test" });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(button);
    expect(useMatches.getState().active).toMatchObject({ mode: "field", field: "session_id", value: "sess_tr_test" });
    expect(button.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(button);
    expect(useMatches.getState().active).toBeNull();
  });

  it("has a clip-safe keyboard focus indicator (inset ring survives the truncate wrapper's overflow:hidden)", () => {
    const transfer = makeTransfer();
    render(<TransferInspector transfer={transfer} />);

    const button = screen.getByRole("button", { name: "Open session thread sess_tr_test" });
    expect(button.className).toContain("focus:outline-none");
    expect(button.className).toContain("focus-visible:ring-1");
    expect(button.className).toContain("focus-visible:ring-inset");
    expect(button.className).toContain("focus-visible:ring-accent");
  });
});

describe("TransferInspector refused money", () => {
  it("strikes a blocked amount and adds no word, because the Status row gives it", () => {
    const { container } = render(<TransferInspector transfer={makeTransfer({ amount: 3800, status: "blocked" })} />);
    const struck = container.querySelector("s");
    expect(struck?.textContent).toBe("$3,800.00");
    expect(struck?.parentElement?.textContent).toBe("$3,800.00");
  });

  it("leaves a sent amount unmarked", () => {
    const { container } = render(<TransferInspector transfer={makeTransfer({ amount: 3800 })} />);
    expect(container.querySelector("s")).toBeNull();
    expect(screen.getByText("$3,800.00")).toBeInTheDocument();
  });
});

// Ship list entry 30: every attribute row starts with the library icon of its field id, inside the
// label's own span and before its words.
describe("TransferInspector row icons", () => {
  it("every attribute row starts with its icon, with the Status plate of a blocked transfer", () => {
    const { container } = render(
      <TransferInspector transfer={makeTransfer({ status: "blocked", decline_reason: "velocity_limit" })} />,
    );
    const labels = container.querySelectorAll("span.float-left");
    expect(labels.length).toBe(6);
    for (const label of labels) expect(label.querySelector("svg.lucide"), label.textContent ?? "").not.toBeNull();
    const TABLE: readonly (readonly [string, string])[] = [
      ["Time", "clock"],
      ["Amount", "banknote"],
      ["Payee", "contact"],
      ["Rail", "train-track"],
      ["Status", "toggle-right"],
      ["Session", "cookie"],
    ];
    for (const [label, icon] of TABLE) {
      // An attribute that has Matches carries its icon inside a button.
      const head = (screen.getByText(label).parentElement as HTMLElement).firstElementChild as Element;
      const first = head.matches("button") ? (head.firstElementChild as Element) : head;
      expect(first.classList.contains(`lucide-${icon}`), `${label} -> ${icon}`).toBe(true);
    }
  });
});

describe("TransferInspector payee", () => {
  it("prints the payee's name where the row holds one", () => {
    render(<TransferInspector transfer={makeTransfer({ payee_name: "Sable Row Holdings" })} />);
    expect(screen.getByText("Sable Row Holdings")).toBeInTheDocument();
    expect(screen.queryByText("payee_test_1")).toBeNull();
  });

  it("prints the payee id when the row holds no name", () => {
    for (const payee_name of [undefined, null]) {
      const { unmount } = render(<TransferInspector transfer={makeTransfer({ payee_name })} />);
      expect(screen.getByText("payee_test_1")).toBeInTheDocument();
      unmount();
    }
  });
});

describe("TransferInspector payee bank", () => {
  it("prints the payee's bank under one label", () => {
    render(<TransferInspector transfer={makeTransfer({ payee_bank: "First Newark Savings" })} />);
    expect(screen.getByText("First Newark Savings").closest("div")?.textContent).toMatch(/^Bank:\s+First Newark Savings$/);
  });

  it("has no bank row when the row names no bank", () => {
    for (const payee_bank of [undefined, null]) {
      const { unmount } = render(<TransferInspector transfer={makeTransfer({ payee_bank })} />);
      expect(screen.queryByText("Bank")).toBeNull();
      unmount();
    }
  });
});

describe("TransferInspector matches", () => {
  beforeEach(() => useMatches.setState({ active: null }));

  it("counts the payee and the rail, and names the rail once", () => {
    const transfer = makeTransfer({ payee_name: "Harbor Supply" });
    usePivotData.setState({ transfers: [transfer, makeTransfer({ id: "tr_test_2" })] });
    const { container } = render(<TransferInspector transfer={transfer} />);
    expect(screen.getByRole("button", { name: "Open matches for payee_id=payee_test_1 (2 matches)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open matches for rail=tamsinmere (2 matches)" })).toBeInTheDocument();
    expect(container.textContent?.match(/Tamsinmere/g)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Matches for Rail" }));
    expect(useMatches.getState().active).toMatchObject({ field: "rail", value: "tamsinmere" });
  });
});
