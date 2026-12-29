/**
 * The strip's line while its arrows walk the decisions: the decision's tag as the globe draws it,
 * its time and its whole note. Every entry is laid out in one grid cell and only the current one is
 * seen, so the strip keeps one height for the whole list: its height sets the globe's padding
 * (hooks/useBarPadding), and a change of padding stops a turn that a step has just started. The
 * tags of the hidden entries are real tags, so this is mounted only while the decisions are lit.
 */
import { memo } from "react";
import { useMoment } from "../hooks/useMoment";
import type { DecisionView } from "../lib/verdicts";
import { rowTint } from "./row-tint";
import { FocusButton } from "./ui";
import { TONE_STYLE } from "./verdict/tone-style";
import { VerdictCapsule } from "./verdict/VerdictCapsule";

function Entry({ d }: { d: DecisionView }) {
  const clock = useMoment();
  return (
    <span className="min-w-0 h-full flex flex-wrap items-center content-center gap-x-3 gap-y-1">
      <VerdictCapsule segments={[{ word: d.word, tone: d.tone, count: 1 }]} />
      <span className="font-mono text-[9px] text-[color:var(--ticker-status-on-panel)] tracking-widest flex-shrink-0">
        {clock(d.at)}
      </span>
      {/* The note is never cut: in a narrow strip it wraps under its tag, and a word longer than the line, such as a link, breaks. */}
      <span data-note className="font-mono text-[11px] leading-[14px] text-text min-w-0 flex-1 basis-[440px] break-words">
        {d.note}
      </span>
    </span>
  );
}

/** The hidden entries, which hold the height: memoised, so a tick of the clock redraws none. */
const Sizers = memo(function Sizers({ decisions }: { decisions: readonly DecisionView[] }) {
  return decisions.map((d) => (
    <div key={d.id} aria-hidden className="col-start-1 row-start-1 min-w-0 px-4 py-1 invisible">
      <Entry d={d} />
    </div>
  ));
});

interface Props {
  decisions: readonly DecisionView[];
  /** The current decision, or -1 before the first one. */
  index: number;
  onPress: () => void;
}

export function DecisionLine({ decisions, index, onPress }: Props) {
  const d = decisions[index];
  return (
    <div className="flex-1 min-w-0 grid">
      <Sizers decisions={decisions} />
      {/* The live region stays while the line is empty: one that is replaced is not read out. */}
      <div aria-live="polite" aria-atomic="true" className="col-start-1 row-start-1 min-w-0 grid">
        {d && (
          <FocusButton onClick={onPress} {...rowTint(`rgb(var(${TONE_STYLE[d.tone].rgb}))`)} className="min-w-0 px-4 py-1 text-left hover:bg-accent/5">
            <Entry d={d} />
          </FocusButton>
        )}
      </div>
    </div>
  );
}
