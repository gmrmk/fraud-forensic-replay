/** The case by day: a step for each day, the severe part in red, and the playhead as its only clock. */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, fireEvent, render } from "@testing-library/react";
import { DayChart } from "./DayChart";
import { dayCountWords } from "../../lib/tooltip-words/bar";
import { makeProjector } from "../../lib/timeline-projector";
import { usePlayhead } from "../../store/playhead";

const MIN = Date.parse("2026-06-08T00:00:00-05:00");
const project = makeProjector(MIN, MIN + 2 * 86_400_000);
const CELLS = [
  { leftPct: 0, widthPct: 50, count: 4, severe: false },
  { leftPct: 50, widthPct: 50, count: 8, severe: true, severeCount: 2 },
];

describe("DayChart", () => {
  it("steps each day to its count and draws the severe ones over it in red", () => {
    const { container } = render(<DayChart cells={CELLS} project={project} height={40} />);
    // The busiest day fills the height; the day with half as many reaches half.
    expect(container.querySelector("path")?.getAttribute("d")).toBe("M0 100L0 50L50 50L50 0L100 0L100 100Z");
    const red = [...container.querySelectorAll("rect")];
    expect(red.map((r) => [r.getAttribute("x"), r.getAttribute("y"), r.getAttribute("height"), r.getAttribute("fill")])).toEqual([
      ["50", "75", "25", "var(--alarm)"],
    ]);
    const days = [...container.querySelectorAll("[data-day]")];
    expect(days.map((d) => [d.getAttribute("data-day"), d.getAttribute("data-day-severe")])).toEqual([["4", "0"], ["8", "2"]]);
    expect(days[1].getAttribute("data-tip")).toBe(`Tue, Jun 9\n${dayCountWords(8, 2)}`);
    expect(dayCountWords(1, 0)).toBe("1 event");
  });

  it("keeps a day with one event 2 px high beside a day with a thousand, and an empty day flat", () => {
    const cells = [
      { leftPct: 0, widthPct: 25, count: 1000, severe: false },
      { leftPct: 25, widthPct: 25, count: 1, severe: true, severeCount: 1 },
      { leftPct: 50, widthPct: 25, count: 0, severe: false },
    ];
    const { container } = render(<DayChart cells={cells} project={project} height={40} />);
    expect(container.querySelector("path")?.getAttribute("d")).toBe("M0 100L0 0L25 0L25 95L50 95L50 100L75 100L75 100Z");
    expect(container.querySelector("rect")?.getAttribute("height")).toBe("5");
  });

  it("gives the day that was pressed, and draws nothing for no days", () => {
    const onDay = vi.fn();
    const { container } = render(<DayChart cells={CELLS} project={project} height={40} onDay={onDay} />);
    fireEvent.click(container.querySelectorAll("[data-day]")[1]);
    expect(onDay).toHaveBeenCalledWith(CELLS[1]);
    expect(render(<DayChart cells={[]} project={project} height={40} />).container.innerHTML).toBe("");
  });

  it("moves its line with the playhead, and reads no other clock", () => {
    const { container } = render(<DayChart cells={CELLS} project={project} height={40} />);
    const sled = () => (container.querySelector("[data-head-line]")?.parentElement as HTMLElement).style.transform;
    act(() => usePlayhead.setState({ playhead: MIN + 86_400_000 / 2 }));
    expect(sled()).toBe("translateX(25%)");
    act(() => usePlayhead.setState({ playhead: MIN + 86_400_000 }));
    expect(sled()).toBe("translateX(50%)");
    const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "DayChart.tsx"), "utf8");
    expect(source).not.toMatch(/Date\.now|new Date|performance\.now|\.format\(\)/);
  });
});
