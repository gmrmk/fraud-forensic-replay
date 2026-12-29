import { actionTextColor } from "../lib/decisions";
import type { Decision } from "../lib/decisions";
import { plainCase } from "../lib/plain-case";

interface Props {
  decision: Decision;
  /** Left out, the words stand as text: the head of the rule's own window. */
  onClick?: () => void;
  /** Decisions triggered by the inspected entity have their rule's name at full strength;
   *  the rest of the case's reached decisions have it muted. */
  emphasized?: boolean;
  /** How often the rule fired, said after its name. */
  times?: number;
}

/**
 * A rule that fired, as a row: the rule's name at the left, what the rule asks for at the right, and only a
 * decline in the alarm's colour (lib/decisions), so severity never rests on colour alone.
 *
 * Lives in the Inspector's Risk Indicators, where a click opens the rule's window, and at the head of that
 * window. The accessible name starts with the visible text (WCAG 2.5.3): "Account takeover, Step-up. Open the
 * rule." The focus ring is the base rule's (:focus-visible).
 * This covers rule findings. Business decisions draw on the globe as capsules, and each event a rule queued as a
 * flag until a decision works it (components/verdict).
 */
export function DecisionPill({
  decision,
  onClick,
  emphasized = true,
  times = 1,
}: Props) {
  const action = decision.decision;
  const isModel = decision.rule.kind === "ml-anomaly";
  const Tag = onClick ? "button" : "div";
  const press = (words: string) => (onClick ? { type: "button" as const, onClick, "aria-label": `${words}. Open the rule.` } : {});
  const hover = onClick ? "group-hover:underline underline-offset-2" : "";

  const name = plainCase(decision.verdict);
  const asks = plainCase(action.replaceAll("_", "-"));
  return (
    <Tag
      {...press(`${name}${isModel ? ", ML" : ""}, ${asks}`)}
      className={`flex w-full items-baseline justify-between gap-3 text-left text-[11px] leading-[19px] ${onClick ? "group cursor-pointer select-none" : ""}`}
    >
      <span className={`${hover} ${emphasized ? "text-text" : "text-muted"}`}>
        {name}
        {isModel ? <span className="text-muted">, ML</span> : null}
        {times > 1 ? <span className="text-muted">{` ×${times}`}</span> : null}
      </span>
      <span className="shrink-0 font-semibold" style={{ color: action === "DECLINE" ? actionTextColor(action) : "var(--text-muted)" }}>
        {asks}
      </span>
    </Tag>
  );
}
