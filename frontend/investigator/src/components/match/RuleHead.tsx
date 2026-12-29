import { Fragment } from "react";
import type { Decision } from "../../lib/decisions";
import { isMatchableField, type PivotContext } from "../../lib/matches";
import { sentenceValue } from "../../lib/plain-case";
import { InspectorField } from "../inspector/InspectorField";
import { tip } from "../ui/Tip";
import { FieldMatchBadge } from "./FieldMatchBadge";

/** What a rule is and what it read in this case: the rule's own words, fixed in the scenario's manifest and the same
 *  for every finding, then each value, with the rule's limit beside the values that have one. */
export function RuleHead({ decision, context }: { decision: Decision; context: PivotContext }) {
  const what = decision.rule.sop?.what;
  return (
    <div data-rule-head className="px-3 pb-2">
      {what ? <p className="m-0 pb-2 text-pretty text-[11px] leading-snug text-text">{what}</p> : null}
      {/* One grid, so the values end at one edge and the limits at the next. A long name takes a second line in its
          own column, and its value stays on the first. */}
      <div className="grid grid-cols-[minmax(min-content,1fr)_auto_max-content] items-baseline gap-x-3">
        {decision.thresholds.map((t) => (
          <Fragment key={t.label}>
            <div className="py-0.5 text-[11px] leading-snug text-muted">
              {t.label}
              <span className="sr-only">:</span>
            </div>
            <div className="py-0.5 text-right font-mono text-[11px] leading-snug text-text">{sentenceValue(t.actual)}</div>
            <div {...tip(["The rule's limit"])} className="text-right font-mono text-[9px] text-muted">
              {t.bound}
            </div>
          </Fragment>
        ))}
      </div>
      {decision.inputs.map(({ label, value, field }) => (
        <InspectorField
          key={label}
          label={label}
          value={
            isMatchableField(field, context) ? (
              <>
                {value}
                <FieldMatchBadge field={field} value={value} context={context} />
              </>
            ) : (
              value
            )
          }
        />
      ))}
    </div>
  );
}
