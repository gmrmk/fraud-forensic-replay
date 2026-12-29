/**
 * The circle of one stop of the investigator's path, with its number: on the globe, in the list, on the Timeline's
 * track and over the chart by day. Filled once the playhead has reached the stop, hollow with a dashed ring before
 * that; a stop that waits is hollow with a whole ring. A small circle without a number is a record he marked outside
 * the path.
 *
 * Colour alone never tells the decision. On the globe and over the chart its sign hangs at the lower right edge. In the
 * list the word stands beside the circle, and under the track the record's own plate carries the sign, so the circle has
 * none in either place.
 *
 * What this file does not do: it takes no press and has no words. The button round it has both.
 */
import { DISC_GROUND, discColour } from "../../lib/marks/disc";
import type { StopFacts } from "../../lib/trail";
import { DispositionGlyph } from "../marks/glyphs";

interface Props {
  /** The stop's number, or null for a record outside the path. */
  n: number | null;
  facts: Pick<StopFacts, "disposition" | "notes">;
  size: "map" | "list" | "track" | "day";
  /** The playhead has not reached the stop. */
  later?: boolean;
  /** Pointed at, or selected. */
  on?: boolean;
  /** A dimmed path's strength; full when absent. */
  opacity?: number;
}

/** The box without its sheet; theme/quiet.css gives the drawn sizes by `data-stop-disc`. */
const LARGE = "h-[18px] w-[18px] text-[10px]";
const TRACK = "h-[13px] min-w-[13px] px-[1.5px] text-[8px]";
const SMALL = "h-[12px] w-[12px]";

export function StopDisc({ n, facts, size, later = false, on = false, opacity }: Props) {
  const { disposition } = facts;
  const colour = discColour(facts);
  const hollow = later || disposition === "wait";
  const signed = disposition !== "none" && n !== null && (size === "map" || size === "day");
  return (
    <span
      data-stop-disc={n === null ? "small" : size}
      data-long={(n !== null && n > 99) || undefined}
      data-later={later || undefined}
      data-waits={disposition === "wait" || undefined}
      data-on={on || undefined}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-mono font-semibold leading-none tabular-nums ${n === null ? SMALL : size === "track" ? TRACK : LARGE}`}
      style={{
        background: hollow ? DISC_GROUND : colour,
        color: hollow ? colour : DISC_GROUND,
        borderWidth: size === "track" ? 1.5 : 2,
        borderStyle: later ? "dashed" : "solid",
        borderColor: colour,
        // The ground stands round every circle, so that it reads on any map and beside its neighbour.
        boxShadow: `0 0 0 2px ${DISC_GROUND}${on ? ", 0 0 0 3.5px var(--text)" : ""}`,
        ...(opacity === undefined ? null : { opacity }),
      }}
    >
      {n}
      {signed && (
        <span data-disc-sign className="absolute rounded-full p-[2px]" style={{ right: -10, bottom: -9, background: DISC_GROUND }}>
          <DispositionGlyph disposition={disposition} />
        </span>
      )}
    </span>
  );
}
