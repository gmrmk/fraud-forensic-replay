/**
 * The case readout's pure part: the day's tally.
 *
 * The Houston day of every transaction is read once per transactions array, so a tick of playback
 * costs one day key.
 */
import { isDeclined } from "./declined";
import { houstonDayKey } from "./houston-day";

/** One transaction's time, Houston day and amount, read once. */
export interface TxDay {
  ts: number;
  day: string;
  amount: number;
  declined: boolean;
}

/** Reads each transaction's time and Houston day once. Build it per transactions array. */
export function buildTxDays(
  transactions: readonly { timestamp: string; amount: number; auth_response_code?: unknown }[],
): TxDay[] {
  return transactions.map((t) => {
    const ts = Date.parse(t.timestamp);
    return { ts, day: houstonDayKey(ts), amount: t.amount, declined: isDeclined(t) };
  });
}

/**
 * The count and spend of the transactions that share the playhead's Houston day and have
 * already happened (their time is at or before the playhead). A declined one is counted, and
 * counted again as declined, and adds nothing to the spend.
 */
export function todayTotals(days: readonly TxDay[], playhead: number): { auths: number; declined: number; spend: number } {
  const playheadDay = houstonDayKey(playhead);
  let auths = 0;
  let declined = 0;
  let spend = 0;
  for (const t of days) {
    if (t.ts <= playhead && t.day === playheadDay) {
      auths += 1;
      if (t.declined) declined += 1;
      else spend += t.amount;
    }
  }
  return { auths, declined, spend };
}
