// The bank as a whole: which page is open and how it is filtered come from the address. The network
// never answers here, so the stores hold exactly what each test puts in them.
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "./App";
import { useClock } from "./store/clock";
import { useData } from "./store/data";
import type { AccountSummary, Transaction } from "./lib/types";

const tx = (id: string, iso: string, over: Partial<Transaction> = {}): Transaction => ({
  id, card_id: "c1", timestamp: iso, amount: 40, merchant_name: id,
  merchant_lat: 29.777, merchant_lng: -95.546, merchant_country: "US", mcc: "5411",
  category: "groceries", is_card_present: 1, is_fraud: 0, balance_after: 100, ...over,
});
const lag = { merchant_lat: 6.5364, merchant_lng: 3.3972, merchant_country: "NG", is_fraud: 1 };

const account: AccountSummary = {
  customer: { name: "Marcus Chen" },
  account: { type: "credit_card", account_number_last4: "4729" },
  card: { bin: "414720", last_four: "4729", network: "visa", product_type: "Visa Signature Cash Rewards" },
  card_id: "c1",
  credit_limit: 15000,
};
const txns = [
  tx("Harbor Grocers", "2026-05-26T22:00:00-05:00"),
  tx("Lekki Mall", "2026-05-27T07:45:00-05:00", { ...lag, category: "department" }),
  tx("Lekki Market", "2026-05-27T07:49:00-05:00", lag),
];

const go = (hash: string) => act(() => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent("hashchange"));
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  window.location.hash = "";
  useData.setState({ account, txns, error: null });
  useClock.setState({ t: Date.parse("2026-05-27T08:00:00-05:00"), playing: false, rate: 1 });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useData.setState({ account: null, txns: [], error: null });
  useClock.setState({ t: 0, playing: false, rate: 1 });
});

const current = () => screen.getByRole("link", { current: "page" });

it("opens the page the address names, and the dashboard when it names none", () => {
  render(<App />);
  expect(current()).toHaveTextContent("Dashboard");
  go("statements");
  expect(current()).toHaveTextContent("Statements");
  expect(screen.getByText("Apr 2026")).toBeInTheDocument();
  go("nothing-of-the-kind");
  expect(current()).toHaveTextContent("Dashboard");
});

it("reads the transaction filters from the address and writes them back", () => {
  go("transactions?q=mall&flagged=1");
  render(<App />);
  expect(screen.getByRole("textbox", { name: "Search transactions" })).toHaveValue("mall");
  expect(screen.getByRole("checkbox")).toBeChecked();
  expect(screen.queryByText("Harbor Grocers")).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "market" } });
  expect(window.location.hash).toBe("#transactions?q=market&flagged=1");
  expect(screen.getByText("Lekki Market")).toBeInTheDocument();
});

it("takes View all to the transactions and Review charges to the alerts", () => {
  render(<App />);
  expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "#transactions");
  const review = screen.getByRole("button", { name: "Review charges" });
  review.focus();
  act(() => { review.click(); });
  expect(window.location.hash).toBe("#alerts");
  go("alerts");
  // The pressed button went with its page: the keyboard goes on from the new page's name.
  expect(screen.getByRole("heading", { level: 1, name: "Alerts" })).toHaveFocus();
});

it("leaves the keyboard on a menu link that was pressed", () => {
  render(<App />);
  screen.getByRole("link", { name: "Cards" }).focus();
  go("cards");
  expect(screen.getByRole("link", { name: "Cards" })).toHaveFocus();
});

it("holds the texts for screen readers inside the part that scrolls", () => {
  // They are placed absolutely: without a positioned parent they make the whole page taller than the window.
  render(<App />);
  expect(screen.getByRole("main")).toHaveClass("relative");
});

it("takes a category it does not know for all categories", () => {
  go("transactions?category=zzz");
  render(<App />);
  expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("");
  expect(screen.getByText("Harbor Grocers")).toBeInTheDocument();
});

it("shows 25 transactions and more on request", () => {
  useData.setState({ txns: Array.from({ length: 40 }, (_, i) => tx(`Shop ${i}`, `2026-05-26T10:${String(i).padStart(2, "0")}:00-05:00`)) });
  go("transactions");
  render(<App />);
  expect(screen.getAllByText(/^Shop /)).toHaveLength(25);
  fireEvent.click(screen.getByRole("button", { name: "Show more" }));
  expect(screen.getAllByText(/^Shop /)).toHaveLength(40);
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
});

it("greets on the dashboard and heads every other page with its own name, once", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Marcus");
  go("cards");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Cards");
  expect(screen.queryByText(/Good morning/)).toBeNull();
  expect(screen.queryByText("Search transactions…")).toBeNull();
});

it("shows no empty page while the account and the clock are on their way", () => {
  useData.setState({ account: null, txns: [] });
  useClock.setState({ t: 0 });
  render(<App />);
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  expect(screen.queryByText("No activity yet")).toBeNull();
});

it("says a failed load in plain words and offers another try", () => {
  const load = vi.fn(async () => {});
  const before = useData.getState().load;
  useData.setState({ account: null, txns: [], error: "/api/account?scenario=card-fraud -> 500", load });
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  render(<App />);
  expect(screen.getByRole("alert")).toHaveTextContent("We could not load your account.");
  expect(document.body.textContent).not.toMatch(/api|500|cached/);
  load.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(load).toHaveBeenCalledTimes(1);
  useData.setState({ load: before });
});

it("prints the credit limit once on the dashboard", () => {
  render(<App />);
  expect(document.body.textContent!.match(/15,000/g)).toHaveLength(1);
});

it("answers Dispute charges on the alerts", () => {
  go("alerts");
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Dispute charges" }));
  expect(screen.getByRole("status")).toHaveTextContent("Dispute sent");
  expect(screen.queryByRole("button", { name: "Dispute charges" })).toBeNull();
});

it("locks the card with a switch whose words stay the same and stand inside it", () => {
  go("cards");
  render(<App />);
  const lock = screen.getByRole("switch", { name: "Lock card" });
  expect(lock).toHaveTextContent(/^Lock card$/);
  expect(lock).toHaveAttribute("aria-checked", "false");
  fireEvent.click(screen.getByText("Lock card"));
  expect(lock).toHaveAttribute("aria-checked", "true");
  expect(lock).toHaveTextContent(/^Lock card$/);
});

it("saves a statement as a file when Download is pressed", () => {
  go("statements");
  render(<App />);
  const link = screen.getByRole("link", { name: "Download May 2026 statement" });
  expect(link).toContainElement(screen.getByText("May 2026"));
  expect(link).toHaveAttribute("download", "corrivale-statement-may-2026.txt");
  expect(decodeURIComponent(link.getAttribute("href")!)).toContain("Closing balance: $1,204.18");
});

it("shows the account in words and answers a password change", () => {
  go("profile");
  const { container } = render(<App />);
  expect(screen.getByText("Credit card")).toBeInTheDocument();
  expect(screen.getByText("V***")).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/credit_card|v\*\*\*/);
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(screen.getByRole("status")).toHaveTextContent("Reset link sent");
});
