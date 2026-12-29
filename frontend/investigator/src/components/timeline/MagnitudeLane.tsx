/**
 * MagnitudeLane: one bar lane of the case timeline, for a manifest kind that declares a
 * magnitude. A 24 px header (a fold button with the lane's name) over a
 * 24 px plot of bars on a 1 px baseline. The model (lib/timeline-lanes) owns the scale, the
 * pieces of a bar and its width; this file only places what the model gives.
 *
 * What changes at a playhead tick is the head's line and the number at it (each reads the playhead
 * itself); the bars and the header are memoised on the lane and the projector. The lane is
 * not a control apart from its fold button: a mouse-down on the plot is the shell's, which
 * seeks and starts the scrub through the handler in the slot.
 *
 * `inset` moves the plot right and nothing else, so it lines up with the rows' plots; `whose` is the
 * name of the one row the lane shows, which the header, the group's name and the words say; `head`
 * hands the lane the grids its line reads; `below` renders after an open plot. The lane's sentences
 * are in lib/tooltip-words/lane.
 *
 * A lane with no bars (the one row alone has no value for it, section 8, Solo) is drawn as any
 * other: its header, the row's name, and an empty plot. It carries `data-lane-empty`.
 */
import { memo, useId, type ReactElement, type ReactNode } from "react";
import { useTimeForm } from "../../hooks/useMoment";
import { tip } from "../ui/Tip";
import { FoldMark } from "./FoldMark";
import { HeadSled } from "./head/HeadSled";
import { LaneFigure } from "./head/LaneFigure";
import type { BucketGrid } from "../../lib/head-edge";
import { amount, span } from "../../lib/time-words";
import { laneBarWords, laneFoldWords } from "../../lib/tooltip-words/lane";
import {
  LANE_EDGE_VAR,
  LANE_FILL_ALPHA,
  LANE_PLOT_PX,
  barPieces,
  barWidthPct,
  cssRgb,
  laneHeadParts,
  laneName,
  lanePlotLabel,
  laneTitle,
  type LaneBar,
  type LaneModel,
  type LanesSlot,
} from "../../lib/timeline-lanes";
import type { TimelineProjector } from "../../lib/timeline-projector";

interface MagnitudeLaneProps {
  lane: LaneModel;
  slot: LanesSlot;
  collapsed: boolean;
  onToggle: (kind: string) => void;
  formatTime: (ms: number) => string;
  /** Px of the plot's left offset; the header keeps the panel's left edge. 0 or left out: none. */
  inset?: number;
  /** The name of the one row the lane shows (solo); left out, the lane adds all rows. */
  whose?: string;
  /** The head's pieces: the grids of every lane the pack draws, which the line's veil reads. */
  head: { grids: readonly BucketGrid[] };
  /** Rendered after the plot while the lane is open (the lane's lines open into it). */
  below?: ReactNode;
}

interface BucketProps {
  bar: LaneBar;
  lane: LaneModel;
  left: number;
  width: number;
  /** The words of the bar (lib/tooltip-words/lane), built once for the lane, not at a tick. */
  words: readonly string[];
}

/** One bucket. SHORTCUT: one element per bucket (a wrapper and its pieces), placed by percent.
 *  It holds while a window shows a few hundred buckets; a pack with tens of thousands of
 *  buckets in view would want a canvas or a decimated series instead. */
function Bucket({ bar, lane, left, width, words }: BucketProps) {
  return (
    <div
      data-bucket
      {...tip(words, cssRgb(lane.palette))}
      {...(bar.cut ? { "data-cut": "" } : {})}
      style={{ position: "absolute", top: 0, height: LANE_PLOT_PX, left: `${left}%`, width: `${width}%`, minWidth: "1px" }}
    >
      {barPieces(bar, LANE_PLOT_PX).map((piece) => (
        <div
          key={piece.cap ? "cap" : "body"}
          data-bar-piece
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: piece.bottom,
            height: piece.height,
            boxSizing: "border-box",
            backgroundColor: cssRgb(lane.palette, LANE_FILL_ALPHA),
            borderStyle: "solid",
            borderColor: `rgb(var(${LANE_EDGE_VAR}))`,
            // A piece on the baseline has no bottom edge (a 1 px bar is one row, not two).
            borderWidth: piece.cap ? "1px" : "1px 1px 0 1px",
          }}
        />
      ))}
    </div>
  );
}

const LaneBars = memo(function LaneBars({ lane, project, whose }: { lane: LaneModel; project: TimelineProjector; whose: string | undefined }) {
  const width = barWidthPct(lane, project);
  // The hour in a bar's words follows the clock's switch. Only the bars in the window
  // are given words, and they are built when the lane, the window, the row or the form changes.
  const form = useTimeForm();
  const name = laneTitle(lane);
  const top = amount(lane.scale.top, lane.unit);
  const buckets: ReactElement[] = [];
  for (const bar of lane.bars) {
    const left = project.pct(bar.t);
    // Reaches into the window: its own left edge under 100 and its own right edge above 0.
    if (left < 100 && left + width > 0) {
      const words = laneBarWords(name, whose, span(bar.t, lane.step, form), amount(bar.value, lane.unit), bar.cut ? top : null);
      buckets.push(<Bucket key={bar.t} bar={bar} lane={lane} left={left} width={width} words={words} />);
    }
  }
  return <>{buckets}</>;
});

/** The comma between two parts of the button is aria-hidden, with a space as text after it, so the spoken
 *  name reads as words and not as one. */
const COMMA = (
  <span className="shrink-0 whitespace-pre">
    <span aria-hidden="true">,</span>{" "}
  </span>
);

export const MagnitudeLane = memo(function MagnitudeLane({ lane, slot, collapsed, onToggle, formatTime, inset = 0, whose, head, below }: MagnitudeLaneProps) {
  const plotId = useId();
  const { label } = laneHeadParts(lane);
  return (
    <div
      role="group"
      aria-label={whose ? `${laneName(lane)}, ${whose} alone` : laneName(lane)}
      data-magnitude-lane={lane.id}
      {...(whose ? { "data-lane-whose": whose } : {})}
      {...(lane.bars.length === 0 ? { "data-lane-empty": "" } : {})}
      style={{ marginTop: 4 }}
    >
      <div data-magnitude-header className="flex h-6 items-center font-mono text-[8px] uppercase tracking-[0.18em]">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={plotId}
          {...tip(laneFoldWords(lane, whose, !collapsed))}
          onClick={() => onToggle(lane.kind)}
          // `uppercase` again here: the app's reset sets a button's text-transform to none.
          className="flex h-6 min-w-0 items-center whitespace-nowrap uppercase text-text"
        >
          <FoldMark open={!collapsed} />
          <span data-magnitude-node className="min-w-0 truncate">
            {lane.nodeLabel}
          </span>
          {label ? (
            <>
              {COMMA}
              <span data-magnitude-label className="shrink-0">
                {label}
              </span>
            </>
          ) : null}
          {/* The one row the lane shows: it is cut by the box, and its whole name is in the group's name and the button's words. */}
          {whose ? (
            <>
              {COMMA}
              <span data-magnitude-whose className="min-w-0 truncate">
                {whose}
              </span>
            </>
          ) : null}
        </button>
      </div>
      {/* The baseline is the plot's bottom border (classes, so no colour variable is written here);
          the content box keeps it outside the plot's 24 px, and it goes when the plot is hidden. */}
      <div
        id={plotId}
        hidden={collapsed}
        role="img"
        aria-label={lanePlotLabel(lane, formatTime)}
        data-magnitude-plot
        // cursor-pointer and select-none as on the track: a mouse-down here seeks and scrubs.
        className="border-b border-panel-border cursor-pointer select-none"
        // The inset moves the plot alone, by its own margin: the header and the bars' percents stay.
        style={{ height: LANE_PLOT_PX, boxSizing: "content-box", position: "relative", overflow: "hidden", ...(inset > 0 ? { marginLeft: inset } : {}) }}
        onMouseDown={slot.onPlotMouseDown}
      >
        <LaneBars lane={lane} project={slot.project} whose={whose} />
        <HeadSled project={slot.project} grids={head.grids} />
        <LaneFigure laneId={lane.id} lane={lane} project={slot.project} name={laneTitle(lane)} keep />
      </div>
      {collapsed ? null : below}
    </div>
  );
});
