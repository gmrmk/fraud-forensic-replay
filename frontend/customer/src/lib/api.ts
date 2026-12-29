import type { AccountSummary, ClockState, Transaction } from "./types";
import { IS_STATIC_BUILD } from "./build-flags";

// The bank's customer is in the card story only, so its data is read from that story whatever
// story the investigator has open. The clock names none: it follows the investigator.
const STORY = "card-fraud";

// A static build has no backend: it reads the files backend/export_static.py wrote for
// the card case. The site serves this app from customer/, one level below static-api/.
const STATIC_ROOT = `${import.meta.env.BASE_URL}../static-api/${STORY}/`;

const source = (live: string, exported: string): string =>
  IS_STATIC_BUILD ? `${STATIC_ROOT}${exported}` : live;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return (await r.json()) as T;
}

export const fetchAccount = (): Promise<AccountSummary> =>
  getJson<AccountSummary>(source(`/api/account?scenario=${STORY}`, "account/_.json"));

export const fetchClock = (): Promise<ClockState> =>
  getJson<ClockState>(source("/api/clock", "clock/_.json"));

// In a static build the case bundle is the cardholder's own transactions; the exporter
// refuses to write it otherwise.
export const fetchTransactions = (cardId: string): Promise<Transaction[]> =>
  getJson<Transaction[]>(
    source(
      `/api/transactions?card_id=${encodeURIComponent(cardId)}&scenario=${STORY}`,
      "transactions/_.json",
    ),
  );
