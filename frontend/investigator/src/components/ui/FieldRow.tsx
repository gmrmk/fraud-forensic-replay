import type { ReactNode } from "react";
import { Eyebrow } from "./Eyebrow";

export interface FieldRowProps {
  label: ReactNode;
  value: ReactNode;
  /** A css color or var for the value (e.g. var(--alarm) for hot numbers). */
  valueTone?: string;
}

/** A label at the left and its value, in mono, at the right. */
export function FieldRow({ label, value, valueTone }: FieldRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <Eyebrow size="xs" tone="muted" className="shrink-0">
        {label}
      </Eyebrow>
      <span className="truncate text-right text-[11px] text-text" style={{ fontFamily: "var(--mono)", color: valueTone }}>
        {value}
      </span>
    </div>
  );
}
