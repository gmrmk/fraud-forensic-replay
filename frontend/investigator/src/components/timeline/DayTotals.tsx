// The day the playhead stands in: each number under its name.
import type { ReactNode } from "react";

export interface Figure {
  name: string;
  value: ReactNode;
  tip?: Record<string, string>;
}

export function DayTotals({ figures }: { figures: readonly Figure[] }) {
  if (figures.length === 0) return null;
  return (
    <dl data-day-totals className="flex">
      {figures.map((f) => (
        <div key={f.name} {...f.tip}>
          <dt className="whitespace-nowrap text-[9px] text-muted">{f.name}</dt>
          <dd className="whitespace-nowrap text-text">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
