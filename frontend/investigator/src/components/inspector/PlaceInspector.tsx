import { useMemo } from "react";
import { InspectorSection } from "./InspectorSection";
import { InspectorField } from "./InspectorField";
import { haversineMiles } from "../../lib/entities";
import type { Place, Transaction } from "../../types";
import { usd } from "../../lib/time-words";
import { MoneyText } from "../MoneyText";
import { RecordRows } from "./RecordRefValue";

interface Props {
  place: Place;
  transactions: Transaction[];
}

/** Match transactions to a place by proximity (< 0.25 mi). Strict name
 *  matching is too brittle since Faker placeholder names don't equal
 *  Places feed names. */
function nearbyTransactions(
  place: Place,
  transactions: Transaction[],
  maxMiles = 0.25
): Transaction[] {
  return transactions
    .filter(
      (t) =>
        haversineMiles(
          [place.lat, place.lng],
          [t.merchant_lat, t.merchant_lng]
        ) < maxMiles
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function PlaceInspector({ place, transactions }: Props) {
  const matches = useMemo(
    () => nearbyTransactions(place, transactions),
    [place, transactions]
  );

  return (
    <>
      <InspectorSection title="Place (Context)">
        <InspectorField label="Name" field="name" value={place.name} />
        <InspectorField label="Category" field="category" value={place.category} />
        <InspectorField
          label="Location"
          field="lat"
          value={`${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}
        />
        <InspectorField label="Source" field="derived_place_source" value="Places feed (cached)" />
      </InspectorSection>

      <InspectorSection title="Authorizations within 0.25 miles">
        {matches.length === 0 ? (
          <div className="font-mono text-[10px] text-[color:var(--text-faint-on-inspector)] py-0.5">Nearby authorizations: none</div>
        ) : (
          <RecordRows
            key={place.id}
            rows={matches.map((t) => ({
              match: t.is_fraud ? { kind: "fraud", tx: t } : { kind: "auth", tx: t },
              mark: !!t.is_fraud && (
                <span className="text-[8px] font-semibold tracking-wider text-[color:var(--alarm-on-inspector)] flex-shrink-0">
                  Fraud
                </span>
              ),
              end: (
                <span className={t.is_fraud ? "text-[color:var(--alarm-on-inspector)]" : "text-text"}>
                  <MoneyText text={usd(t.amount)} row={t} />
                </span>
              ),
            }))}
          />
        )}
      </InspectorSection>
    </>
  );
}
