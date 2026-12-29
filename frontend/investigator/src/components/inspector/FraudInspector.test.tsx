import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FraudInspector } from "./FraudInspector";
import type { Transaction } from "../../types";
import { useClockForm } from "../../store/clock-form";

// AuthInspector is out of scope for these tests: it is stubbed, so that what is read is FraudInspector's own output.
// The stub only notes what Travel hands on.
const handed = vi.hoisted(() => ({ travelFromId: undefined as string | undefined }));
vi.mock("./AuthInspector", () => ({
  AuthInspector: ({ travelFromId }: { travelFromId?: string }) => {
    handed.travelFromId = travelFromId;
    return null;
  },
}));

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx_test",
    card_id: "card_test_1",
    account_id: "acct_test_1",
    timestamp: "2026-05-26T21:14:00Z",
    amount: 42.18,
    merchant_name: "Montrose Market",
    merchant_lat: 29.7433,
    merchant_lng: -95.3909,
    merchant_country: "US",
    mcc: "5411",
    category: "groceries",
    is_card_present: 1,
    is_fraud: 0,
    balance_after: 1450.22,
    auth_response_code: "00",
    pos_entry_mode: "chip",
    network_ref_number: "NRN-000001",
    terminal_id: "T-HOU-001",
    acquirer: "Zellmere Payments",
    auth_source: "issuer",
    risk_score: 0,
    is_3ds: 0,
    currency: "USD",
    ...overrides,
  };
}

/** Clean card-present transaction in Houston, hours before the fraud. */
const priorClean = makeTx({
  id: "tx_clean_prior",
  timestamp: "2026-05-26T18:00:00Z",
});

/** Card-present fraud far from the prior clean auth. */
const cpFraud = makeTx({
  id: "tx_cp_fraud",
  is_fraud: 1,
  is_card_present: 1,
  merchant_name: "Mainland Electronics",
  merchant_lat: 6.4531,
  merchant_lng: 3.3958,
  merchant_country: "NG",
  pos_entry_mode: "chip_fallback_swipe",
  acquirer: "Zamberi Pay",
  risk_score: 981,
});

/** Card-not-present micro-test fraud: $1 ecom auth, schema-default score. */
const cnpFraud = makeTx({
  id: "tx_cnp_fraud",
  is_fraud: 1,
  is_card_present: 0,
  merchant_name: "OnlineMart",
  amount: 1.0,
  pos_entry_mode: "ecom",
  terminal_id: "WEB",
  acquirer: "Ladleton Pay",
  risk_score: 0,
  is_3ds: 0,
});

describe("FraudInspector channel framing", () => {
  it("renders travel math for card-present fraud", () => {
    render(
      <FraudInspector
        tx={cpFraud}
        transactions={[priorClean, cpFraud]}
      />
    );

    expect(screen.getByText("Required speed")).toBeInTheDocument();
  });

  it("renders no travel for card-not-present fraud, and nothing of its own beside the body", () => {
    const { container } = render(<FraudInspector tx={cnpFraud} transactions={[priorClean, cnpFraud]} />);

    // Travel math omitted: merchant_lat/lng are merchant-HQ geocodes for
    // CNP rows, not cardholder locations.
    expect(screen.queryByText("Required speed")).toBeNull();
    expect(screen.queryByText("Distance")).toBeNull();
    expect(container.childElementCount).toBe(0);
  });

  it("prints no fact that stands again in the body: no score, no source, no entry mode, no acquirer", () => {
    for (const tx of [cpFraud, makeTx({ ...cnpFraud, risk_score: 720, is_3ds: 1 })]) {
      const { unmount } = render(<FraudInspector tx={tx} transactions={[priorClean, tx]} />);
      for (const label of ["Score", "Source", "POS entry", "Acquirer", "Channel", "3DS"]) expect(screen.queryByText(label), label).toBeNull();
      unmount();
    }
  });
});

// The Inspector carries no helper text: the fraud panel prints no fixed line under a value, and
// the countries are rows too: the Travel section prints From country and To country as rows of their own, nothing under From or To.
describe("FraudInspector prints no fixed line under a value", () => {
  const near = makeTx({
    ...cpFraud,
    id: "tx_near",
    merchant_lat: 29.75,
    merchant_lng: -95.39,
    merchant_country: "US",
    pos_entry_mode: "chip",
    risk_score: 12,
  });
  /** The lines the panel drew under a value: the Inspector's grey line is the one that clears the float. */
  const linesUnderValues = (container: HTMLElement) =>
    Array.from(container.querySelectorAll(".clear-both")).map((el) => el.textContent ?? "");

  it("Required speed: no rule line on either side of 600, and the value keeps its colour", () => {
    const { unmount } = render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(screen.queryByText(/rule line/)).toBeNull();
    expect(screen.getByText(/^[\d,]+ mph$/).className).toContain("--alarm-on-inspector");
    unmount();
    render(<FraudInspector tx={near} transactions={[priorClean, near]} />);
    expect(screen.queryByText(/rule line/)).toBeNull();
    expect(screen.getByText(/^[\d,]+ mph$/).className).not.toContain("--alarm-on-inspector");
  });

  it("Travel: no heading badge repeats the speed", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(screen.getByText("Travel")).toBeInTheDocument();
    expect(screen.queryByText(/over 600 mph/i)).toBeNull();
    expect(document.body.textContent ?? "").not.toMatch(/over 600/i);
  });

  it("card present: no line under any value; the countries are rows of their own", () => {
    const { container } = render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(linesUnderValues(container)).toEqual([]);
    expect(screen.getByText("From country")).toBeInTheDocument();
    expect(screen.getByText("To country")).toBeInTheDocument();
  });

  it("card present, no earlier record: the lines under the values are none", () => {
    const { container } = render(<FraudInspector tx={cpFraud} transactions={[cpFraud]} />);
    expect(screen.getByText("Earlier transaction: none")).toBeInTheDocument();
    expect(linesUnderValues(container)).toEqual([]);
  });
});

// A date or a time read from a record is a row of its own, a label and the
// timestamp, never a grey line under another value and never glued onto another value. The Travel
// section's From row printed the earlier record's country and time on one grey line.
describe("FraudInspector From date row", () => {
  // The earlier record sits at 2026-05-26T18:00:00Z, 1:00 PM in Houston, in the format of the Time row.
  const PRIOR_TS = `Tue, May 26 at 1:00 PM`;
  const rowOf = (label: string) => screen.getByText(label).closest("div") as HTMLElement;
  const valueOf = (label: string) => rowOf(label).querySelector(".font-mono")?.textContent;

  it("the From row holds the name alone: no line under it, no country, no date or time", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(rowOf("From").querySelector(".clear-both")).toBeNull();
    expect(valueOf("From")).toBe(priorClean.merchant_name);
  });

  it("a row labelled From date follows From country and holds the timestamp in the Time row's format", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    const date = rowOf("From date");
    expect(rowOf("From country").nextElementSibling).toBe(date);
    expect(valueOf("From date")).toBe(PRIOR_TS);
    // a plain row: no line under its value
    expect(date.querySelector(".clear-both")).toBeNull();
    // To follows it
    expect(date.nextElementSibling).toBe(rowOf("To"));
  });

  it("no earlier record: nothing new is drawn and the line stays", () => {
    render(<FraudInspector tx={cpFraud} transactions={[cpFraud]} />);
    expect(screen.getByText("Earlier transaction: none")).toBeInTheDocument();
    expect(screen.queryByText("From date")).toBeNull();
    expect(screen.queryByText("From")).toBeNull();
  });

  it("card not present: no Travel section and no From date row", () => {
    render(<FraudInspector tx={cnpFraud} transactions={[priorClean, cnpFraud]} />);
    expect(screen.queryByText("From date")).toBeNull();
    expect(screen.queryByText("Travel")).toBeNull();
  });

  it("the old form is gone: no month and day, comma, time with AM or PM anywhere in the panel", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(document.body.textContent ?? "").not.toMatch(/[A-Z][a-z]{2} \d{1,2},\s*\d{1,2}:\d{2}\s*[AP]M/);
  });
});

// The country of the earlier record and of this record are rows of
// their own, labelled From country and To country, each a plain row. Nothing is printed under From or To.
describe("FraudInspector country rows", () => {
  const rowOf = (label: string) => screen.getByText(label).closest("div") as HTMLElement;
  const valueOf = (label: string) => rowOf(label).querySelector(".font-mono")?.textContent;
  const labelsOfSection = () =>
    Array.from(rowOf("From").parentElement!.children).map((el) => el.querySelector("span")?.textContent?.replace(/\s/g, ""));

  it("From country holds the earlier record's country and To country holds this record's", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(valueOf("From country")).toBe("US");
    expect(valueOf("To country")).toBe("NG");
  });

  it("each country follows its own name: From, From country, From date, To, To country", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(rowOf("From").nextElementSibling).toBe(rowOf("From country"));
    expect(rowOf("To").nextElementSibling).toBe(rowOf("To country"));
    expect(rowOf("To country").nextElementSibling).toBe(rowOf("Distance"));
  });

  it("the From and To rows hold the name alone, with no line under it", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    for (const label of ["From", "To", "From country", "To country"]) {
      expect(rowOf(label).querySelector(".clear-both"), label).toBeNull();
    }
    expect(valueOf("From")).toBe("Montrose Market");
    expect(valueOf("To")).toBe("Mainland Electronics");
  });

  it("the Travel section's labels are exactly From, From country, From date, To, To country, Distance, Travel time, Required speed", () => {
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(labelsOfSection()).toEqual([
      "From:",
      "Fromcountry:",
      "Fromdate:",
      "To:",
      "Tocountry:",
      "Distance:",
      "Traveltime:",
      "Requiredspeed:",
    ]);
  });

  it("with no earlier record nothing of From is drawn and the line stays", () => {
    render(<FraudInspector tx={cpFraud} transactions={[cpFraud]} />);
    expect(screen.getByText("Earlier transaction: none")).toBeInTheDocument();
    for (const label of ["From", "From country", "From date", "To", "To country"]) {
      expect(screen.queryByText(label), label).toBeNull();
    }
  });

  it("card not present: no country row", () => {
    render(<FraudInspector tx={cnpFraud} transactions={[priorClean, cnpFraud]} />);
    expect(screen.queryByText("From country")).toBeNull();
    expect(screen.queryByText("To country")).toBeNull();
  });
});

// Ship list entry 30: every attribute row starts with the library icon of its field id, inside the
// label's own span and before its words.
describe("FraudInspector row icons", () => {
  function expectIcon(label: string, icon: string, nth = 0) {
    const words = screen.getAllByText(label)[nth];
    const first = (words.parentElement as HTMLElement).firstElementChild as Element;
    expect(first.classList.contains(`lucide-${icon}`), `${label} -> ${icon}`).toBe(true);
  }

  it("every attribute row starts with its icon", () => {
    const present = render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    const presentLabels = present.container.querySelectorAll("span.float-left");
    expect(presentLabels.length).toBe(8);
    for (const label of presentLabels) expect(label.querySelector("svg.lucide"), label.textContent ?? "").not.toBeNull();
    const PRESENT: readonly (readonly [string, string, number])[] = [
      ["From", "plane-takeoff", 0],
      ["From country", "tickets-plane", 0],
      ["From date", "calendar-arrow-up", 0],
      ["To", "plane-landing", 0],
      ["To country", "luggage", 0],
      ["Distance", "ruler-dimension-line", 0],
      ["Travel time", "watch", 0],
      ["Required speed", "wind", 0],
    ];
    for (const [label, icon, nth] of PRESENT) expectIcon(label, icon, nth);
  });
});
describe("FraudInspector under the clock's switch", () => {
  it("writes From date in 24 hour form", () => {
    useClockForm.setState({ h24: true });
    render(<FraudInspector tx={cpFraud} transactions={[priorClean, cpFraud]} />);
    expect(screen.getByText("From date").closest("div")?.querySelector(".font-mono")?.textContent).toBe("Tue, May 26 at 13:00");
    useClockForm.setState({ h24: false });
  });
});

describe("FraudInspector beside the body under it", () => {
  it("names the record Travel starts from, and none when there is no Travel", () => {
    for (const [tx, transactions, from] of [
      [cpFraud, [priorClean, cpFraud], priorClean.id],
      [cpFraud, [cpFraud], undefined],
      [cnpFraud, [priorClean, cnpFraud], undefined],
    ] as const) {
      handed.travelFromId = "unset";
      const view = render(<FraudInspector tx={tx} transactions={[...transactions]} />);
      expect(handed.travelFromId).toBe(from);
      view.unmount();
    }
  });
});
