/**
 * The plate of the investigator's path that reads the numbers of several stops: a pill of the height of a
 * stop's circle (StopDisc), 16 px on the track and 20 px over the chart by day.
 *
 * What this file does not do: it holds no state, reads no store, makes no tooltip and takes no press
 * (the button around it does).
 */
import { PLATE as GROUND } from "../verdict/tone-style";
import { DISC_GROUND } from "../../lib/marks/disc";
import { TRACK_PLATE } from "./track-geometry";

interface Props {
  /** What the plate reads: `plateLabel(nums)`. */
  label: string;
  size: "timeline" | "day";
  /** The plate's own opacity (a path dimmed, a stop ahead of the playhead); full when absent. */
  opacity?: number;
  /** The playhead has not reached its stops: a dashed edge, as their circles have. */
  later?: boolean;
  /** Pointed at, or selected: the second ring of the circles. */
  on?: boolean;
}

/** The pill's height, its circle's own: on the track, and over the chart by day. */
const PILL = { timeline: TRACK_PLATE.size, day: 20 } as const;

export function StopPlate({ label, size, opacity, later = false, on = false }: Props) {
  return (
    <span
      data-stop-plate={size}
      data-later={later || undefined}
      data-on={on || undefined}
      className="flex items-center justify-center font-mono font-semibold tabular-nums leading-none whitespace-nowrap rounded-full text-[8px]"
      style={{
        background: GROUND,
        // Longhands, so the border reads back in a test environment that cannot split a shorthand holding a var().
        borderWidth: 1.5,
        borderStyle: later ? "dashed" : "solid",
        borderColor: "var(--text)",
        color: "var(--text)",
        height: PILL[size],
        minWidth: PILL[size],
        paddingInline: TRACK_PLATE.pillPad,
        boxShadow: `0 0 0 2px ${DISC_GROUND}${on ? ", 0 0 0 3.5px var(--text)" : ""}`,
        ...(opacity === undefined ? null : { opacity }),
      }}
    >
      {label}
    </span>
  );
}
