import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useNavigation } from "../../store/navigation";
import { render, screen, fireEvent } from "@testing-library/react";
import { AuthInspector } from "./AuthInspector";
import { useMatches } from "../../store/matches";
import { useTerminalRows } from "../match/terminal-rows";
import type { Transaction } from "../../types";
import { act as press } from "@testing-library/react";
import { useClockForm } from "../../store/clock-form";
import { usePivotData } from "../../store/pivot-data";
import { useSchema } from "../../store/schema";

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx1",
    card_id: "card-1",
    account_id: "acct-1",
    timestamp: "2026-05-25T10:07:00-05:00",
    amount: 42.5,
    merchant_name: "Corner Store",
    merchant_lat: 29.76,
    merchant_lng: -95.37,
    merchant_country: "US",
    mcc: "5411",
    category: "grocery",
    is_card_present: 1,
    is_fraud: 0,
    balance_after: 1000,
    auth_response_code: "00",
    pos_entry_mode: "chip",
    network_ref_number: "NRN1",
    terminal_id: "T1",
    acquirer: "Acme Acquiring",
    auth_source: "issuer",
    risk_score: 50,
    is_3ds: 0,
    currency: "USD",
    ...overrides,
  };
}

// A count is made from the loaded rows. The read of a terminal's other cards never answers here.
const load = (transactions: Transaction[]) => usePivotData.setState({ transactions });
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  useTerminalRows.setState({ rows: {}, status: {} });
  load([]);
});
afterEach(() => void vi.unstubAllGlobals());

describe("AuthInspector", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("ERR-054: a common/benign merchant does not render the anomaly (red) tone", () => {
    // Realistic peer spread: several distinct merchants each with a normal
    // handful of transactions, and the inspected merchant sitting inside
    // that normal range - not a lone signature.
    const shared = "Corner Store";
    const transactions = [
      makeTx({ id: "t1", merchant_name: shared }),
      makeTx({ id: "t2", merchant_name: shared }),
      makeTx({ id: "t3", merchant_name: shared }),
      makeTx({ id: "t4", merchant_name: "Peer Merchant A" }),
      makeTx({ id: "t5", merchant_name: "Peer Merchant A" }),
      makeTx({ id: "t6", merchant_name: "Peer Merchant A" }),
      makeTx({ id: "t7", merchant_name: "Peer Merchant B" }),
      makeTx({ id: "t8", merchant_name: "Peer Merchant B" }),
      makeTx({ id: "t9", merchant_name: "Peer Merchant B" }),
    ];
    load(transactions);
    render(<AuthInspector tx={transactions[0]} transactions={transactions} />);
    const badge = screen.getByRole("button", {
      name: /Open matches for merchant_name=Corner Store/,
    });
    expect(badge.getAttribute("data-tone")).not.toBe("red");
  });

  it("ERR-054: a common/benign card_id does not render the anomaly (red) tone", () => {
    const shared = "card-1";
    const transactions = [
      makeTx({ id: "t1", card_id: shared }),
      makeTx({ id: "t2", card_id: shared }),
      makeTx({ id: "t3", card_id: shared }),
      makeTx({ id: "t4", card_id: "card-peer-a" }),
      makeTx({ id: "t5", card_id: "card-peer-a" }),
      makeTx({ id: "t6", card_id: "card-peer-a" }),
      makeTx({ id: "t7", card_id: "card-peer-b" }),
      makeTx({ id: "t8", card_id: "card-peer-b" }),
      makeTx({ id: "t9", card_id: "card-peer-b" }),
    ];
    load(transactions);
    render(<AuthInspector tx={transactions[0]} transactions={transactions} />);
    const badge = screen.getByRole("button", {
      name: /Open matches for card_id=card-1/,
    });
    expect(badge.getAttribute("data-tone")).not.toBe("red");
  });
});

// A caption says what a value is, never what it means for the case. The Score caption once printed
// "high - review" and a band word.
describe("AuthInspector score caption", () => {
  it("prints no caption under the Score at any score: no band word, no verdict, no line that no rule draws", () => {
    for (const risk_score of [0, 250, 450, 750, 981]) {
      const tx = makeTx({ risk_score });
      const { unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(screen.queryByText(/review line|900/)).toBeNull();
      expect(screen.queryByText(/high|review$|elevated|^low$/)).toBeNull();
      unmount();
    }
  });
});

// The Inspector has no helper text. The Balance row prints its value
// alone, and so does every other row: the model's version is in the rank's tooltip.
describe("AuthInspector prints no fixed line under a value", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("Balance: the value stands alone, with no line under it, card present and not present", () => {
    for (const is_card_present of [1, 0]) {
      const tx = makeTx({ is_card_present, balance_after: 2929.39 });
      const { container, unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(screen.getByText("Balance")).toBeInTheDocument();
      expect(screen.getByText("$2,929.39")).toBeInTheDocument();
      expect(screen.queryByText("Running")).toBeNull();
      expect(container.querySelector(".clear-both")).toBeNull();
      unmount();
    }
  });

  it("the panel holds no line under any value, even for a scored transaction with a model version", () => {
    const tx = makeTx({ ml_score: 0.93, ml_percentile: 99.8, ml_model_version: "f14edcac4fa0" });
    const { container } = render(<AuthInspector tx={tx} transactions={[tx]} />);
    const lines = Array.from(container.querySelectorAll(".clear-both")).map((el) => el.textContent);
    expect(lines).toEqual([]);
  });

  it("Source and POS entry in Authorization details print their values only", () => {
    const tx = makeTx({ pos_entry_mode: "chip_fallback_swipe", auth_source: "stip" });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.getByText("STIP")).toBeInTheDocument();
    expect(screen.getByText("chip fallback swipe")).toBeInTheDocument();
    expect(screen.queryByText(/stand-in|issuer-authorized|chip was not read/)).toBeNull();
  });
});

describe("AuthInspector on a fraud record", () => {
  const RED = "--alarm-on-inspector";
  const valueOf = (label: string) => screen.getByText(label).closest("div")?.querySelector<HTMLElement>(".font-mono");

  it("a stripe fallback is red there, and in plain ink on an ordinary record or after a chip read", () => {
    for (const [over, red] of [[{ is_fraud: 1, pos_entry_mode: "chip_fallback_swipe" }, true], [{ pos_entry_mode: "chip_fallback_swipe" }, false], [{ is_fraud: 1 }, false]] as const) {
      const tx = makeTx(over);
      const { unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(valueOf("POS entry")?.firstElementChild?.className.includes(RED)).toBe(red);
      unmount();
    }
  });

  it("a missing 3DS is red there, and in plain ink on an ordinary record or when it passed", () => {
    for (const [over, red] of [[{ is_fraud: 1 }, true], [{}, false], [{ is_fraud: 1, is_3ds: 1 }, false]] as const) {
      const tx = makeTx({ is_card_present: 0, ...over });
      const { unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(valueOf("3DS")?.className.includes(RED)).toBe(red);
      unmount();
    }
  });
});

describe("AuthInspector refused money", () => {
  // The open swipe and one earlier swipe at the same merchant, so both amount rows are drawn.
  function renderPair(code: string) {
    const tx = makeTx({ id: "open", amount: 1580.4, auth_response_code: code });
    const past = makeTx({ id: "past", amount: 2100, auth_response_code: code, timestamp: "2026-05-24T10:07:00-05:00" });
    return render(<AuthInspector tx={tx} transactions={[tx, past]} />).container;
  }

  it("strikes a declined amount in the Amount row and in the merchant's history, and says declined", () => {
    const struck = Array.from(renderPair("05").querySelectorAll("s"));
    expect(struck.map((s) => s.textContent)).toEqual(["$1,580.40", "$2,100.00"]);
    expect(struck.map((s) => s.parentElement?.textContent)).toEqual(["$1,580.40 declined", "$2,100.00 declined"]);
  });

  it("leaves an approved amount unmarked", () => {
    expect(renderPair("00").querySelector("s")).toBeNull();
    expect(screen.getByText("$1,580.40")).toBeInTheDocument();
    expect(screen.getByText("$2,100.00")).toBeInTheDocument();
  });

  it("the Response row calls a row with no code approved, as the amount beside it is read", () => {
    const tx = makeTx({ auth_response_code: "" });
    const { container } = render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.getByText("Response").closest("div")?.querySelector(".font-mono")?.textContent).toBe("Approved");
    expect(container).not.toHaveTextContent("declined");
  });
});

// The Time row's format is the one the panel prints for a timestamp (a weekday, a month and day, "at",
// a time with a or p), as every other moment on the screen is written.
describe("AuthInspector Time row", () => {
  const PINNED: readonly (readonly [string, string])[] = [
    ["2026-05-26T21:14:00Z", `Tue, May 26 at 4:14 PM`],
    ["2026-05-26T10:07:00-05:00", `Tue, May 26 at 10:07 AM`],
    ["2026-01-15T03:05:00Z", `Wed, Jan 14 at 9:05 PM`],
  ];

  it("prints each of three fixed timestamps as the app writes a moment", () => {
    for (const [timestamp, expected] of PINNED) {
      const tx = makeTx({ timestamp });
      const { unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(screen.getByText("Time").closest("div")?.querySelector(".font-mono")?.textContent).toBe(expected);
      unmount();
    }
  });
});

// The Inspector has no helper text: the Baseline heading's trailing slot holds no fixed grey words,
// and the heading keeps its title.
describe("AuthInspector Baseline heading", () => {
  it("prints the title and nothing beside it", () => {
    const earlier = makeTx({ id: "t0", timestamp: "2026-05-20T10:07:00-05:00" });
    const tx = makeTx({ id: "t1" });
    const { container } = render(<AuthInspector tx={tx} transactions={[earlier, tx]} />);
    expect(screen.getByText("Baseline (30d)")).toBeInTheDocument();
    expect(screen.queryByText(/prior to this txn/)).toBeNull();
    const heading = screen.getByText("Baseline (30d)").parentElement as HTMLElement;
    expect(heading.children).toHaveLength(1);
    expect(container.textContent ?? "").not.toContain("prior to this txn");
  });
});

describe("AuthInspector model score row", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  const scored = {
    ml_score: 0.93,
    ml_percentile: 99.8,
    ml_model_version: "f14edcac4fa0",
  };

  const rank = () => screen.getByText(/pct$/);

  it("prints the rank alone, and keeps the raw score and the version in its tooltip", () => {
    const tx = makeTx(scored);
    render(<AuthInspector tx={tx} transactions={[tx]} />);

    const row = screen.getByText("Model").closest("div") as HTMLElement;
    expect(row.querySelector(".font-mono")?.textContent).toBe("99.8 pct");
    expect(rank().getAttribute("data-tip")).toBe("Model\nRaw score 0.930\nVersion f14edcac4fa0");
    // the tooltip is reachable without a pointer
    expect(rank()).toHaveAttribute("tabindex", "0");
    expect(screen.queryByText("Model Version")).toBeNull();
    // Calibration is untested: never a % or a probability claim.
    expect(row.textContent).not.toMatch(/%|probab/i);
    // the model's fixed name is not printed: it is no datum of the record
    expect(document.body.textContent ?? "").not.toContain("card-fraud-scorecard");
  });

  it("a scored record with no version names none", () => {
    for (const ml_model_version of [undefined, null, ""]) {
      const tx = makeTx({ ...scored, ml_model_version });
      const { unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(rank().getAttribute("data-tip")).toBe("Model\nRaw score 0.930");
      unmount();
    }
  });

  it("does not give a near-zero score as a bare 0.000", () => {
    const tx = makeTx({ ...scored, ml_score: 1.098e-28, ml_percentile: 0.3 });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(rank()).toHaveTextContent("0.3 pct");
    expect(rank().getAttribute("data-tip")).toContain("Raw score <0.001");
  });

  it("renders no model row when the payload carries no model fields", () => {
    const tx = makeTx();
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.queryByText("Model")).toBeNull();
  });

  it("renders no model row for a transaction the model never scored (null fields)", () => {
    const tx = makeTx({ ml_score: null, ml_percentile: null, ml_model_version: null });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.queryByText("Model")).toBeNull();
  });
});

// Ship list entry 30: every attribute row starts with the library icon of its field, found by the field's
// id (never by the label it prints), inside the label's own span and before its words.
describe("AuthInspector row icons", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    useTerminalRows.setState({ rows: {}, status: {} });
  });

  function expectIcon(label: string | RegExp, icon: string) {
    const words = screen.getAllByText(label)[0];
    // An attribute that has Matches carries its icon inside a button.
    const head = (words.parentElement as HTMLElement).firstElementChild as Element;
    const first = head.matches("button") ? (head.firstElementChild as Element) : head;
    expect(first.classList.contains(`lucide-${icon}`), `${String(label)} -> ${icon}`).toBe(true);
  }

  it("every attribute row starts with its icon", () => {
    // Card not present, an earlier authorization on the card at the same merchant, and a scored model, so
    // every conditional row is drawn.
    const earlier = makeTx({ id: "t0", timestamp: "2026-05-20T10:07:00-05:00", merchant_lat: 29.9, merchant_lng: -95.4 });
    const tx = makeTx({
      id: "t1",
      is_card_present: 0,
      ml_score: 0.93,
      ml_percentile: 99.8,
      ml_model_version: "f14edcac4fa0",
    });
    const { container } = render(<AuthInspector tx={tx} transactions={[earlier, tx]} />);
    const labels = container.querySelectorAll("div.text-right > span.float-left");
    expect(labels.length).toBe(24);
    for (const label of labels) expect(label.querySelector("svg.lucide"), label.textContent ?? "").not.toBeNull();
    const TABLE: readonly (readonly [string | RegExp, string])[] = [
      ["Amount", "banknote"],
      ["Merchant", "store"],
      ["Channel", "nfc"],
      ["MCC", "tag"],
      ["Time", "clock"],
      [/prior auth$/, "history"],
      ["Latitude, longitude", "locate-fixed"],
      ["MGRS", "grid-3x3"],
      ["Country", "map"],
      [/prior geo$/, "ruler"],
      ["Response", "file-code"],
      ["POS entry", "smartphone-nfc"],
      ["NRN", "hash"],
      ["Terminal", "calculator"],
      ["Acquirer", "landmark"],
      ["Source", "radio-tower"],
      ["3DS", "shield-ellipsis"],
      ["Currency", "currency"],
      ["Score", "circle-gauge"],
      ["Model", "brain-circuit"],
      ["PAN", "credit-card"],
      ["Balance", "piggy-bank"],
      ["Average spend a day", "chart-line"],
      ["Average authorizations a day", "calendar-days"],
    ];
    for (const [label, icon] of TABLE) expectIcon(label, icon);
    // The sub-heading and the list section's title carry no icon (the pass after the visual verdict).
    expect(screen.getByText("Top Merchants").querySelector("svg")).toBeNull();
    expect(screen.getByText("At This Merchant").querySelector("svg")).toBeNull();
  });

  it("no section title and no sub-heading holds an icon", () => {
    const earlier = makeTx({ id: "t0", timestamp: "2026-05-20T10:07:00-05:00", merchant_lat: 29.9, merchant_lng: -95.4 });
    const tx = makeTx({ id: "t1" });
    const { container } = render(<AuthInspector tx={tx} transactions={[earlier, tx]} />);
    // A section's title is the first part of its header row, the header being the first child of the section.
    const titles = [...container.querySelectorAll(".border-t.border-panel-border > div:first-child span.uppercase")];
    expect(titles.length).toBeGreaterThanOrEqual(5);
    expect(titles.map((t) => t.textContent)).toContain("At This Merchant");
    for (const title of titles) expect(title.querySelector("svg"), title.textContent ?? "").toBeNull();
    expect(screen.getByText("Top Merchants").querySelector("svg")).toBeNull();
  });
});

describe("AuthInspector terminal match badge", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    useTerminalRows.setState({ rows: {}, status: {} });
  });

  const CPP = "ZEL-7731042";
  const badgeFor = (terminal: string) =>
    screen.getByRole("button", { name: new RegExp(`Open matches for terminal_id=${terminal}`) });
  /** The terminal's read has answered: a count stands only then. */
  const read = (terminal: string, rows: Transaction[]) =>
    useTerminalRows.setState({ rows: { [terminal]: rows }, status: { [terminal]: "ok" } });

  it("puts a match badge on the Terminal row that opens the terminal's matches", () => {
    const tx = makeTx({ terminal_id: CPP });
    load([tx]);
    read(CPP, [tx]);
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    const badge = badgeFor(CPP);
    expect(badge).toHaveAccessibleName(`Open matches for terminal_id=${CPP} (1 matches)`);
    fireEvent.click(badge);
    const active = useMatches.getState().active;
    expect(active?.mode === "field" && [active.field, active.value]).toEqual(["terminal_id", CPP]);
  });

  it("counts every card's visit once the terminal's cross-card rows are loaded", () => {
    const tx = makeTx({ id: "mine", terminal_id: CPP });
    const peers = Array.from({ length: 29 }, (_, i) =>
      makeTx({ id: `peer-${i}`, card_id: `card-peer-${i}`, terminal_id: CPP })
    );
    read(CPP, [tx, ...peers]);
    // the focal card's other terminals are each visited once: a shared terminal diverges
    const focal = [tx, ...Array.from({ length: 70 }, (_, i) => makeTx({ id: `o${i}`, terminal_id: `T-${i}` }))];
    load(focal);
    render(<AuthInspector tx={tx} transactions={focal} />);
    const badge = badgeFor(CPP);
    expect(badge).toHaveAccessibleName(`Open matches for terminal_id=${CPP} (30 matches)`);
    expect(badge.getAttribute("data-tone")).toBe("red");
  });

  it("a terminal only this card used stays on the cyan baseline tone", () => {
    const tx = makeTx({ id: "mine", terminal_id: "T-ONLY" });
    const focal = [tx, makeTx({ id: "o1", terminal_id: "T-A" }), makeTx({ id: "o2", terminal_id: "T-B" })];
    load(focal);
    read("T-ONLY", [tx]);
    render(<AuthInspector tx={tx} transactions={focal} />);
    expect(badgeFor("T-ONLY").getAttribute("data-tone")).toBe("cyan");
  });

  it("a peer card's transaction (not in the focal set) is still badged once its rows are loaded", () => {
    const peer = makeTx({ id: "peer-1", card_id: "card-peer", terminal_id: CPP });
    const focal = [makeTx({ id: "mine", terminal_id: "T-A" })];
    load(focal);
    read(CPP, [peer]);
    render(<AuthInspector tx={peer} transactions={focal} />);
    expect(badgeFor(CPP)).toHaveAccessibleName(`Open matches for terminal_id=${CPP} (1 matches)`);
  });

  it("shows an MGRS row directly beneath Latitude, longitude", () => {
    // Houston Pump 4 -> 15R TN 53862 97114 (pyproj-verified in lib/geo/mgrs.test.ts)
    const tx = makeTx({ merchant_lat: 29.7799, merchant_lng: -95.546 });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    const mgrsRow = screen.getByText("MGRS").closest("div");
    // the label gap is a nbsp (copy-as-one-line contract), so normalise whitespace
    expect(mgrsRow?.textContent?.replace(/\s/g, " ")).toBe("MGRS: 15R TN 53862 97114");
    expect(mgrsRow?.previousElementSibling?.textContent).toContain("Latitude, longitude");
  });

  it("renders no badge when the transaction has no terminal id", () => {
    const tx = makeTx({ terminal_id: "" });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.queryByRole("button", { name: /Open matches for terminal_id=/ })).toBeNull();
  });
});

describe("AuthInspector card digits", () => {
  it("prints the card's own last four digits after the dots, and counts matches on the id", () => {
    const tx = makeTx({ card_id: "card-owner", card_last_four: "4821" });
    load([tx]);
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.getByText("····4821")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open matches for card_id=card-owner (1 matches)" })).toBeInTheDocument();
  });

  it("prints the card id whole, with no dots, when the row holds no digits", () => {
    for (const card_last_four of [undefined, null]) {
      const tx = makeTx({ card_id: "card-owner", card_last_four });
      const { unmount } = render(<AuthInspector tx={tx} transactions={[tx]} />);
      expect(screen.getByText("card-owner")).toBeInTheDocument();
      expect(screen.queryByText(/····/)).toBeNull();
      unmount();
    }
  });
});

// A stored score of 0 means that no score was given.
describe("AuthInspector with no score", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("leaves out the whole Risk part when neither the score nor the model has a number", () => {
    const tx = makeTx({ risk_score: 0 });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.queryByText("Risk")).toBeNull();
    expect(screen.queryByText("Score")).toBeNull();
    expect(screen.queryByText(/of 1000/)).toBeNull();
  });

  it("keeps the model's rows under Risk, with no score beside them", () => {
    const tx = makeTx({ risk_score: 0, ml_score: 0.93, ml_percentile: 99.8, ml_model_version: "f14edcac4fa0" });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.getByText("Risk")).toBeInTheDocument();
    expect(screen.getByText("99.8 pct")).toBeInTheDocument();
    expect(screen.queryByText("Score")).toBeNull();
    expect(screen.queryByText(/of 1000/)).toBeNull();
  });

  it("prints a score once, with its scale, and nothing beside the title", () => {
    const tx = makeTx({ risk_score: 940 });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.getByText("Score").closest("div")?.textContent).toMatch(/^Score:\s+940 of 1000$/);
    expect((screen.getByText("Risk").parentElement as HTMLElement).children).toHaveLength(1);
  });
});
describe("AuthInspector under the clock's switch", () => {
  it("writes Time in 24 hour form after a press, and back", () => {
    const tx = makeTx({ timestamp: "2026-05-26T21:14:00Z" });
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    const time = () => screen.getByText("Time").closest("div")?.querySelector(".font-mono")?.textContent;
    press(() => useClockForm.setState({ h24: true }));
    expect(time()).toBe("Tue, May 26 at 16:14");
    press(() => useClockForm.setState({ h24: false }));
    expect(time()).toBe("Tue, May 26 at 4:14 PM");
  });
});

describe("AuthInspector beside a Travel section", () => {
  const earlier = () => makeTx({ id: "t0", timestamp: "2026-05-20T10:07:00-05:00", merchant_lat: 29.9 });
  const tx = makeTx({ id: "t1" });
  const rows = () => [screen.queryByText("\u0394 prior auth"), screen.queryByText("\u0394 prior geo")].map(Boolean);

  it("drops the two prior rows when Travel starts from the previous swipe", () => {
    render(<AuthInspector tx={tx} transactions={[earlier(), tx]} travelFromId="t0" />);
    expect(rows()).toEqual([false, false]);
  });

  it("keeps them when Travel starts from another record, and with no Travel at all", () => {
    for (const travelFromId of ["t-other", undefined]) {
      const view = render(<AuthInspector tx={tx} transactions={[earlier(), tx]} travelFromId={travelFromId} />);
      expect(rows()).toEqual([true, true]);
      view.unmount();
    }
  });
});

describe("AuthInspector history at this merchant", () => {
  const many = Array.from({ length: 8 }, (_, i) => makeTx({ id: `h${i}`, timestamp: `2026-05-1${i}T10:00:00-05:00`, amount: i + 1 }));
  const tx = makeTx({ id: "now" });

  it("shows five, says there is more, and prints no count", () => {
    const { container } = render(<AuthInspector tx={tx} transactions={[...many, tx]} />);
    expect(container.querySelectorAll("[data-record-id]")).toHaveLength(5);
    expect((screen.getByText("At This Merchant").parentElement as HTMLElement).children).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(container.querySelectorAll("[data-record-id]")).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(container.querySelectorAll("[data-record-id]")).toHaveLength(5);
  });

  it("opens the record of the line that is pressed", () => {
    const navigate = vi.fn();
    useNavigation.setState({ navigate });
    const { container } = render(<AuthInspector tx={tx} transactions={[many[0], tx]} />);
    fireEvent.click(container.querySelector('[data-record-id="h0"]') as HTMLElement);
    expect(navigate).toHaveBeenCalledWith({ kind: "auth", tx: many[0] });
  });
});

describe("AuthInspector category", () => {
  const declare = (pivotable: string[]) =>
    useSchema.setState({ nodes: [{ kind: "auth", label: "Authorization", palette: "#fff", source: "sqlite", primary: "", secondary: "", pivotable }] });
  afterEach(() => useSchema.setState({ nodes: [] }));

  it("has no count in a story whose manifest does not list it, where it would repeat the MCC's", () => {
    declare(["mcc"]);
    const tx = makeTx({ category: "grocery" });
    load([tx]);
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.queryByRole("button", { name: "Open matches for category=grocery (1 matches)" })).toBeNull();
    expect(screen.getByText(/^, grocery$/i)).toBeInTheDocument();
  });

  it("has a count beside the category's words", () => {
    declare(["mcc", "category"]);
    const tx = makeTx({ category: "grocery" });
    load([tx]);
    render(<AuthInspector tx={tx} transactions={[tx]} />);
    expect(screen.getByRole("button", { name: "Open matches for category=grocery (1 matches)" })).toBeInTheDocument();
  });
});
