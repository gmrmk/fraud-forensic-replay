import { HOUSTON } from "../lib/derive";
import type { Transaction } from "../lib/types";
import { TxnRow } from "./TxnRow";

const dayOf = (tx: Transaction): string =>
  new Date(tx.timestamp).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: HOUSTON });

/** Payments in the order given, under one heading for each day. */
export function TxnList({ txns, allFlagged }: { txns: readonly Transaction[]; allFlagged?: boolean }) {
  const days = new Map<string, Transaction[]>();
  for (const tx of txns) days.set(dayOf(tx), [...(days.get(dayOf(tx)) ?? []), tx]);

  return (
    <div className="bg-panel rounded-[14px] overflow-hidden divide-y divide-line">
      {Array.from(days, ([day, rows]) => (
        <section key={day}>
          <h3 className="font-sans text-muted-strong" style={{ fontSize: 10.5, padding: "11px 16px 0" }}>{day}</h3>
          <div className="divide-y divide-line">
            {rows.map((tx) => (
              <TxnRow key={tx.id} tx={tx} allFlagged={allFlagged} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
