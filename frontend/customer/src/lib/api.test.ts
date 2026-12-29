/** The bank is the card customer's: its reads of data name the card story, the clock names none. */
import { it, expect, vi, afterEach } from "vitest";

vi.mock("./build-flags", () => ({ IS_STATIC_BUILD: false }));

import { fetchAccount, fetchClock, fetchTransactions } from "./api";

afterEach(() => { vi.unstubAllGlobals(); });

it("names the card story for the account and the swipes, and none for the clock", async () => {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(url);
      return { ok: true, json: async () => ({}) };
    }),
  );
  await fetchAccount();
  await fetchClock();
  await fetchTransactions("card-marcus-visa-001");
  expect(asked).toEqual([
    "/api/account?scenario=card-fraud",
    "/api/clock",
    "/api/transactions?card_id=card-marcus-visa-001&scenario=card-fraud",
  ]);
});
