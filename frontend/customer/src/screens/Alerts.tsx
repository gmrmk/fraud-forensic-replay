import { useClock } from "../store/clock";
import { useData } from "../store/data";
import { visibleTxns, fraudAlerted, lagosAlert } from "../lib/derive";
import { TxnList } from "../components/TxnList";
import { Once } from "../components/Once";

export function Alerts() {
  const t = useClock((s) => s.t);
  const { txns } = useData();
  const visible = visibleTxns(txns, t);

  if (!fraudAlerted(visible)) {
    return <div className="bg-panel rounded-[14px] px-4 py-12 text-center text-muted-strong text-sm">No unusual activity</div>;
  }
  const lagos = lagosAlert(visible);

  return (
    <div className="grid gap-4">
      <section className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-fraud-bg rounded-[13px] px-4 py-3.5">
        <div className="flex-1 min-w-[220px]">
          <h2 className="font-sans text-fraud font-bold" style={{ fontSize: 13.5 }}>Did you make these charges?</h2>
          {lagos && (
            <p className="mt-0.5" style={{ fontSize: 12, color: "#9b443a" }}>
              Your card was used in person in Lagos, Nigeria, {Math.round(lagos.miles).toLocaleString("en-US")} mi from
              your last purchase.
            </p>
          )}
        </div>
        <Once label="Dispute charges" done="Dispute sent" className="w-full sm:w-auto px-4" idle="bg-fraud text-white" />
      </section>

      <TxnList txns={visible.filter((x) => x.is_fraud === 1)} allFlagged />
    </div>
  );
}
