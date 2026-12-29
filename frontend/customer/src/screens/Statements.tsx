import { Download } from "lucide-react";

// `due` is set while the statement is still to be paid.
const STATEMENTS = [
  { period: "May 2026", balance: "$1,204.18", due: "Jun 22" },
  { period: "Apr 2026", balance: "$987.44" },
  { period: "Mar 2026", balance: "$1,531.90" },
];

/** The statement as a file the browser saves: there is no server to ask for one. */
function fileOf({ period, balance, due }: (typeof STATEMENTS)[number]): string {
  const lines = [
    `Corrivale statement, ${period}`,
    `Closing balance: ${balance}`,
    due ? `Minimum $35.00 due ${due}` : "Paid",
    "Synthetic data. Fictional people and merchants.",
  ];
  return `data:text/plain;charset=utf-8,${encodeURIComponent(lines.join("\n"))}`;
}

export function Statements() {
  return (
    <div className="bg-panel rounded-[14px] divide-y divide-line">
      {STATEMENTS.map((s) => (
        <a
          key={s.period}
          href={fileOf(s)}
          download={`corrivale-statement-${s.period.toLowerCase().replace(" ", "-")}.txt`}
          aria-label={`Download ${s.period} statement`}
          title="Download statement"
          className="flex items-center gap-3 px-4 py-2 first:rounded-t-[14px] last:rounded-b-[14px] hover:bg-bg"
        >
          <div className="flex-1 min-w-0">
            <h2 className="font-sans text-ink font-semibold" style={{ fontSize: 13.5 }}>{s.period}</h2>
            <div className="tnum text-muted-strong mt-0.5" style={{ fontSize: 11.5 }}>Closing balance {s.balance}</div>
            <div className={`mt-0.5 ${s.due ? "text-ink font-semibold" : "text-muted-strong"}`} style={{ fontSize: 11.5 }}>
              {s.due ? `Minimum $35.00 due ${s.due}` : "Paid"}
            </div>
          </div>
          <Download size={15} className="flex-none text-indigo" />
        </a>
      ))}
    </div>
  );
}
