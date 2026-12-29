import { useClock } from "../store/clock";
import { useData } from "../store/data";
import { visibleTxns, currentBalance, lagosAlert } from "../lib/derive";
import { formatMoney } from "../lib/money";
import { BalanceOdometer } from "../components/BalanceOdometer";
import { CreditCard } from "../components/CreditCard";
import { FraudAlertBanner } from "../components/FraudAlertBanner";
import { TxnList } from "../components/TxnList";

export function Dashboard() {
  const t = useClock((s) => s.t);
  const rate = useClock((s) => s.rate); // scales the odometer roll to the playhead pace
  const { account, txns } = useData();

  const visible = visibleTxns(txns, t);
  const balance = currentBalance(visible);

  return (
    <div>
      <FraudAlertBanner alert={lagosAlert(visible)} onReview={() => { window.location.hash = "alerts"; }} />

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        {/* Side by side where there is room for two, else one under the other. */}
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(270px,1fr))] items-start">
          <section className="bg-panel rounded-2xl" style={{ padding: "15px 16px" }}>
            <h2 className="font-sans text-muted-strong" style={{ fontSize: 10.5 }}>Current balance</h2>
            <div className="mt-1">
              <BalanceOdometer value={balance} rate={rate} />
            </div>
            {account && (
              <div className="text-muted-strong tnum mt-1" style={{ fontSize: 11 }}>
                ${formatMoney(account.credit_limit - balance)} available of your ${formatMoney(account.credit_limit)} limit
              </div>
            )}
            <div className="text-ink font-semibold mt-3" style={{ fontSize: 13 }}>Minimum $35.00 due Jun 22</div>
          </section>

          {account && (
            <CreditCard
              network={account.card.network}
              bin={account.card.bin}
              lastFour={account.card.last_four}
              holder={account.customer.name}
              product={account.card.product_type ?? "Signature Cash Rewards"}
            />
          )}
        </div>

        <section>
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-ink font-bold" style={{ fontSize: 14 }}>Recent activity</h2>
            <a href="#transactions" className="inline-flex items-center min-h-11 px-1 text-indigo font-semibold" style={{ fontSize: 12 }}>
              View all
            </a>
          </div>
          {visible.length === 0 ? (
            <div className="bg-panel rounded-[14px] px-4 py-8 text-center text-muted-strong text-sm">No activity yet</div>
          ) : (
            <TxnList txns={visible.slice(0, 8)} />
          )}
        </section>
      </div>
    </div>
  );
}
