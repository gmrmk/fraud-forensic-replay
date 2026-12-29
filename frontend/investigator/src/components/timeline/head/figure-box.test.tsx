// The three kinds of number at the line (a lane's, a row's and the count's) have one look and one place:
// at every moment they stand on the same side of the line, equally far from it. The fixtures are written here.
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeProjector } from "../../../lib/timeline-projector";
import type { LaneModel } from "../../../lib/timeline-lanes";
import type { TrackSet } from "../../../lib/tracks";
import { usePlayhead } from "../../../store/playhead";
import { RowFigures } from "../rows/RowFigures";
import { RowsSmall } from "../rows/RowsSmall";
import { LaneFigure } from "./LaneFigure";

const HOUR = 3_600_000;
const FIRST = Date.parse("2026-06-08T00:00:00Z");
const project = makeProjector(FIRST, FIRST + 100 * HOUR);
const hours = Array.from({ length: 100 }, (_, i) => i);
const lane: LaneModel = {
  id: "lane-a",
  kind: "lane-a",
  nodeLabel: "Lane A",
  label: "",
  unit: "units",
  palette: "",
  bars: hours.map((i) => ({ t: FIRST + i * HOUR, value: 4000 + i, height: 10, cut: false })),
  step: HOUR,
  scale: { top: 5000, max: 4099, above: 0 },
  decimals: 2,
  peak: { t: FIRST + 99 * HOUR, value: 4099, height: 10, cut: false },
};
const row = { key: "v:a", name: "Row a", rest: false, count: 0, bars: hours.map((i) => ({ t: FIRST + i * HOUR, value: 5 })), total: 500, kinds: [], lines: [] };
const set: TrackSet = {
  by: "g",
  heading: "Rows",
  tracks: [row],
  named: 1,
  trackOf: new Map(),
  scale: { top: 100, max: 100, above: 0 },
  step: HOUR,
  barPalette: "",
  barName: "Weight",
  barUnit: "kg",
  memberLabel: "",
};

describe("the numbers at the line", () => {
  it("stand on one side, equally far from the line, wherever the line is", () => {
    const slot = { project, onPlotMouseDown: () => {} };
    const { container } = render(
      <>
        <LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1244} />
        <RowFigures set={set} lines={[{ key: row.key, name: row.name, bars: row.bars, top: 0, h: 24 }]} height={24} project={project} plotPx={1244} form="12h" />
        <RowsSmall set={set} ticks={[]} slot={slot} grids={[]} soloKey={null} plotPx={1244} />
      </>,
    );
    const sides = new Set<string | undefined>();
    for (let at = 0; at < 100; at += 0.25) {
      act(() => usePlayhead.setState({ playhead: FIRST + at * HOUR }));
      const boxes = [...container.querySelectorAll<HTMLElement>("[data-lane-figure], [data-row-figure], [data-small-count-figure]")].map((e) =>
        JSON.stringify([e.dataset.side, e.style.left, e.style.right, e.style.marginRight, e.style.padding]),
      );
      expect(boxes, String(at)).toHaveLength(3);
      expect(new Set(boxes).size, String(at)).toBe(1);
      sides.add(container.querySelector<HTMLElement>("[data-lane-figure]")!.dataset.side);
    }
    expect(sides).toEqual(new Set(["right", "left"]));
  });
});
