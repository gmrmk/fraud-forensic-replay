import { useMemo } from "react";
import { InspectorSection } from "./InspectorSection";
import { InspectorField } from "./InspectorField";
import { useStamp } from "../../hooks/useMoment";
import { useSchema } from "../../store/schema";
import { codeWords, plainCase } from "../../lib/plain-case";
import {
  haversineMiles,
  timeDeltaMs,
  formatTimeDelta,
  computeBaseline,
} from "../../lib/entities";
import { FieldMatchBadge } from "../match/FieldMatchBadge";
import { toMgrs } from "../../lib/geo/mgrs";
import { cardWords, type Transaction } from "../../types";
import { isDeclined } from "../../lib/declined";
import { usd } from "../../lib/time-words";
import { MoneyText } from "../MoneyText";
import { RecordRows } from "./RecordRefValue";
import { modelWords } from "../../lib/tooltip-words/inspector";
import { tip } from "../ui/Tip";

interface Props {
  tx: Transaction;
  transactions: Transaction[];
  /** The record a Travel section above this body starts from. */
  travelFromId?: string;
}

/** Scorecard raw score at the precision ml_anomaly's Decision shows (3dp). The
 *  score is bimodal (most rows sit near 1e-28), so a bare "0.000" would read as a
 *  stub zero; say "<0.001" instead. */
function formatModelScore(score: number): string {
  return score < 0.001 ? "<0.001" : score.toFixed(3);
}

export function AuthInspector({ tx, transactions, travelFromId }: Props) {
  const stamp = useStamp();
  // A category gets a count where the story lists it: in a story that does not, it says what the MCC says.
  const byCategory = useSchema((s) => s.nodeFor("auth")?.pivotable?.includes("category"));
  // Find the chronologically-preceding transaction on the same card.
  const prior = useMemo(() => {
    const sorted = transactions
      .filter((t) => t.card_id === tx.card_id && t.id !== tx.id)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    let last: Transaction | undefined;
    for (const t of sorted) {
      if (t.timestamp >= tx.timestamp) break;
      last = t;
    }
    return last;
  }, [tx, transactions]);

  // The history at this merchant, newest first.
  const recentAtMerchant = useMemo(() => {
    return transactions
      .filter((t) => t.merchant_name === tx.merchant_name && t.id !== tx.id)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [tx, transactions]);

  // When Travel starts from the previous swipe, it already gives the time and the distance since it.
  const inTravel = prior !== undefined && prior.id === travelFromId;
  const priorDistance = prior
    ? haversineMiles(
        [prior.merchant_lat, prior.merchant_lng],
        [tx.merchant_lat, tx.merchant_lng]
      )
    : null;
  const mgrs = toMgrs(tx.merchant_lat, tx.merchant_lng);
  const priorTimeMs = prior ? timeDeltaMs(prior.timestamp, tx.timestamp) : null;

  // 30d rolling baseline ending JUST BEFORE this transaction - shows
  // analysts what's typical for this card.
  const baseline = useMemo(
    () => computeBaseline(transactions, tx.card_id, tx.timestamp),
    [transactions, tx]
  );

  // A stored 0 means that no score was given, so it is not a number to print.
  const scored = tx.risk_score > 0;
  const modelled = tx.ml_score != null && tx.ml_percentile != null;

  return (
    <>
      <InspectorSection title="Authorization">
        <InspectorField
          label="Amount"
          field="amount"
          value={<MoneyText text={usd(tx.amount)} row={tx} />}
          valueClass="text-[color:var(--r1-on-inspector)]"
        />
        <InspectorField
          label="Merchant"
          field="merchant_name"
          match={{ field: "merchant_name", value: tx.merchant_name }}
          value={
            <>
              <span className="text-text">{tx.merchant_name}</span>
              <FieldMatchBadge
                field="merchant_name"
                value={tx.merchant_name}
              />
            </>
          }
        />
        <InspectorField
          label="Channel"
          field="is_card_present"
          value={tx.is_card_present ? "Card present" : "Card not present"}
        />
        <InspectorField
          label="MCC"
          field="mcc"
          match={{ field: "mcc", value: tx.mcc }}
          value={
            <>
              <span className="text-text">{tx.mcc}</span>
              <FieldMatchBadge
                field="mcc"
                value={tx.mcc}
              />
              {tx.category && (
                <>
                  <span className="text-text">, {codeWords(tx.category)}</span>
                  {byCategory && <FieldMatchBadge field="category" value={tx.category} />}
                </>
              )}
            </>
          }
        />
      </InspectorSection>

      <InspectorSection title="Timing">
        <InspectorField label="Time" field="timestamp" value={stamp(tx.timestamp)} />
        {priorTimeMs !== null && !inTravel && (
          <InspectorField
            label="Δ Prior Auth"
            field="derived_prior_auth"
            value={formatTimeDelta(priorTimeMs)}
          />
        )}
      </InspectorSection>

      <InspectorSection title="Location">
        <InspectorField
          label="Latitude, longitude"
          field="merchant_lat"
          value={`${tx.merchant_lat.toFixed(4)}, ${tx.merchant_lng.toFixed(4)}`}
        />
        {mgrs && <InspectorField label="MGRS" field="derived_mgrs" value={mgrs} />}
        <InspectorField
          label="Country"
          field="merchant_country"
          match={{ field: "merchant_country", value: tx.merchant_country }}
          value={
            <>
              <span className="text-text">{tx.merchant_country}</span>
              <FieldMatchBadge
                field="merchant_country"
                value={tx.merchant_country}
              />
            </>
          }
        />
        {priorDistance !== null && !inTravel && (
          <InspectorField
            label="Δ Prior Geo"
            field="derived_prior_geo"
            value={`${priorDistance.toFixed(1)} mi`}
          />
        )}
      </InspectorSection>

      <InspectorSection title="Authorization details">
        <InspectorField
          label="Response"
          field="auth_response_code"
          value={[tx.auth_response_code, isDeclined(tx) ? "declined" : "approved"].filter(Boolean).join(", ")}
        />
        <InspectorField
          label="POS Entry"
          field="pos_entry_mode"
          match={{ field: "pos_entry_mode", value: tx.pos_entry_mode }}
          value={
            <>
              <span className={tx.is_fraud && tx.pos_entry_mode === "chip_fallback_swipe" ? "text-[color:var(--alarm-on-inspector)]" : "text-text"}>
                {codeWords(tx.pos_entry_mode)}
              </span>
              <FieldMatchBadge
                field="pos_entry_mode"
                value={tx.pos_entry_mode}
              />
            </>
          }
        />
        <InspectorField label="NRN" field="network_ref_number" value={tx.network_ref_number} />
        <InspectorField
          label="Terminal"
          field="terminal_id"
          match={{ field: "terminal_id", value: tx.terminal_id }}
          value={
            <>
              <span className="text-text">{tx.terminal_id}</span>
              <FieldMatchBadge
                field="terminal_id"
                value={tx.terminal_id}
              />
            </>
          }
        />
        <InspectorField
          label="Acquirer"
          field="acquirer"
          match={{ field: "acquirer", value: tx.acquirer }}
          value={
            <>
              <span className="text-text">{tx.acquirer}</span>
              <FieldMatchBadge
                field="acquirer"
                value={tx.acquirer}
              />
            </>
          }
        />
        <InspectorField
          label="Source"
          field="auth_source"
          match={{ field: "auth_source", value: tx.auth_source }}
          value={
            <>
              <span className="text-text">{plainCase(tx.auth_source.toUpperCase())}</span>
              <FieldMatchBadge
                field="auth_source"
                value={tx.auth_source}
              />
            </>
          }
        />
        {!tx.is_card_present && (
          <InspectorField label="3DS" field="is_3ds" value={tx.is_3ds ? "Yes" : "No"} valueClass={tx.is_fraud && !tx.is_3ds ? "text-[color:var(--alarm-on-inspector)]" : "text-text"} />
        )}
        <InspectorField label="Currency" field="currency" value={tx.currency} />
      </InspectorSection>

      {(scored || modelled) && (
        <InspectorSection title="Risk">
          {scored && (
            <InspectorField
              label="Score"
              field="risk_score"
              value={`${tx.risk_score} of 1000`}
              valueClass={
                tx.risk_score >= 700
                  ? "text-[color:var(--alarm-on-inspector)]"
                  : tx.risk_score >= 400
                  ? "text-[color:var(--r3-on-inspector)]"
                  : "text-text"
              }
            />
          )}
          {/* The scorecard's own number, a separate provenance from the seeded Score
              above. A rank, not "% fraud": calibration is untested. The tooltip takes focus so that
              the keyboard and a touch reach it too. */}
          {tx.ml_score != null && tx.ml_percentile != null && (
            <InspectorField
              label="Model"
              field="ml_score"
              value={
                <span
                  tabIndex={0}
                  className="focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                  {...tip(modelWords(formatModelScore(tx.ml_score), tx.ml_model_version))}
                >
                  {`${tx.ml_percentile.toFixed(1)} pct`}
                </span>
              }
            />
          )}
        </InspectorSection>
      )}

      <InspectorSection title="Card">
        <InspectorField
          label="PAN"
          field="card_id"
          match={{ field: "card_id", value: tx.card_id }}
          value={
            <>
              <span className="text-text">{cardWords(tx, "····")}</span>
              <FieldMatchBadge
                field="card_id"
                value={tx.card_id}
              />
            </>
          }
        />
        <InspectorField label="Balance" field="balance_after" value={usd(tx.balance_after)} />
      </InspectorSection>

      {baseline.avgDailyAuths > 0 && (
        <InspectorSection title="Baseline (30d)">
          <InspectorField
            label="Average spend a day"
            field="derived_avg_daily_spend"
            value={usd(baseline.avgDailySpend)}
          />
          <InspectorField
            label="Average authorizations a day"
            field="derived_avg_daily_auths"
            value={baseline.avgDailyAuths.toFixed(1)}
          />
          {baseline.topMerchants.length > 0 && (
            <div className="pt-1">
              <div className="font-mono text-[9px] uppercase tracking-widest text-muted mb-0.5">
                Top Merchants
              </div>
              {baseline.topMerchants.map((m) => (
                <div
                  key={m.name}
                  className="py-0.5 flex items-baseline justify-between font-mono text-[10px]"
                >
                  <span className="text-text truncate">{m.name}</span>
                  <span className="text-muted">{m.count}×</span>
                </div>
              ))}
            </div>
          )}
        </InspectorSection>
      )}

      {recentAtMerchant.length > 0 && (
        <InspectorSection title="At this merchant">
          <RecordRows
            key={tx.id}
            rows={recentAtMerchant.map((t) => ({
              match: t.is_fraud ? { kind: "fraud", tx: t } : { kind: "auth", tx: t },
              end: <span className="text-text"><MoneyText text={usd(t.amount)} row={t} /></span>,
            }))}
          />
        </InspectorSection>
      )}
    </>
  );
}
