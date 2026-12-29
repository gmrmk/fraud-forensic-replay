import { useState } from "react";
import { CreditCard } from "../components/CreditCard";
import { Facts } from "../components/Facts";
import { useData } from "../store/data";

const enabled = <span className="font-semibold" style={{ fontSize: 11 }}>Enabled</span>;

export function Cards() {
  const { account } = useData();
  const [locked, setLocked] = useState(false);
  if (!account) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
      <CreditCard
        network={account.card.network}
        bin={account.card.bin}
        lastFour={account.card.last_four}
        holder={account.customer.name}
        product={account.card.product_type ?? "Signature Cash Rewards"}
      />

      <div className="grid gap-4">
        <button
          type="button"
          role="switch"
          aria-checked={locked}
          title="A locked card declines new charges"
          onClick={() => setLocked((v) => !v)}
          className="flex items-center justify-between gap-3 bg-panel rounded-[14px] px-4 min-h-[60px] text-left font-semibold text-ink"
          style={{ fontSize: 13.5 }}
        >
          Lock card
          <span className={`relative flex-none inline-flex h-6 w-11 rounded-full transition-colors duration-200 ${locked ? "bg-fraud" : "bg-muted-strong"}`}>
            <span
              className={`inline-block h-5 w-5 mt-0.5 rounded-full bg-white transition-transform duration-200 ${locked ? "translate-x-[22px]" : "translate-x-0.5"}`}
            />
          </span>
        </button>

        <Facts
          title="Spending controls"
          rows={[
            ["International transactions", enabled],
            ["Online purchases", enabled],
            ["Recurring charges", enabled],
          ]}
        />
      </div>
    </div>
  );
}
