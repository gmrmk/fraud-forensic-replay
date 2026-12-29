/** The shell's slots, its one-line fold and the control that clears a row that is alone. */
import { useState, type ComponentProps } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TimelineShell, type RailSlot } from "./TimelineShell";
import { usePlayhead } from "../../store/playhead";
import { useClockForm } from "../../store/clock-form";
import { useZoomGestures } from "../../lib/use-zoom-gestures";
import { GUTTER, HEAD_RAIL } from "../../lib/bar-metrics";
import { soloClearName, soloClearWords, wholeCaseWords } from "../../lib/tooltip-words/bar";
import { moment } from "../../lib/time-words";

// The real hook runs; the mock only records what the shell passes it.
vi.mock("../../lib/use-zoom-gestures", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/use-zoom-gestures")>();
  return { ...real, useZoomGestures: vi.fn(real.useZoomGestures) };
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIN = Date.parse("2026-05-25T05:00:00Z");
const MAX = MIN + 10 * DAY;
const PH = MIN + 5 * DAY + 3 * HOUR;

function setStore(): void {
  usePlayhead.setState({
    playhead: PH,
    minTime: MIN,
    maxTime: MAX,
    windowMin: MIN + 2 * DAY,
    windowMax: MIN + 8 * DAY,
    isPlaying: false,
    playbackRate: 1,
  });
}

// ---- helpers for the slots and the fold ---------------------------------------------------------
/** The arrow today's bar draws at the left edge when the playhead stands before the window. */
const ARROW_BEFORE = String.fromCharCode(0x2039);

type ShellProps = Omit<ComponentProps<typeof TimelineShell>, "children">;

function BarUnderTest(props: ShellProps) {
  return (
    <TimelineShell readout={<span data-testid="readout">readout</span>} formatValueText={() => "spoken"} onStep={() => {}} {...props}>
      {() => <i data-testid="overlay" />}
    </TimelineShell>
  );
}

function mockRect(el: Element, width = 1000): void {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: width, bottom: 32, width, height: 32, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

/** True when `later` follows `earlier` in the document. */
const follows = (earlier: Element, later: Element): boolean =>
  (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

const slider = (): HTMLElement => screen.getByRole("slider", { name: "Playhead position" });

/** A bar that folds to one line and opens again, with the name column drawn. */
function Folding({ start = false, solo }: { start?: boolean; solo?: { name: string; onClear: () => void } }) {
  const [folded, setFolded] = useState(start);
  return (
    <BarUnderTest
      nameColumn
      overview={<div data-testid="overview" />}
      lanes={() => <div data-testid="a-lane" />}
      corner={<button type="button" data-testid="corner">rows</button>}
      fold={{
        folded,
        onToggle: () => setFolded((f) => !f),
        noun: "event",
        strip: <i data-testid="strip" />,
        solo,
      }}
    />
  );
}

const foldButton = (c: HTMLElement): HTMLElement => c.querySelector("[data-bar-fold]") as HTMLElement;

describe("the name column and the other slots", () => {
  beforeEach(() => {
    setStore();
    vi.mocked(useZoomGestures).mockClear();
    useClockForm.setState({ h24: false });
  });

  it("starts the overview, the track and the hours after the name column, and passes GUTTER to the zoom hook", () => {
    const { container } = render(
      <BarUnderTest nameColumn overview={<div data-testid="overview" />} lanes={() => <div data-testid="a-lane" />} corner={<span data-testid="corner" />} />,
    );
    expect(GUTTER).toBe(148);
    expect(slider().style.marginLeft).toBe("148px");
    expect((screen.getByTestId("overview").parentElement as HTMLElement).style.marginLeft).toBe("148px");
    expect((container.querySelector("[data-timeline-axis]") as HTMLElement).style.marginLeft).toBe("148px");
    expect(vi.mocked(useZoomGestures).mock.calls.at(-1)?.[1]).toBe(148);
  });

  it("passes no inset to the zoom hook and draws no corner when the name column is not drawn", () => {
    const { container } = render(<BarUnderTest corner={<span data-testid="corner" />} />);
    expect(vi.mocked(useZoomGestures).mock.calls.at(-1)?.[1] ?? 0).toBe(0);
    expect(screen.queryByTestId("corner")).toBeNull();
    expect(container.querySelector("[data-bar-corner]")).toBeNull();
    expect(slider().style.marginLeft).toBe("");
  });

  it("sets the corner over the inset, level with the track, and before the track in the document", () => {
    const { container } = render(<BarUnderTest nameColumn corner={<span data-testid="corner" />} />);
    const box = container.querySelector("[data-bar-corner]") as HTMLElement;
    expect(box.contains(screen.getByTestId("corner"))).toBe(true);
    expect(box.style.width).toBe("148px");
    expect(box.style.top).toBe("0px");
    expect(follows(box, slider())).toBe(true);
  });

  it("puts the hours under the lanes, or above the track when axisOnTop is set", () => {
    const lanes = () => <div data-testid="a-lane" />;
    const under = render(<BarUnderTest lanes={lanes} />);
    const axis1 = under.container.querySelector("[data-timeline-axis]") as HTMLElement;
    expect(follows(screen.getByTestId("a-lane"), axis1)).toBe(true);
    under.unmount();
    const top = render(<BarUnderTest lanes={lanes} axisOnTop />);
    const axis2 = top.container.querySelector("[data-timeline-axis]") as HTMLElement;
    expect(follows(slider(), axis2)).toBe(true);
    expect(follows(axis2, screen.getByTestId("a-lane"))).toBe(true);
  });

  it("gives a rail slot the projector, the plot's press and a way to focus the track, above the track", () => {
    let seen: RailSlot | null = null;
    const { container } = render(
      <BarUnderTest
        nameColumn
        corner={<span data-testid="corner" />}
        rail={(s) => {
          seen = s;
          return <div data-testid="rail" onMouseDown={s.onPlotMouseDown} />;
        }}
      />,
    );
    expect(seen).not.toBeNull();
    expect(seen!.project.domainMin).toBe(MIN + 2 * DAY);
    expect(follows(screen.getByTestId("rail"), slider())).toBe(true);
    // The corner stands under the rail, level with the track.
    expect((container.querySelector("[data-bar-corner]") as HTMLElement).style.top).toBe(`${HEAD_RAIL}px`);
    // A press on the rail seeks as a press on the track does, over the window.
    mockRect(slider());
    fireEvent.mouseDown(screen.getByTestId("rail"), { clientX: 500 });
    expect(usePlayhead.getState().playhead).toBe(MIN + 5 * DAY);
    fireEvent.mouseUp(window);
    act(() => seen!.focusTrack());
    expect(document.activeElement).toBe(slider());
  });

  it("leaves a right press on a plot alone: no seek, no pause, no preventDefault and no focus on the track", () => {
    usePlayhead.setState({ isPlaying: true });
    render(
      <BarUnderTest
        nameColumn
        corner={<span data-testid="corner" />}
        rail={(s) => <div data-testid="rail" onMouseDown={s.onPlotMouseDown} />}
        lanes={() => <button type="button" data-testid="elsewhere" />}
      />,
    );
    mockRect(slider());
    const elsewhere = screen.getByTestId("elsewhere");
    elsewhere.focus();
    // fireEvent returns false when the handler called preventDefault.
    expect(fireEvent.mouseDown(screen.getByTestId("rail"), { button: 2, clientX: 250 })).toBe(true);
    expect(usePlayhead.getState().playhead).toBe(PH);
    expect(usePlayhead.getState().isPlaying).toBe(true);
    expect(usePlayhead.getState().isScrubbing).toBe(false);
    expect(document.activeElement).toBe(elsewhere);
    // A ctrl press with the main button is the same press on a Mac.
    expect(fireEvent.mouseDown(screen.getByTestId("rail"), { button: 0, ctrlKey: true, clientX: 250 })).toBe(true);
    expect(usePlayhead.getState().playhead).toBe(PH);
    expect(document.activeElement).toBe(elsewhere);
    // The main button alone is today's press: it seeks, takes the focus and holds back the selection.
    expect(fireEvent.mouseDown(screen.getByTestId("rail"), { button: 0, clientX: 250 })).toBe(false);
    expect(usePlayhead.getState().playhead).toBe(MIN + 2 * DAY + 0.25 * 6 * DAY);
    expect(document.activeElement).toBe(slider());
    fireEvent.mouseUp(window);
  });

  it("draws a handle slot in place of the dot and the off-window arrows", () => {
    // The playhead stands before the window, so today's bar draws its arrow.
    usePlayhead.setState({ playhead: MIN });
    const first = render(<BarUnderTest />);
    expect(slider().textContent).toContain(ARROW_BEFORE);
    expect(slider().querySelector(".bg-accent.rounded-full")).not.toBeNull();
    first.unmount();
    render(<BarUnderTest handle={(p) => <b data-testid="handle">{p.domainMin}</b>} />);
    expect(slider().contains(screen.getByTestId("handle"))).toBe(true);
    expect(slider().querySelector(".bg-accent.rounded-full")).toBeNull();
    expect(slider().textContent).not.toContain(ARROW_BEFORE);
  });
});

describe("the one-line fold", () => {
  beforeEach(() => {
    setStore();
    vi.mocked(useZoomGestures).mockClear();
    useClockForm.setState({ h24: false });
  });

  it("is one slider named Playhead position over the whole case, with the readout and the transport", () => {
    const { container } = render(<Folding start />);
    const s = slider();
    expect(s.getAttribute("aria-valuemin")).toBe(String(MIN));
    expect(s.getAttribute("aria-valuemax")).toBe(String(MAX));
    expect(s.getAttribute("aria-valuenow")).toBe(String(PH));
    expect(s.getAttribute("aria-valuetext")).toBe("spoken");
    expect(s.contains(screen.getByTestId("strip"))).toBe(true);
    expect(screen.queryByTestId("readout")).not.toBeNull();
    expect(container.querySelector("button[aria-label^='Play']")).not.toBeNull();
    expect(foldButton(container).getAttribute("aria-expanded")).toBe("false");
    // Nothing of the open bar is drawn.
    for (const gone of ["[data-timeline-gestures]", "[data-timeline-axis]", "[data-bar-corner]"]) {
      expect(container.querySelector(gone), gone).toBeNull();
    }
    for (const id of ["overlay", "a-lane", "overview", "corner"]) expect(screen.queryByTestId(id), id).toBeNull();
    expect(container.querySelectorAll("[data-eyes='TIMELINE-ROOT']")).toHaveLength(1);
  });

  it("steps and seeks over the whole case, not over the zoom window", () => {
    render(<Folding start />);
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    expect(usePlayhead.getState().playhead).toBe(PH + 0.01 * (MAX - MIN));
    mockRect(slider());
    fireEvent.mouseDown(slider(), { clientX: 500 });
    expect(usePlayhead.getState().playhead).toBe(MIN + 0.5 * (MAX - MIN));
    fireEvent.mouseUp(window);
  });

  it("calls the step handler from the slider, as the open track does", () => {
    const onStep = vi.fn();
    render(<BarUnderTest nameColumn onStep={onStep} fold={{ folded: true, onToggle: () => {}, noun: "event", strip: <i /> }} />);
    fireEvent.keyDown(slider(), { key: "." });
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it("names what the strip counts and the span it covers on the slider, which keyboard focus reaches", () => {
    render(<Folding start />);
    const lines = wholeCaseWords("event", moment(MIN), moment(MAX));
    expect(slider().getAttribute("data-tip")).toBe(lines.join("\n"));
    expect(slider().getAttribute("aria-description")).toBe(lines.join(". "));
    expect(slider().tabIndex).toBe(0);
    // The sentences, pinned here as written, since the words file has its own test elsewhere.
    expect(lines.slice(0, 2)).toEqual(["The whole case", "Each step counts the events of one day."]);
    expect(lines[2]).toBe(`The case runs from ${moment(MIN)} to ${moment(MAX)}.`);
  });

  it("writes the span's two times in the clock's form", () => {
    useClockForm.setState({ h24: true });
    render(<Folding start />);
    expect(slider().getAttribute("data-tip")).toBe(wholeCaseWords("event", moment(MIN, "24h"), moment(MAX, "24h")).join("\n"));
  });

  it("keeps the fold button as one DOM node, with the focus on it, across a fold and an open", () => {
    const { container } = render(<Folding />);
    const button = foldButton(container);
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button); // to one line
    expect(foldButton(container)).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button); // open again
    expect(foldButton(container)).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelectorAll("[data-bar-fold]")).toHaveLength(1);
  });

  it("names a region in aria-controls only while the bar is open, and the region is in the document", () => {
    const { container } = render(<Folding />);
    const button = foldButton(container);
    const id = button.getAttribute("aria-controls");
    expect(id).toBeTruthy();
    expect(document.getElementById(id as string)).toBe(container.querySelector("[data-timeline-gestures]"));
    fireEvent.click(button);
    expect(button.hasAttribute("aria-controls")).toBe(false);
    expect(container.querySelector("[data-timeline-gestures]")).toBeNull();
  });

  it("says its state in the button's name, in both states", () => {
    const { container } = render(<Folding />);
    const button = foldButton(container);
    expect(button.textContent).toContain("It is open. Press to fold the Timeline.");
    fireEvent.click(button);
    // The one line shows the clock, the whole case and the transport; it draws no small version of a section.
    expect(button.textContent).toContain("It is folded. It shows the clock, the whole case and the transport. Press to open the Timeline.");
    expect(button.textContent).not.toContain("small version");
  });

  it("follows the visual order in the document: button, readout, slider, transport; and open: button, corner, track, lane, hours", () => {
    const { container } = render(<Folding start />);
    const button = foldButton(container);
    const readout = screen.getByTestId("readout");
    const play = container.querySelector("button[aria-label^='Play']") as HTMLElement;
    expect(follows(button, readout)).toBe(true);
    expect(follows(readout, slider())).toBe(true);
    expect(follows(slider(), play)).toBe(true);
    fireEvent.click(button);
    const corner = screen.getByTestId("corner");
    const axis = container.querySelector("[data-timeline-axis]") as HTMLElement;
    expect(follows(button, corner)).toBe(true);
    expect(follows(corner, slider())).toBe(true);
    expect(follows(slider(), screen.getByTestId("a-lane"))).toBe(true);
    expect(follows(screen.getByTestId("a-lane"), axis)).toBe(true);
  });

  it("gives the zoom hook the gesture wrapper while open and no element while folded, with no inset on one line", () => {
    const { container } = render(<Folding />);
    const calls = vi.mocked(useZoomGestures).mock.calls;
    expect(calls.at(-1)?.[0].current).toBe(container.querySelector("[data-timeline-gestures]"));
    expect(calls.at(-1)?.[1]).toBe(148);
    const openRef = calls.at(-1)?.[0];
    fireEvent.click(foldButton(container));
    const folded = vi.mocked(useZoomGestures).mock.calls.at(-1);
    expect(folded?.[0].current).toBeNull();
    expect(folded?.[1] ?? 0).toBe(0);
    // A different ref object each way, so the hook's effect runs again when the bar reopens.
    expect(folded?.[0]).not.toBe(openRef);
    fireEvent.click(foldButton(container));
    expect(vi.mocked(useZoomGestures).mock.calls.at(-1)?.[0].current).toBe(container.querySelector("[data-timeline-gestures]"));
  });
});

describe("the one line carries the row that is alone, with a mark that clears it", () => {
  beforeEach(setStore);

  it("draws a button with the row's name and a mark, named for the state, that clears the solo", () => {
    const onClear = vi.fn();
    render(<Folding start solo={{ name: "Ostwick Logic", onClear }} />);
    const clear = screen.getByRole("button", { name: soloClearName("Ostwick Logic") });
    expect(clear.getAttribute("data-solo-clear")).not.toBeNull();
    expect(clear.textContent).toContain("Ostwick Logic");
    expect(clear.querySelector("[data-solo-mark]")?.getAttribute("aria-hidden")).toBe("true");
    expect(clear.getAttribute("data-tip")).toBe(soloClearWords("Ostwick Logic").join("\n"));
    expect(clear.getAttribute("aria-label")).toBe("Ostwick Logic is alone. Press to show every row.");
    expect(clear.getAttribute("data-tip")).toBe("Ostwick Logic is alone\nPress to show every row.");
    // A Tab stop: no negative tabindex, and the control takes the focus.
    expect(clear.getAttribute("tabindex")).toBeNull();
    clear.focus();
    expect(document.activeElement).toBe(clear);
    expect(clear.className).toMatch(/\bh-6\b/); // 24 px, the target size of WCAG 2.5.8
    expect(clear.className).toContain("focus-visible:ring-signal"); // the bar's one focus ring
    fireEvent.click(clear);
    expect(onClear).toHaveBeenCalledTimes(1);
    // It sits between the readout and the slider.
    expect(follows(screen.getByTestId("readout"), clear)).toBe(true);
    expect(follows(clear, slider())).toBe(true);
  });

  it("keeps a long name whole in its text and its accessible name", () => {
    const long = "A".repeat(120);
    render(<Folding start solo={{ name: long, onClear: () => {} }} />);
    const clear = screen.getByRole("button", { name: soloClearName(long) });
    expect(clear.textContent).toContain(long);
  });

  it("draws no control when no row is alone, and none on the open bar (the rows' own control clears it there)", () => {
    const none = render(<Folding start />);
    expect(none.container.querySelector("[data-solo-clear]")).toBeNull();
    none.unmount();
    const open = render(<Folding solo={{ name: "Ostwick Logic", onClear: () => {} }} />);
    expect(open.container.querySelector("[data-solo-clear]")).toBeNull();
  });

  it("is on the screen in each state that has a fold: still there after a fold, gone after an open", () => {
    const { container } = render(<Folding solo={{ name: "Ostwick Logic", onClear: () => {} }} />);
    fireEvent.click(foldButton(container));
    expect(container.querySelector("[data-solo-clear]")).not.toBeNull();
    fireEvent.click(foldButton(container));
    expect(container.querySelector("[data-solo-clear]")).toBeNull();
  });
});

describe("a key pressed on a button inside the track is not the track's key", () => {
  beforeEach(() => {
    setStore();
    usePlayhead.setState({ markA: null, markB: null });
  });
  // The marks live in the store and outlive the test: the snapshots after this block draw them.
  afterEach(() => usePlayhead.setState({ markA: null, markB: null }));

  /** The open track with a mark button inside it, as the notes and the marks draw theirs. */
  function Track(props: { onNote: () => void; onStep: (d: 1 | -1) => void }) {
    return (
      <TimelineShell readout={<span />} scrubDomain="window" ariaLabel="Playhead position" onStep={props.onStep} onNote={props.onNote}>
        {() => <button type="button" data-testid="a-mark">mark</button>}
      </TimelineShell>
    );
  }

  it.each(["Home", "End", "ArrowRight", "ArrowLeft", "m", "n", "."])(
    "%s on the mark leaves the playhead, playback, the A and B marks and the note opener as they were",
    (key) => {
      const onNote = vi.fn();
      const onStep = vi.fn();
      usePlayhead.setState({ isPlaying: true });
      render(<Track onNote={onNote} onStep={onStep} />);
      fireEvent.keyDown(screen.getByTestId("a-mark"), { key });
      const s = usePlayhead.getState();
      expect(s.playhead).toBe(PH);
      expect(s.isPlaying).toBe(true);
      expect(s.markA).toBeNull();
      expect(s.markB).toBeNull();
      expect(onNote).not.toHaveBeenCalled();
      expect(onStep).not.toHaveBeenCalled();
    },
  );

  it("the same keys pressed on the track itself still act", () => {
    const onNote = vi.fn();
    usePlayhead.setState({ isPlaying: true });
    render(<Track onNote={onNote} onStep={() => {}} />);
    fireEvent.keyDown(slider(), { key: "n" });
    expect(onNote).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(slider(), { key: "m" });
    expect(usePlayhead.getState().markA).toBe(PH);
    fireEvent.keyDown(slider(), { key: "Home" });
    expect(usePlayhead.getState().playhead).toBe(MIN + 2 * DAY); // the window's start
    expect(usePlayhead.getState().isPlaying).toBe(false);
  });
});

describe("the clock's switch on the bar", () => {
  beforeEach(() => {
    setStore();
    useClockForm.setState({ h24: false });
  });
  // The form is one value for the page and outlives the test.
  afterEach(() => useClockForm.setState({ h24: false }));

  /** The last control of the top row's last box, which is the transport. */
  const lastControl = (c: HTMLElement): HTMLElement => {
    const row = c.querySelector("[data-eyes='TIMELINE-ROOT']")?.firstElementChild as HTMLElement;
    return Array.from(row.lastElementChild!.querySelectorAll("button")).at(-1) as HTMLElement;
  };

  it("is the last control of the shell's own transport, and a press turns it", () => {
    const { container } = render(<BarUnderTest />);
    const last = lastControl(container);
    expect(last.textContent).toBe("12h");
    fireEvent.click(last);
    expect(last.textContent).toBe("24h");
  });

  it("stays on the folded line", () => {
    const { container } = render(<Folding start />);
    const last = lastControl(container);
    expect(last.textContent).toBe("12h");
    fireEvent.click(last);
    expect(last.textContent).toBe("24h");
  });

  it("turns the hours under the bar when the window is a few hours wide", () => {
    // Half a day from noon in Houston, so the marks carry clock times and not dates.
    usePlayhead.setState({ windowMin: MIN + 5 * DAY + 12 * HOUR, windowMax: MIN + 6 * DAY });
    const { container } = render(<BarUnderTest />);
    const hours = () => container.querySelector("[data-timeline-axis]")?.textContent;
    expect(hours()).toContain("4:00p");
    expect(hours()).not.toContain("16:00");
    fireEvent.click(lastControl(container));
    expect(hours()).toContain("16:00");
    expect(hours()).not.toContain("4:00p");
  });

  it.each([false, true])("is not added to a transport the bar brings itself (folded: %s)", (folded) => {
    render(<BarUnderTest transport={<div />} fold={{ folded, onToggle: () => {}, noun: "event", strip: <i /> }} />);
    expect(screen.queryByRole("button", { name: /^12h/ })).toBeNull();
  });
});

describe("the clock's line along the track", () => {
  beforeEach(setStore);

  it("takes no press, so a circle or a dot under its one pixel is still pressed", () => {
    const { container } = render(<BarUnderTest transport={<div />} />);
    const line = container.querySelector('[role="slider"] .bg-accent-dim');
    expect(line?.classList.contains("pointer-events-none")).toBe(true);
  });
});
