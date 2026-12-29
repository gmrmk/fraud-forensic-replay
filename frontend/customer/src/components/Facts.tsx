import type { ReactNode } from "react";

/** Named values, one to a line. A value too long for the line goes under its name. */
export function Facts({ title, rows }: { title?: string; rows: [string, ReactNode][] }) {
  return (
    <section className="bg-panel rounded-[14px] px-4 py-1">
      {title && <h2 className="font-sans text-muted-strong pt-2" style={{ fontSize: 10.5 }}>{title}</h2>}
      <dl className="divide-y divide-line" style={{ fontSize: 13 }}>
        {rows.map(([name, value]) => (
          <div key={name} className="flex flex-wrap items-center justify-between gap-x-4 min-h-11 py-1">
            <dt className="text-muted-strong">{name}</dt>
            <dd className="text-ink font-medium tnum min-w-0 break-words text-right ml-auto">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
