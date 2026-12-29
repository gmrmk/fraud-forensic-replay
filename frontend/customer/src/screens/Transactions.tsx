import { useState } from "react";
import { useClock } from "../store/clock";
import { useData } from "../store/data";
import { visibleTxns, categoryLabel } from "../lib/derive";
import { filterTxns } from "../lib/filter";
import { setParams, useRoute } from "../lib/route";
import { TxnList } from "../components/TxnList";

export function Transactions() {
  const t = useClock((s) => s.t);
  const { txns } = useData();
  const { params } = useRoute();
  const q = params.get("q") ?? "";
  const categories = Array.from(new Set(txns.map((tx) => tx.category))).sort();
  const category = categories.find((c) => c === params.get("category")) ?? "";
  const flaggedOnly = params.get("flagged") === "1";
  const [shown, setShown] = useState(25);

  const set = (key: string, value: string) => {
    if (value) params.set(key, value);
    else params.delete(key);
    setParams("transactions", params);
  };

  const visible = visibleTxns(txns, t);
  const filtered = filterTxns(visible, { q, category: category || undefined, flaggedOnly });

  return (
    <div>
      <div className="mb-4 flex items-center gap-3 flex-wrap">
        <input
          type="text"
          value={q}
          onChange={(e) => set("q", e.target.value)}
          aria-label="Search transactions"
          placeholder="Search transactions…"
          className="w-full sm:w-[220px] min-h-11 bg-panel border border-line rounded-[9px] px-3 text-ink placeholder:text-muted-strong focus:border-indigo"
          style={{ fontSize: 13 }}
        />
        <select
          value={category}
          onChange={(e) => set("category", e.target.value)}
          aria-label="Category"
          className="min-h-11 bg-panel border border-line rounded-[9px] px-3 text-ink focus:border-indigo"
          style={{ fontSize: 13 }}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{categoryLabel(c)}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 min-h-11 text-muted-strong cursor-pointer" style={{ fontSize: 13 }}>
          <input
            type="checkbox"
            checked={flaggedOnly}
            onChange={(e) => set("flagged", e.target.checked ? "1" : "")}
            className="accent-fraud"
          />
          Flagged only
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-panel rounded-[14px] px-4 py-8 text-center text-muted-strong text-sm">
          {visible.length === 0 ? "No activity yet" : "No transactions match your filters"}
        </div>
      ) : (
        <TxnList txns={filtered.slice(0, shown)} />
      )}
      {filtered.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + 25)} className="mt-3 w-full min-h-11 rounded-[9px] bg-panel text-indigo font-semibold" style={{ fontSize: 13 }}>
          Show more
        </button>
      )}
    </div>
  );
}
