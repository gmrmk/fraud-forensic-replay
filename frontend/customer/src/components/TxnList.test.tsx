// A list of the customer's payments: each day is named once, and a row says in plain words what it was.
import { afterEach, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TxnList } from "./TxnList";
import type { Transaction } from "../lib/types";

afterEach(cleanup);

const tx = (id: string, iso: string, over: Partial<Transaction> = {}): Transaction => ({
  id, card_id: "c1", timestamp: iso, amount: 4.99, merchant_name: id,
  merchant_lat: 29.777, merchant_lng: -95.546, merchant_country: "US", mcc: "5411",
  category: "kids_activity", is_card_present: 1, is_fraud: 0, balance_after: 100, ...over,
});

it("names each day once, in Houston time", () => {
  render(<TxnList txns={[
    tx("a", "2026-05-27T07:49:00-05:00"), tx("b", "2026-05-27T07:41:00-05:00"), tx("c", "2026-05-26T22:00:00-05:00"),
  ]} />);
  expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Wed, May 27", "Tue, May 26"]);
});

it("says the category in words, without the home country, and calls no small online payment new", () => {
  const { container } = render(<TxnList txns={[tx("Shop", "2026-05-26T22:00:00-05:00", { is_card_present: 0 })]} />);
  expect(screen.getByText("Kids activity online")).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/kids_activity|\bUS\b|NEW MERCHANT/);
});

it("says where a payment abroad was made", () => {
  render(<TxnList txns={[tx("ATM", "2026-05-27T07:41:00-05:00", { category: "cash_advance", merchant_country: "NG" })]} />);
  expect(screen.getByText("Cash advance in Lagos, Nigeria")).toBeInTheDocument();
});

it("leaves the Flagged mark off a list where every row is flagged", () => {
  render(<TxnList allFlagged txns={[tx("x", "2026-05-27T07:41:00-05:00", { is_fraud: 1 })]} />);
  expect(screen.queryByText("Flagged")).toBeNull();
});
