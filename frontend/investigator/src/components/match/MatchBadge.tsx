/**
 * MatchBadge - the count beside an attribute. A press opens the Matches of the
 * field=value pair in the left list, and the same press closes them.
 *
 * Red when the value stands apart from the others of its field (lib/matches standsApart), cyan otherwise.
 *
 * Look: a plate around the count: a
 * square box, a 1 px line in the tag's own colour at 60 percent, and a fill of
 * that colour at --tag-fill. Red has bold digits and cyan a medium weight, so
 * the difference reads without colour. While its Matches is open the plate is
 * filled with that colour and the digits take the panel's. The plate adds no
 * text, and the tone rule below is untouched. Text, line and fill take the on-panel colours
 * (`--alarm-on-panel`, `--r1-on-panel`) set inline: Tailwind's text-signal and
 * text-accent are the raw slots, which fall short of 4.5:1 in the colour-blind
 * and light cells. Stays a bespoke <button>: Pill emits data-active, not the data-tone /
 * data-badge / ×count selector contract MatchBadge.test.tsx and the matches
 * list rely on. No hit-area pseudo-element: the Inspector's value cell is
 * 19 px tall with overflow hidden, which would clip one.
 */
import { useMatches } from "../../store/matches";
import { standsApart, type MatchableField } from "../../lib/matches";
import { tip } from "../ui/Tip";

interface Props {
  field: MatchableField;
  value: string;
  count: number;
  /** The counts of the field's other values. */
  others: readonly number[];
}

/** Whether the open Matches is this value's, of every kind: what each press that opens it shows as pressed. */
// eslint-disable-next-line react-refresh/only-export-components -- the state of a press sits with the count that first showed it
export const useMatchPressed = (field: MatchableField, value: string): boolean =>
  useMatches((s) => s.active?.mode === "field" && s.active.field === field && s.active.value === value && s.active.kind === undefined);

/** The last line of a press's hover: what the next press does. */
// eslint-disable-next-line react-refresh/only-export-components -- the same
export const pressWords = (open: boolean): string => (open ? "Press to close the matches." : "Press to find the matches.");

type Tone = "cyan" | "red";

/** The plate around the count: a square box (1 px radius), a 1 px line in the tag's own colour at 60
 *  percent, and a fill of that colour at --tag-fill (theme/tokens.ts tagFillOf, a whole percent per
 *  palette cell). The two colours are the .tag-plate class (index.css: currentColor mixed at 60
 *  percent and at --tag-fill); the box is here. 1 px above and below and 3 px at the sides; the line
 *  height is pinned in px so the box stays 13.5 px tall (9.5 px line, 2 px padding, 2 px border), as
 *  the old 1.5 line was. */
const PLATE: React.CSSProperties = {
  borderWidth: 1,
  borderStyle: "solid",
  borderRadius: 1,
  padding: "1px 3px",
  lineHeight: "9.5px",
};

// Red and cyan share the plate; weight tells them apart without colour.
const TONE: Record<Tone, { ink: string; weight: number }> = {
  cyan: { ink: "var(--r1-on-panel)", weight: 500 },
  red: { ink: "var(--alarm-on-panel)", weight: 700 },
};

export function MatchBadge({ field, value, count, others }: Props) {
  const toggle = useMatches((s) => s.toggle);
  const pressed = useMatchPressed(field, value);
  if (count === 0) return null;
  const t: Tone = standsApart(count, others) ? "red" : "cyan";
  const { ink, weight } = TONE[t];

  return (
    <button
      type="button"
      data-badge
      data-tone={t}
      aria-pressed={pressed}
      onClick={(e) => {
        e.stopPropagation();
        toggle(field, value);
      }}
      style={{
        ...PLATE,
        fontWeight: weight,
        color: pressed ? "rgb(var(--panel-base))" : ink,
        ...(pressed && { backgroundColor: ink, borderColor: ink }),
      }}
      className="tag-plate inline-block ml-1 font-mono text-[10px] align-middle transition hover:underline underline-offset-2 active:scale-[0.95] motion-reduce:transition-none"
      aria-label={`Open matches for ${field}=${value} (${count} matches)`}
      {...tip(["Records with this value", pressWords(pressed)])}
    >
      ×{count.toLocaleString("en-US")}
    </button>
  );
}
