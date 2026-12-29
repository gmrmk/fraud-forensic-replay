// frontend/investigator/src/components/timeline/head/HeadSled.test.tsx
// The line, the veil and the lane's number. Everything here is a function of the
// playhead alone and is placed by a transform; paused, two reads are equal. The pack's grids and
// lane are fixtures written in this file (a lane called "lane-a" in "units").
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useClockForm } from "../../../store/clock-form";
import { usePlayhead } from "../../../store/playhead";
import { span } from "../../../lib/time-words";
import { headEdge } from "../../../lib/head-edge";
import { makeProjector } from "../../../lib/timeline-projector";
import type { LaneBar, LaneModel } from "../../../lib/timeline-lanes";
import { HeadSled } from "./HeadSled";
import { LaneFigure } from "./LaneFigure";

const HOUR = 3_600_000;
const FIRST = Date.parse("2026-06-08T00:00:00Z");
// A 10 hour window, so one hour is ten percent of the plot.
const project = makeProjector(FIRST, FIRST + 10 * HOUR);
const grids = [{ step: HOUR, firstBucketStart: FIRST }];

function bars(values: readonly number[]): LaneBar[] {
  return values.map((value, i) => ({ t: FIRST + i * HOUR, value, height: 10, cut: false }));
}
const lane: LaneModel = {
  id: "lane-a",
  kind: "lane-a",
  nodeLabel: "Lane A",
  label: "",
  unit: "units",
  palette: "",
  bars: bars([5, 4061.71, 4133.57, 7, 9, 3, 2, 1, 8, 4133.57]),
  step: HOUR,
  scale: { top: 5000, max: 4133.57, above: 0 },
  decimals: 2,
  peak: { t: FIRST + 2 * HOUR, value: 4133.57, height: 10, cut: false },
};

const setPlayhead = (ms: number) => act(() => usePlayhead.setState({ playhead: ms }));
const sled = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-head-sled]")!;
const line = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-head-line]")!;
const veil = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-head-veil]")!;
// The sled that carries a piece is its parent: the piece sits at the sled's left edge and the
// sled's transform is what moves.
const moverOf = (el: HTMLElement) => el.parentElement!;
const pctOf = (el: HTMLElement): number => Number(/translateX\(([\d.]+)%\)/.exec(moverOf(el).style.transform)?.[1] ?? NaN);

beforeEach(() => {
  usePlayhead.setState({ playhead: FIRST, minTime: FIRST, maxTime: FIRST + 10 * HOUR, isPlaying: false });
  useClockForm.setState({ h24: false });
});

describe("HeadSled", () => {
  it("places the line by a transform at the playhead and never by a left offset", () => {
    setPlayhead(FIRST + 2.5 * HOUR);
    const { container } = render(
      <div style={{ position: "relative" }}>
        <HeadSled project={project} grids={grids} />
      </div>,
    );
    expect(pctOf(line(container))).toBeCloseTo(25, 5);
    // The line's own left stays 0 at every playhead: only its sled's transform changes.
    expect(line(container).style.left).toBe("0px");
    expect(line(container).style.width).toBe("1px");
    // The component is hidden from assistive tech: the track says the time.
    expect(sled(container).getAttribute("aria-hidden")).toBe("true");
  });

  it("gives equal reads twice when paused, and a new place when the playhead moves", () => {
    setPlayhead(FIRST + 2.5 * HOUR);
    const { container, rerender } = render(<HeadSled project={project} grids={grids} />);
    const first = container.innerHTML;
    rerender(<HeadSled project={project} grids={grids} />);
    expect(container.innerHTML).toBe(first);
    setPlayhead(FIRST + 6 * HOUR);
    expect(container.innerHTML).not.toBe(first);
    expect(pctOf(line(container))).toBeCloseTo(60, 5);
  });

  it("starts the veil at the end of the hour the line is in, from the lanes' grid", () => {
    setPlayhead(FIRST + 2.5 * HOUR);
    const { container } = render(<HeadSled project={project} grids={grids} />);
    // The hour that holds 2:30 ends at 3:00, which is 30 percent of the window.
    expect(headEdge(FIRST + 2.5 * HOUR, grids)).toBe(FIRST + 3 * HOUR);
    expect(pctOf(veil(container))).toBeCloseTo(30, 5);
    // Inside the same hour the veil does not move.
    const before = moverOf(veil(container)).style.transform;
    setPlayhead(FIRST + 2.9 * HOUR);
    expect(moverOf(veil(container)).style.transform).toBe(before);
    // Across the edge it moves one hour on.
    setPlayhead(FIRST + 3 * HOUR);
    expect(pctOf(veil(container))).toBeCloseTo(40, 5);
  });

  it("starts the veil at the line where the pack has no lane", () => {
    setPlayhead(FIRST + 2.5 * HOUR);
    const { container } = render(<HeadSled project={project} grids={[]} />);
    expect(pctOf(veil(container))).toBeCloseTo(25, 5);
  });

  it("hides the line outside the window and the veil when the edge is past the window's end", () => {
    setPlayhead(FIRST + 9.5 * HOUR);
    const { container } = render(<HeadSled project={project} grids={grids} />);
    // 9:30's hour ends at 10:00, the window's end: there is nothing left to veil.
    expect(veil(container).style.visibility).toBe("hidden");
    expect(line(container).style.visibility).toBe("visible");
    setPlayhead(FIRST - HOUR);
    expect(line(container).style.visibility).toBe("hidden");
  });

  it("draws in the theme's own colours, through tokens", () => {
    // happy-dom drops a colour written with a variable, so the source is read instead.
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "HeadSled.tsx"), "utf8");
    expect(source).toContain("rgb(var(--text-rgb))");
    expect(source).toContain("rgb(var(--panel-base) / 0.5)");
  });
});

describe("LaneFigure", () => {
  const figure = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-lane-figure]");

  it("writes the lane's id and the value of the bar that holds the playhead", () => {
    setPlayhead(FIRST + 1.25 * HOUR);
    const { container } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1000} />);
    expect(figure(container)!.getAttribute("data-lane-figure")).toBe("lane-a");
    // As the header's readout writes its value: plain digits with two decimals.
    expect(figure(container)!.getAttribute("data-lane-figure-value")).toBe("4061.71");
    // On screen it is the full form with the separator.
    expect(figure(container)!.textContent).toBe("4,061.71");
  });

  it("follows the playhead into the next bar and shows nothing where no bar holds it", () => {
    setPlayhead(FIRST + 2.1 * HOUR);
    const { container } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1000} />);
    expect(figure(container)!.getAttribute("data-lane-figure-value")).toBe("4133.57");
    setPlayhead(FIRST + 11 * HOUR);
    expect(figure(container)).toBeNull();
    setPlayhead(FIRST - HOUR);
    expect(figure(container)).toBeNull();
  });

  it("stays right of the line from hour to hour, and through the whole of each", () => {
    const { container } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1000} />);
    for (let hours = 0; hours < 9; hours += 0.25) {
      setPlayhead(FIRST + hours * HOUR);
      expect(figure(container)!.getAttribute("data-side"), String(hours)).toBe("right");
    }
  });

  it("stands left near the plot's right end, by the room a number needs and not a share of the plot", () => {
    // A quarter into the last bar the line is at 92.5 percent of the plot. Every number keeps the 72.2 px
    // of the widest one: they fit on a plot of 970 px (897.25 + 72.2) and not on one of 960 (888 + 72.2).
    setPlayhead(FIRST + 9.25 * HOUR);
    const { container, rerender } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={970} />);
    expect(figure(container)!.getAttribute("data-side")).toBe("right");
    rerender(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={960} />);
    expect(figure(container)!.getAttribute("data-side")).toBe("left");
  });

  describe("a number that is kept", () => {
    // Bars in the first and the fifth hour, nothing between them.
    const gap: LaneModel = { ...lane, bars: [lane.bars[1], { ...lane.bars[2], t: FIRST + 5 * HOUR }].map((b, i) => (i === 0 ? { ...b, t: FIRST + HOUR } : b)) };
    const kept = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-lane-last]");
    const mountGap = (keep: boolean) => render(<LaneFigure laneId="lane-a" lane={gap} project={project} name="Lane A" plotPx={1000} keep={keep} />).container;

    it("stands until the next bar begins, muted, in the place of the number before it", () => {
      const container = mountGap(true);
      setPlayhead(FIRST + 1.5 * HOUR);
      expect(kept(container)).toBeNull();
      expect(figure(container)!.textContent).toBe("4,061.71");
      expect(figure(container)!.className).toContain("text-text");
      for (const hours of [2, 3.5, 4.99]) {
        setPlayhead(FIRST + hours * HOUR);
        expect(kept(container)!.textContent, String(hours)).toBe("4,061.71");
        expect(kept(container)!.className).toContain("--caption-on-glass");
        expect(kept(container)!.getAttribute("data-side")).toBe("right");
      }
      setPlayhead(FIRST + 5 * HOUR);
      expect(kept(container)).toBeNull();
      expect(figure(container)!.textContent).toBe("4,133.57");
    });

    it("says whose hour it is, and is not read as the number of the playhead's own hour", () => {
      const container = mountGap(true);
      setPlayhead(FIRST + 3 * HOUR);
      expect(container.querySelector("[data-lane-figure], [data-lane-figure-value]")).toBeNull();
      expect(kept(container)!.getAttribute("data-tip")).toContain("Lane A, the last value before the playhead");
      expect(kept(container)!.getAttribute("data-tip")).toContain(span(FIRST + HOUR, HOUR, "12h"));
    });

    it("needs a bar before it, and a lane that asks for it", () => {
      const container = mountGap(true);
      setPlayhead(FIRST + 0.5 * HOUR);
      expect(kept(container)).toBeNull();
      const plain = mountGap(false);
      setPlayhead(FIRST + 3 * HOUR);
      expect(kept(plain)).toBeNull();
      expect(figure(plain)).toBeNull();
    });
  });

  it("places the figure by a transform and carries a tooltip with the hour and the value", () => {
    setPlayhead(FIRST + 1.25 * HOUR);
    const { container } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1000} />);
    const f = figure(container)!;
    expect(/translateX\(12\.5%\)/.test(f.parentElement!.style.transform)).toBe(true);
    expect(f.getAttribute("data-tip")).toContain("Lane A at the playhead");
    expect(f.getAttribute("data-tip")).toContain("4,061.71 units");
    expect(f.parentElement!.parentElement!.getAttribute("aria-hidden")).toBe("true");
  });

  // Call 43: a time inside a tooltip follows the clock's switch. The bar that holds the playhead
  // here starts one hour into the window.
  const BAR_START = FIRST + HOUR;

  it("writes the tooltip's hour in the 12 hour form while the clock is in it", () => {
    setPlayhead(FIRST + 1.25 * HOUR);
    const { container } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1000} />);
    expect(span(BAR_START, HOUR, "12h")).not.toBe(span(BAR_START, HOUR, "24h"));
    expect(figure(container)!.getAttribute("data-tip")).toContain(span(BAR_START, HOUR, "12h"));
  });

  it("writes the tooltip's hour in the 24 hour form when the switch is turned, on the same mount", () => {
    setPlayhead(FIRST + 1.25 * HOUR);
    const { container } = render(<LaneFigure laneId="lane-a" lane={lane} project={project} name="Lane A" plotPx={1000} />);
    expect(figure(container)!.getAttribute("data-tip")).toContain(span(BAR_START, HOUR, "12h"));
    act(() => useClockForm.setState({ h24: true }));
    const tipText = figure(container)!.getAttribute("data-tip")!;
    expect(tipText).toContain(span(BAR_START, HOUR, "24h"));
    expect(tipText).not.toContain(span(BAR_START, HOUR, "12h"));
    // And back: the form is part of what rebuilds the words.
    act(() => useClockForm.setState({ h24: false }));
    expect(figure(container)!.getAttribute("data-tip")).toContain(span(BAR_START, HOUR, "12h"));
  });
});
