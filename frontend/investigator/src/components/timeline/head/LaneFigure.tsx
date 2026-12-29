// frontend/investigator/src/components/timeline/head/LaneFigure.tsx
// The lane's number at the line: the value of the bar whose
// bucket holds the playhead, in the lane's full form. It stands beside the line where every number of
// the bar stands (`figureSide`), is placed by a transform and is a function of the playhead; the plot's
// width is read from the page when the plot's size changes, never at a tick, and that read is the only
// DOM read here. In play an hour lasts a few frames, so a lane that asks for it (`keep`) keeps its last
// number, in the muted colour and with its own hour in the tooltip, until the next bar begins.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { tip } from "../../ui/Tip";
import { figureSide } from "../../../lib/head-edge";
import { laneFigureWords } from "../../../lib/tooltip-words/head";
import { amount, span } from "../../../lib/time-words";
import { bucketAt, formatLaneNumber, laneValueAttr, lastBar, type LaneModel } from "../../../lib/timeline-lanes";
import type { TimelineProjector } from "../../../lib/timeline-projector";
import { useTimeForm } from "../../../hooks/useMoment";
import { usePlayhead } from "../../../store/playhead";
import { figureBox } from "./figure-box";

export interface LaneFigureProps {
  /** The lane's id, written as `data-lane-figure`, or as `data-lane-last` on a number that is kept. */
  laneId: string;
  lane: LaneModel;
  project: TimelineProjector;
  /** The lane's name, for the tooltip. */
  name: string;
  /** The plot's width in px, when its owner knows it. Left out, the figure reads its own box's
   *  width from the page, which is the plot's width, and again when that changes. */
  plotPx?: number;
  /** Keep the last bar's number while no bar holds the playhead. */
  keep?: boolean;
}

export function LaneFigure({ laneId, lane, project, name, plotPx, keep = false }: LaneFigureProps) {
  const playhead = usePlayhead((s) => s.playhead);
  const wrap = useRef<HTMLDivElement | null>(null);
  const [measured, setMeasured] = useState(0);

  // The observer reports the box's size when it starts and whenever the size changes.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (plotPx !== undefined || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setMeasured(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [plotPx]);

  const at = project.pct(playhead);
  const bar = keep ? lastBar(lane, playhead) : bucketAt(lane, playhead);
  const over = bar !== null && playhead >= bar.t + lane.step;
  // The hour in the words follows the clock's switch, read as the head's clock and tab
  // read it. The words hold a date format: they are built when the bar or the form changes, not
  // at a tick.
  const form = useTimeForm();
  const words = useMemo(
    () =>
      bar
        ? tip(laneFigureWords(name, span(bar.t, lane.step, form), amount(bar.value, lane.unit), over))
        : {},
    [bar, over, form, lane.step, lane.unit, name],
  );
  const shown = bar !== null && at >= 0 && at <= 100;
  const plot = plotPx ?? measured;
  const text = bar ? formatLaneNumber(bar.value, lane.decimals) : "";
  const side = figureSide((at / 100) * plot, plot, text.length);

  return (
    <div ref={wrap} aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 7 }}>
      {shown && bar ? (
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: "100%", transform: `translateX(${Math.min(at, 100)}%)` }}>
          <span
            {...(over ? { "data-lane-last": laneId } : { "data-lane-figure": laneId, "data-lane-figure-value": laneValueAttr(bar.value, lane.decimals) })}
            data-side={side}
            {...words}
            className={`font-mono text-[10px] ${over ? "text-[color:var(--caption-on-glass)]" : "text-text"}`}
            style={{ ...figureBox(side), top: 1, lineHeight: "12px" }}
          >
            {text}
          </span>
        </div>
      ) : null}
    </div>
  );
}
