import type { ReactNode } from "react";
import { displayLabel } from "../../lib/manifest-fields";
import { sentenceLabel, sentenceValue } from "../../lib/plain-case";
import { fieldRowWords } from "../../lib/tooltip-words/inspector";
import type { MatchableField } from "../../lib/matches";
import { useMatches } from "../../store/matches";
import { pressWords, useMatchPressed } from "../match/MatchBadge";
import { tip } from "../ui/Tip";
import { FieldIcon } from "./LibraryIcon";

interface Props {
  label: string;
  value: ReactNode;
  /** Optional emphasis class (e.g. "text-signal" for fraud-relevant
   *  numbers). Default is `text-text`. */
  valueClass?: string;
  /** The attribute's field id: a vocabulary id, or the record's key in a manifest body. Given, the label
   *  starts with the field's library icon and names the attribute on hover. Left out, the row is drawn
   *  as before (a rule's values, a decision's notes). */
  field?: string;
  /** What the icon's press matches. Given with a value, the icon is a button. */
  match?: { field: MatchableField; value: string };
}

/** The row's icon as a button: it opens the value's Matches, and the same press closes them. */
function MatchIcon({ field, label, match }: { field: string; label: string; match: { field: MatchableField; value: string } }) {
  const toggle = useMatches((s) => s.toggle);
  const pressed = useMatchPressed(match.field, match.value);
  return (
    <button
      type="button"
      aria-label={`Matches for ${label}`}
      aria-pressed={pressed}
      onClick={() => toggle(match.field, match.value)}
      {...tip([`${label} ${sentenceValue(match.value)}`, pressWords(pressed)])}
      className="mr-1 inline-flex align-middle rounded-xs transition hover:text-[color:var(--r1-on-inspector)] aria-pressed:text-[color:var(--r1-on-inspector)] focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
    >
      <FieldIcon field={field} />
    </button>
  );
}

/** Inspector field primitive - a muted label floated left, value hard-right on the same
 *  line: left label, data RIGHT-justified, AND keep the single-line copy.
 *
 *  HOW both: the row is NOT a flex/grid (those insert a selection newline between
 *  cells). Instead the label `float-left` and the value is plain inline text in a
 *  `text-right` row - so the value right-aligns to the panel edge while the row
 *  stays one inline run, and a native selection copies a clean single line
 *  "label: value" (verified live via getSelection, no newline). A trailing nbsp
 *  on the label is the copy's `: ` gap. The label keeps 8 px to its right, so
 *  a long value never runs into it. The value keeps its mono face + the
 *  `valueClass` caller contract (20+ body call sites).
 *
 *  The label and a plain code are written as a sentence. No colon is drawn; it stays for a screen reader
 *  and for the copied line. */
export function InspectorField({
  label,
  value,
  valueClass = "text-text",
  field,
  match,
}: Props) {
  // The label and its hover read the same.
  const shown = sentenceLabel(displayLabel(label));
  return (
    <div className="py-0.5 text-[11px] leading-snug text-right overflow-hidden">
      <span className="float-left mr-2 text-left text-muted align-baseline" {...(field === undefined ? {} : tip(fieldRowWords(shown)))}>
        {field === undefined ? null : match?.value ? (
          <MatchIcon field={field} label={shown} match={match} />
        ) : (
          <FieldIcon field={field} className="mr-1 align-middle" />
        )}
        <span>{shown}</span><span className="sr-only">:</span>{" "}
      </span>
      <span className={`font-mono ${valueClass} align-baseline`}>{typeof value === "string" ? sentenceValue(value) : value}</span>
    </div>
  );
}
