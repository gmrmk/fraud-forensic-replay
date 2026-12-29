import { HOUSTON, categoryLabel, isDeclined } from "../lib/derive";
import { formatMoney } from "../lib/money";
import type { Transaction } from "../lib/types";

interface Props {
  tx: Transaction;
  /** In a list where every row is flagged, the mark would be the ordinary case. */
  allFlagged?: boolean;
}

/** What was bought and, only when it was not in a shop at home, where. */
function whatAndWhere(tx: Transaction): string {
  const what = categoryLabel(tx.category);
  if (tx.merchant_country === "NG") return `${what} in Lagos, Nigeria`;
  if (tx.merchant_country && tx.merchant_country !== "US") return `${what} in ${tx.merchant_country}`;
  return tx.is_card_present === 0 && !/^online/i.test(what) ? `${what} online` : what;
}

function formatTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: HOUSTON });
}

export function TxnRow({ tx, allFlagged = false }: Props) {
  const flagged = tx.is_fraud === 1 && !allFlagged;
  const declined = isDeclined(tx);

  return (
    <div className={`flex items-start gap-3 ${flagged ? "bg-fraud-bg" : ""}`} style={{ padding: "12px 16px" }}>
      <div className="flex-1 min-w-0">
        <div className="text-[13.5px] font-medium text-ink flex items-center gap-x-2 gap-y-1 flex-wrap">
          <span>{tx.merchant_name}</span>
          {flagged && (
            <span className="bg-fraud text-white font-bold rounded-[6px]" style={{ fontSize: 9, padding: "2px 7px" }}>
              Flagged
            </span>
          )}
          {declined && (
            <span className="text-muted-strong bg-bg font-bold rounded-[5px]" style={{ fontSize: 9, padding: "2px 7px" }}>
              Declined
            </span>
          )}
        </div>
        <div className="text-muted-strong mt-0.5" style={{ fontSize: 11.5 }}>
          {whatAndWhere(tx)}
        </div>
      </div>

      <div className="flex-none text-right">
        {declined ? (
          // A declined attempt moved no money: no minus sign, muted and struck through.
          <div className="tnum font-semibold text-muted-strong line-through" style={{ fontSize: 14 }}>
            <span className="sr-only">Declined, not charged</span>
            ${formatMoney(tx.amount)}
          </div>
        ) : (
          <div className="tnum font-semibold text-ink" style={{ fontSize: 14 }}>
            -${formatMoney(tx.amount)}
          </div>
        )}
        <div className="tnum text-muted-strong mt-0.5" style={{ fontSize: 11.5 }}>
          {formatTime(tx.timestamp)}
        </div>
      </div>
    </div>
  );
}
