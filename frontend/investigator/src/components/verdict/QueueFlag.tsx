import { PLATE } from "./tone-style";

interface Props { text: string; count?: number; outside?: boolean }

/** A queued event's flag: the rule's name on the same square neutral plate as a decision's mark, in
 *  the queue colour, or grey while it is outside the open Matches or path. The name tells it from a
 *  decision's word without colour. Visual only; the caller
 *  wraps it in the button that owns the name and the action. */
export function QueueFlag({ text, count = 1, outside = false }: Props) {
  return (
    <span
      data-queue-flag
      data-outside={outside || undefined}
      className="inline-flex shrink-0 whitespace-nowrap font-mono text-[9px] leading-none tracking-[0.18em] uppercase font-semibold"
      style={{ background: PLATE, padding: "3px 0" }}
    >
      <span style={{ color: outside ? "var(--text-muted)" : "var(--verdict-queue-on-panel)", padding: "0 6px" }}>
        {count > 1 ? `${text} ×${count}` : text}
      </span>
    </span>
  );
}
