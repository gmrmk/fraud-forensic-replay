// The case by day: one step for each day, as high as its count of events, in the
// chart's own colour, and over it in red the events that are severe that day. The red part has an edge in
// the panel's colour, because the two colours stand close. It is a picture on the scale of the track it
// belongs to: a press falls through to the slider it lies in, or goes to `onDay`. Each day names itself on
// hover.
import { memo } from "react";
import { HOU_TZ } from "../../lib/houston-day";
import { dayCountWords } from "../../lib/tooltip-words/bar";
import type { TimelineProjector } from "../../lib/timeline-projector";
import type { DayDensityCell } from "./TimelineShell";
import { HeadSled } from "./head/HeadSled";
import { tip } from "../ui/Tip";

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: HOU_TZ });
const NO_GRIDS = [] as const;

export interface DayChartProps {
  cells: readonly DayDensityCell[];
  project: TimelineProjector;
  height: number;
  onDay?: (cell: DayDensityCell) => void;
}

export const DayChart = memo(function DayChart({ cells, project, height, onDay }: DayChartProps) {
  if (cells.length === 0) return null;
  const top = Math.max(1, ...cells.map((c) => c.count));
  // A day with any event stands at least 2 px high, so a quiet day beside a busy one is still seen.
  const y = (n: number) => (n > 0 ? 100 - Math.max((n / top) * 100, 200 / height) : 100);
  const last = cells[cells.length - 1];
  const steps = cells.map((c) => `L${c.leftPct} ${y(c.count)}L${c.leftPct + c.widthPct} ${y(c.count)}`).join("");
  return (
    <div data-day-chart className="relative" style={{ height }} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d={`M${cells[0].leftPct} 100${steps}L${last.leftPct + last.widthPct} 100Z`} fill="var(--chart)" />
        {cells.map((c) => {
          const severe = c.severeCount ?? 0;
          return severe > 0 ? (
            <rect
              key={c.leftPct}
              x={c.leftPct}
              width={c.widthPct}
              y={y(severe)}
              height={100 - y(severe)}
              fill="var(--alarm)"
              stroke="var(--surface)"
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
              style={{ paintOrder: "stroke" }}
            />
          ) : null;
        })}
      </svg>
      {cells.map((c) => (
        <div
          key={c.leftPct}
          data-day={c.count}
          data-day-severe={c.severeCount ?? 0}
          onClick={onDay ? () => onDay(c) : undefined}
          className={`absolute inset-y-0 ${onDay ? "cursor-pointer" : ""}`}
          style={{ left: `${c.leftPct}%`, width: `${c.widthPct}%` }}
          {...tip([DAY.format(project.msAt((c.leftPct + c.widthPct / 2) / 100)), dayCountWords(c.count, c.severeCount ?? 0)])}
        />
      ))}
      <HeadSled project={project} grids={NO_GRIDS} />
    </div>
  );
});
