import { useMemo } from "react";
import { InspectorSection } from "./InspectorSection";
import { InspectorField } from "./InspectorField";
import { useStamp } from "../../hooks/useMoment";
import {
  haversineMiles,
  timeDeltaMs,
  impossibleTravelSpeedMph,
  formatTimeDelta,
} from "../../lib/entities";
import { AuthInspector } from "./AuthInspector";
import type { Transaction } from "../../types";

interface Props {
  tx: Transaction;
  transactions: Transaction[];
}


/** Marcus's last CLEAN (non-fraud) transaction strictly before `tx`. */
function lastCleanTransaction(
  tx: Transaction,
  transactions: Transaction[]
): Transaction | undefined {
  const sorted = transactions
    .filter((t) => t.card_id === tx.card_id && !t.is_fraud && t.id !== tx.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  let last: Transaction | undefined;
  for (const t of sorted) {
    if (t.timestamp >= tx.timestamp) break;
    last = t;
  }
  return last;
}

export function FraudInspector({ tx, transactions }: Props) {
  const stamp = useStamp();
  const lastClean = useMemo(
    () => lastCleanTransaction(tx, transactions),
    [tx, transactions]
  );

  const travel = useMemo(() => {
    // Travel math is only honest for card-present rows: CNP merchant
    // coordinates are merchant-HQ geocodes, not cardholder locations.
    if (!lastClean || !tx.is_card_present) return null;
    const miles = haversineMiles(
      [lastClean.merchant_lat, lastClean.merchant_lng],
      [tx.merchant_lat, tx.merchant_lng]
    );
    const ms = timeDeltaMs(lastClean.timestamp, tx.timestamp);
    const mph = impossibleTravelSpeedMph(
      [lastClean.merchant_lat, lastClean.merchant_lng],
      lastClean.timestamp,
      [tx.merchant_lat, tx.merchant_lng],
      tx.timestamp
    );
    // 600 mph ≈ commercial-jet cruise. > 600 is impossible in practice.
    const impossible = mph > 600;
    return { miles, ms, mph, impossible, from: lastClean };
  }, [lastClean, tx]);

  const body = <AuthInspector tx={tx} transactions={transactions} travelFromId={travel?.from.id} />;
  // A card-not-present swipe has no travel: its merchant's coordinates are a head office, not where the card was.
  if (!tx.is_card_present) return body;

  return (
    <>
      <InspectorSection title="Travel">
        {travel ? (
          <>
            <InspectorField label="From" field="derived_travel_from" value={travel.from.merchant_name} />
            <InspectorField label="From Country" field="derived_travel_from_country" value={travel.from.merchant_country} />
            <InspectorField label="From Date" field="derived_travel_from_date" value={stamp(travel.from.timestamp)} />
            <InspectorField label="To" field="derived_travel_to" value={tx.merchant_name} />
            <InspectorField label="To Country" field="derived_travel_to_country" value={tx.merchant_country} />
            <InspectorField
              label="Distance"
              field="derived_travel_distance"
              value={`${Math.round(travel.miles).toLocaleString()} mi`}
            />
            <InspectorField label="Travel Time" field="derived_travel_time" value={formatTimeDelta(travel.ms)} />
            <InspectorField
              label="Required Speed"
              field="derived_travel_required_speed"
              value={`${Math.round(travel.mph).toLocaleString()} mph`}
              valueClass={travel.impossible ? "text-[color:var(--alarm-on-inspector)]" : "text-text"}
            />
          </>
        ) : (
          <div className="font-mono text-[10px] text-[color:var(--text-faint-on-inspector)] py-0.5">Earlier transaction: none</div>
        )}
      </InspectorSection>

      {body}
    </>
  );
}
