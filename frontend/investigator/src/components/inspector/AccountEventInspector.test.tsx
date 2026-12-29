import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AccountEventInspector } from "./AccountEventInspector";
import { useMatches } from "../../store/matches";
import { usePivotData } from "../../store/pivot-data";
import { TransferInspector } from "./TransferInspector";
import type { AccountEvent, Transfer } from "../../types";
import { act as press } from "@testing-library/react";
import { useClockForm } from "../../store/clock-form";

function makeEvent(overrides: Partial<AccountEvent> = {}): AccountEvent {
  return {
    id: "ae_test_1",
    account_id: "acct_test_1",
    timestamp: "2026-06-08T16:00:00Z",
    kind: "profile_change",
    field: "email",
    old_value: "priya@tealmoor.example",
    new_value: "drain@sentrypine.example",
    payee_id: null,
    session_id: "sess_ae_test",
    is_fraud: 0,
    ...overrides,
  };
}

describe("AccountEventInspector status", () => {
  it("prints no Status row and no BLOCKED for a flagged profile change", () => {
    const { container } = render(<AccountEventInspector event={makeEvent({ is_fraud: 1 })} />);
    expect(screen.queryByText("Status")).toBeNull();
    expect(container.textContent).not.toContain("Status");
    expect(container.textContent).not.toContain("BLOCKED");
  });

  it("prints no Status row and no BLOCKED for a flagged payee add", () => {
    const { container } = render(
      <AccountEventInspector
        event={makeEvent({ kind: "payee_add", field: null, old_value: null, new_value: null, payee_id: "payee_test_9", is_fraud: 1 })}
      />,
    );
    expect(container.textContent).toContain("payee_test_9");
    expect(container.textContent).not.toContain("Status");
    expect(container.textContent).not.toContain("BLOCKED");
  });

  it("prints the bank of a new payee, and no bank row when the row names none", () => {
    const added = { kind: "payee_add", field: null, old_value: null, new_value: null, payee_id: "payee_test_9" } as const;
    const { unmount } = render(<AccountEventInspector event={makeEvent({ ...added, payee_bank: "First Newark Savings" })} />);
    expect(screen.getByText("First Newark Savings").closest("div")?.textContent).toMatch(/^Bank:\s+First Newark Savings$/);
    unmount();
    for (const payee_bank of [undefined, null]) {
      const none = render(<AccountEventInspector event={makeEvent({ ...added, payee_bank })} />);
      expect(screen.queryByText("Bank")).toBeNull();
      none.unmount();
    }
  });

  it("prints an unflagged profile change: time, old and new value, session", () => {
    const { container } = render(<AccountEventInspector event={makeEvent()} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Profile Change");
    expect(text).toContain("Time");
    expect(text).toContain("Old email");
    expect(text).toContain("p\u2022\u2022\u2022@tealmoor.example");
    expect(text).toContain("d\u2022\u2022\u2022@sentrypine.example");
    expect(screen.getByRole("button", { name: "Open session thread sess_ae_test" })).toBeTruthy();
    expect(text).not.toContain("Status");
  });

  it("prints a flagged event exactly as it prints an unflagged one: the flag changes nothing in this Inspector", () => {
    const flagged = render(<AccountEventInspector event={makeEvent({ is_fraud: 1 })} />);
    const flaggedText = flagged.container.textContent;
    flagged.unmount();
    const plain = render(<AccountEventInspector event={makeEvent({ is_fraud: 0 })} />);
    expect(flaggedText).toBe(plain.container.textContent);
  });

  it("leaves the transfer's Inspector alone: a blocked transfer still prints its own status and reason", () => {
    const transfer: Transfer = {
      id: "tr_test_1",
      account_id: "acct_test_1",
      timestamp: "2026-06-08T16:30:00Z",
      amount: 250,
      payee_id: "payee_test_1",
      rail: "wire",
      status: "blocked",
      decline_reason: "velocity_limit",
      session_id: "sess_tr_test",
      is_fraud: 1,
    };
    const { container } = render(<TransferInspector transfer={transfer} />);
    expect(container.textContent).toContain("Status");
    expect(container.textContent).toContain("Blocked, velocity limit");
  });
});

describe("AccountEventInspector session button", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("opens the session's Matches on click, reflects aria-pressed, and closes them on the next", () => {
    render(<AccountEventInspector event={makeEvent()} />);

    const button = screen.getByRole("button", { name: "Open session thread sess_ae_test" });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(button);
    expect(useMatches.getState().active).toMatchObject({ mode: "field", field: "session_id", value: "sess_ae_test" });
    expect(button.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(button);
    expect(useMatches.getState().active).toBeNull();
  });

  it("has a clip-safe keyboard focus indicator (inset ring survives the truncate wrapper's overflow:hidden)", () => {
    render(<AccountEventInspector event={makeEvent()} />);

    const button = screen.getByRole("button", { name: "Open session thread sess_ae_test" });
    expect(button.className).toContain("focus:outline-none");
    expect(button.className).toContain("focus-visible:ring-1");
    expect(button.className).toContain("focus-visible:ring-inset");
    expect(button.className).toContain("focus-visible:ring-accent");
  });
});

// Ship list entry 30: every attribute row starts with the library icon of its field id, inside the
// label's own span and before its words.
describe("AccountEventInspector row icons", () => {
  function expectIcon(label: string, icon: string) {
    // An attribute that has Matches carries its icon inside a button.
    const head = (screen.getByText(label).parentElement as HTMLElement).firstElementChild as Element;
    const first = head.matches("button") ? (head.firstElementChild as Element) : head;
    expect(first.classList.contains(`lucide-${icon}`), `${label} -> ${icon}`).toBe(true);
  }

  it("every attribute row starts with its icon, for a profile change and for a payee add", () => {
    const change = render(<AccountEventInspector event={makeEvent()} />);
    const changeLabels = change.container.querySelectorAll("span.float-left");
    expect(changeLabels.length).toBe(4);
    for (const label of changeLabels) expect(label.querySelector("svg.lucide"), label.textContent ?? "").not.toBeNull();
    expectIcon("Time", "clock");
    expectIcon("Old email", "arrow-big-left");
    expectIcon("New email", "arrow-big-right");
    expectIcon("Session", "cookie");
    change.unmount();

    const add = render(
      <AccountEventInspector
        event={makeEvent({ kind: "payee_add", field: null, old_value: null, new_value: null, payee_id: "payee_test_9" })}
      />,
    );
    const addLabels = add.container.querySelectorAll("span.float-left");
    expect(addLabels.length).toBe(3);
    for (const label of addLabels) expect(label.querySelector("svg.lucide"), label.textContent ?? "").not.toBeNull();
    expectIcon("Time", "clock");
    expectIcon("Payee", "contact");
    expectIcon("Session", "cookie");
  });
});

describe("AccountEventInspector added payee", () => {
  const added = { kind: "payee_add" as const, field: null, old_value: null, new_value: null, payee_id: "payee_test_9" };

  it("prints the payee's name where the row holds one", () => {
    render(<AccountEventInspector event={makeEvent({ ...added, payee_name: "Sable Row Holdings" })} />);
    expect(screen.getByText("Sable Row Holdings")).toBeInTheDocument();
    expect(screen.queryByText("payee_test_9")).toBeNull();
  });

  it("counts the events of the payee, and a press on the icon or the count opens and closes them", () => {
    const event = makeEvent({ ...added, payee_name: "Sable Row Holdings" });
    const wire = { id: "w1", account_id: "a", payee_id: "payee_test_9", rail: "wire", amount: 40, status: "sent", session_id: null, timestamp: "2026-06-08T17:00:00Z", is_fraud: 0 } as unknown as Transfer;
    usePivotData.getState().setPivotData({ transactions: [], logins: [], accountEvents: [event], transfers: [wire], entities: [] });
    render(<AccountEventInspector event={event} />);
    const row = screen.getByText("Sable Row Holdings").closest("div")!;
    expect(row.querySelector("[data-badge]")?.textContent).toBe("×2");
    for (const button of [screen.getByRole("button", { name: "Matches for Payee" }), row.querySelector<HTMLElement>("[data-badge]")!]) {
      fireEvent.click(button);
      expect(useMatches.getState().active).toEqual({ mode: "field", field: "payee_id", value: "payee_test_9" });
      fireEvent.click(button);
      expect(useMatches.getState().active).toBeNull();
    }
  });

  it("prints the payee id when the row holds no name", () => {
    for (const payee_name of [undefined, null]) {
      const { unmount } = render(<AccountEventInspector event={makeEvent({ ...added, payee_name })} />);
      expect(screen.getByText("payee_test_9")).toBeInTheDocument();
      unmount();
    }
  });
});
describe("When rows under the clock's switch", () => {
  it("writes an account change and a transfer in 24 hour form", () => {
    const { container } = render(
      <>
        <AccountEventInspector event={makeEvent({ timestamp: "2026-06-08T23:00:00Z" })} />
        <TransferInspector transfer={{ timestamp: "2026-06-08T05:05:00Z", amount: 1, rail: "wire", status: "sent", payee_id: "p", session_id: "s" } as Transfer} />
      </>,
    );
    expect(container.textContent).toContain("Mon, Jun 8 at 6:00 PM");
    expect(container.textContent).toContain("Mon, Jun 8 at 12:05 AM");
    press(() => useClockForm.setState({ h24: true }));
    expect(container.textContent).toContain("Mon, Jun 8 at 18:00");
    expect(container.textContent).toContain("Mon, Jun 8 at 00:05");
    expect(container.textContent).not.toMatch(/:\d\d[ap]\b/);
    press(() => useClockForm.setState({ h24: false }));
  });
});

describe("one Time label, and a profile change as two rows", () => {
  it("prints the old and the new value as rows of their own, named after the field", () => {
    render(<AccountEventInspector event={makeEvent()} />);
    expect(screen.getByText("Old email").closest("div")?.textContent).toMatch(/^Old email:\s+p\u2022{3}@tealmoor\.example$/);
    expect(screen.getByText("New email").closest("div")?.textContent).toMatch(/^New email:\s+d\u2022{3}@sentrypine\.example$/);
    expect(screen.queryByText("Field")).toBeNull();
    expect(document.body.textContent).not.toContain("\u2192");
  });

  it("labels the moment Time and writes it as the rest of the app does", () => {
    const { container, unmount } = render(<AccountEventInspector event={makeEvent()} />);
    expect(screen.getByText("Time").closest("div")?.textContent).toMatch(/^Time:\s+Mon, Jun 8 at 11:00 AM$/);
    expect(container.textContent).not.toContain("When");
    unmount();
    render(<TransferInspector transfer={{ id: "tr", account_id: "a", timestamp: "2026-06-08T16:00:00Z", amount: 1, payee_id: "p1", rail: "wire", status: "sent", decline_reason: null, session_id: "s-1", is_fraud: 0 }} />);
    expect(screen.getByText("Time").closest("div")?.textContent).toMatch(/^Time:\s+Mon, Jun 8 at 11:00 AM$/);
  });
});

describe("a blocked transfer", () => {
  it("writes its status as a sentence, not in capitals", () => {
    const { container } = render(<TransferInspector transfer={{ id: "tr", account_id: "a", timestamp: "2026-06-08T16:00:00Z", amount: 1, payee_id: "p1", rail: "wire", status: "blocked", decline_reason: "velocity_rule", session_id: "s-1", is_fraud: 1 }} />);
    expect(container.textContent).toContain("Blocked, velocity rule");
    expect(container.textContent).not.toContain("BLOCKED");
  });
});
