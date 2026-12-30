import { PLATE, TONE_STYLE } from "./tone-style";
import type { PileSegment } from "../../lib/verdict-piles";

interface Props {
  segments: readonly PileSegment[];
  lit?: boolean;
  dim?: boolean;
  /** Not one of the records of the open Matches or path: its words are grey. */
  outside?: boolean;
}

/** Key takeover is red in every colour scheme; every other word takes its tone's colour. */
const wordColour = (s: PileSegment): string => (s.word === "KEY TAKEOVER" ? "var(--key-takeover)" : TONE_STYLE[s.tone].text);

/** A decision's word in its status colour: one segment per word, ×N when a pile counts several.
 *  A square neutral plate with each word in its tone. Lit is a 1 px outline in the lead tone; only
 *  opacity transitions. Visual only; the caller wraps it in the button that owns the name and the
 *  action. */
export function VerdictCapsule({ segments, lit = false, dim = false, outside = false }: Props) {
  const lead = TONE_STYLE[segments[0]?.tone ?? "unknown"];
  return (
    <span
      data-verdict-capsule
      data-lit={lit}
      data-outside={outside || undefined}
      className="inline-flex items-stretch shrink-0 whitespace-nowrap font-mono text-[9px] leading-none tracking-[0.18em] uppercase font-semibold transition-opacity duration-150 motion-reduce:transition-none"
      style={{
        background: PLATE,
        padding: "3px 0",
        boxShadow: lit && !outside ? `0 0 0 1px ${lead.text}` : undefined,
        opacity: dim ? 0.45 : 1,
      }}
    >
      {segments.map((s) => (
        <span
          key={s.word}
          data-tone={s.tone}
          data-short={s.word.length <= 3 || undefined}
          className="flex items-center gap-1"
          style={{ color: outside ? "var(--text-muted)" : wordColour(s), padding: "0 6px" }}
        >
          {s.word}
          {s.count > 1 && <span className="tracking-normal text-[color:var(--text-muted)]">×{s.count}</span>}
        </span>
      ))}
    </span>
  );
}
