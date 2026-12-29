import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { RecordNotes } from "./RecordNotes";
import type { RecordLookup } from "../notes/record-lookup";
import { NOTE_TIME, SCENARIO } from "../notes/test-support";
import { colourCss } from "../../lib/notes/colours";
import { noteLabel } from "../../lib/notes/body";
import { bodyOf, doc, infoOf, makeNote, para, text } from "../../lib/notes/test-fixtures";
import { ADD_ON_RECORD, BUTTONS, markTip } from "../../lib/tooltip-words/notes";
import { moment } from "../../lib/time-words";
import { useClockForm } from "../../store/clock-form";
import { useNotesStore } from "../../store/notes";
import { usePivotStore } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { useSelection } from "../../store/selection";

const REC = { kind: "stop", id: "rec-1" };
const lookup: RecordLookup = (link) => (link.id === "rec-1" ? infoOf() : null);
const id = (n: number) => `note-${String(n).padStart(32, "a")}`;

const EARLY = makeNote({ id: id(1), time: NOTE_TIME, link: REC, colour: "r2", category: "Question", decision: "pass", body: bodyOf("First note about the terminal."), seq: 1 });
const LATE = makeNote({ id: id(2), time: NOTE_TIME + 60_000, link: REC, colour: "r3", category: "Note", decision: "none", body: bodyOf("Second note about the same place."), seq: 2 });
const FREE = makeNote({ id: id(3), time: NOTE_TIME + 120_000, link: null, category: "Note", body: bodyOf("A free note."), seq: 3 });

const WHOLE_FIRST = "Opening paragraph of the long note.";
const WHOLE_ITEM = "A bullet item further down.";
/** A note with a paragraph and a bullet list, to open whole. */
const WHOLE = makeNote({
  id: id(4),
  time: NOTE_TIME + 90_000,
  link: REC,
  colour: "r1",
  category: "Note",
  decision: "none",
  body: doc(para(text(WHOLE_FIRST)), { type: "bullet_list", content: [{ type: "list_item", content: [para(text(WHOLE_ITEM))] }] }),
  seq: 4,
});

function setNotes(notes: ReturnType<typeof makeNote>[]) {
  useNotesStore.setState({ scenario: SCENARIO, notes });
}

beforeEach(() => {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSelection.setState({ selected: null });
  useClockForm.setState({ h24: false });
  usePlayhead.setState({ playhead: NOTE_TIME });
  useNotesStore.setState({ scenario: null, notes: [] });
});

/** The note rows' head buttons, in order: every button that carries aria-expanded. */
const heads = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));

describe("RecordNotes", () => {
  it("shows one row for each note of this record, in time order, and none for a free note", () => {
    setNotes([LATE, FREE, EARLY]);
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    const list = screen.getByRole("list");
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain(noteLabel(EARLY));
    expect(rows[1].textContent).toContain(noteLabel(LATE));
  });

  it("line one holds a 7 px square in the note's colour, the time and the category", () => {
    setNotes([EARLY]);
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    const row = heads()[0];
    expect(row.textContent).toBe(`${moment(EARLY.time)}, Question`);
    const swatch = row.querySelector<HTMLElement>("span[data-swatch]")!;
    expect(swatch).not.toBeNull();
    const probe = document.createElement("div");
    probe.style.background = colourCss(EARLY.colour)!;
    expect(swatch.style.background).toBe(probe.style.background);
    expect(swatch.className).toContain("h-[7px]");
    expect(swatch.className).toContain("w-[7px]");
  });

  it("leaves out a note's time when the window's first line prints it, and keeps it in the tooltip", () => {
    setNotes([EARLY, LATE]);
    render(<RecordNotes record={REC} lookup={() => infoOf({ time: EARLY.time })} card="c" />);
    const [early, late] = [...screen.getByRole("list").querySelectorAll("[data-note-head]")];
    expect(early.textContent).toBe("Question");
    expect(late.textContent).toBe(`${moment(LATE.time, "12h")}, Note`);
    expect(early.getAttribute("data-tip")).toContain(`Time: ${moment(EARLY.time, "12h")}`);
  });

  it("the time follows the clock switch", () => {
    setNotes([EARLY]);
    useClockForm.setState({ h24: true });
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    expect(heads()[0].textContent).toContain(moment(EARLY.time, "24h"));
  });

  it("folded, line two is the note's first line, cut with an ellipsis; the row is 30 px and square", () => {
    setNotes([EARLY]);
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    const row = heads()[0];
    fireEvent.click(row);
    const line = within(row).getByText(noteLabel(EARLY));
    expect(line.className).toContain("truncate");
    expect(line.className).toContain("text-[10px]");
    expect(row.className).toContain("h-[30px]");
    expect(row.className).not.toMatch(/rounded/);
  });

  it("the row's tooltip is markTip with no decision and no link, even for a note stored PASS", () => {
    setNotes([EARLY]);
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    const row = heads()[0];
    const want = markTip({ category: EARLY.category, label: noteLabel(EARLY), time: moment(EARLY.time), decision: "none", link: null }).join("\n");
    expect(row.getAttribute("data-tip")).toBe(want);
    expect(want).not.toContain("PASS");
  });

  describe("a note whole in its place", () => {
    beforeEach(() => {
      // The playhead sits well away from every note, so a stray seek would show as a change.
      usePlayhead.setState({ playhead: NOTE_TIME - 5000 });
    });

    it("a row stands open from the start: the whole body, a paragraph and a bullet item, with Edit note under it", () => {
      setNotes([EARLY, WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      expect(heads().map((r) => r.getAttribute("aria-expanded"))).toEqual(["true", "true"]);
      const row = heads()[1];
      // The head holds line one alone; the first line of the text stands in the body, not in the head too.
      expect(row.textContent).toBe(`${moment(WHOLE.time)}, Note`);
      const region = document.getElementById(row.getAttribute("aria-controls")!)!;
      expect(region).not.toBeNull();
      expect(row.contains(region)).toBe(false);
      expect(within(region).getByText(WHOLE_FIRST).tagName).toBe("P");
      expect(within(region).getByText(WHOLE_ITEM).tagName).toBe("LI");
      expect(within(region).getByRole("button", { name: BUTTONS.edit })).toBeInTheDocument();
    });

    it("folding and unfolding move no playhead, select nothing and open no window", () => {
      setNotes([EARLY, WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      const playhead = usePlayhead.getState().playhead;
      const windows = usePivotStore.getState().windows;
      fireEvent.click(heads()[1]);
      fireEvent.click(heads()[1]);
      expect(usePlayhead.getState().playhead).toBe(playhead);
      expect(useSelection.getState().selected).toBeNull();
      expect(usePivotStore.getState().windows).toBe(windows);
      expect(usePivotStore.getState().windows).toHaveLength(0);
    });

    it("a press folds the row to its two lines, and a second opens it again", () => {
      setNotes([WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      const row = heads()[0];
      fireEvent.click(row);
      expect(row.getAttribute("aria-expanded")).toBe("false");
      expect(screen.queryByRole("button", { name: BUTTONS.edit })).toBeNull();
      expect(screen.queryByText(WHOLE_ITEM)).toBeNull();
      expect(within(row).getByText(WHOLE_FIRST).className).toContain("truncate");
      fireEvent.click(row);
      expect(row.getAttribute("aria-expanded")).toBe("true");
      expect(screen.getByText(WHOLE_ITEM)).toBeInTheDocument();
    });

    it("Edit note writes the note in its row's place, in the card", () => {
      setNotes([EARLY, WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      expect(usePivotStore.getState().windows).toHaveLength(0);
      fireEvent.click(screen.getAllByRole("button", { name: BUTTONS.edit })[1]);
      const note = usePivotStore.getState().windows.filter((w) => w.kind === "note");
      expect(note).toHaveLength(1);
      expect(note[0].kind === "note" && note[0].noteId).toBe(WHOLE.id);
      expect(note[0].kind === "note" && note[0].inside).toBe("c");
      expect(heads()).toHaveLength(1);
      expect(screen.getByRole("textbox", { name: "Note text" }).textContent).toContain(WHOLE_FIRST);
    });

    it("a press on the open words writes the note in place too", () => {
      setNotes([WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      fireEvent.click(screen.getByText(WHOLE_ITEM));
      expect(screen.getByRole("textbox", { name: "Note text" })).toBeInTheDocument();
    });

    it("Edit note carries its own name as its tooltip, is square and takes the accent ring", () => {
      setNotes([WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      const edit = screen.getByRole("button", { name: BUTTONS.edit });
      expect(edit.textContent).toBe(BUTTONS.edit);
      expect(edit.getAttribute("data-tip")).toBe(BUTTONS.edit);
      expect(edit.className).not.toMatch(/rounded/);
      expect(edit.className).toContain("text-[9px]");
      expect(edit.className).toContain("uppercase");
      expect(edit.className).toContain("focus-visible:ring-accent");
    });

    it("rows fold and open one by one", () => {
      setNotes([EARLY, WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      expect(screen.getAllByRole("button", { name: BUTTONS.edit })).toHaveLength(2);
      fireEvent.click(heads()[0]);
      expect(heads().map((r) => r.getAttribute("aria-expanded"))).toEqual(["false", "true"]);
      expect(screen.getAllByRole("button", { name: BUTTONS.edit })).toHaveLength(1);
    });

    it("an open row keeps the note's tooltip and draws no PASS or FAIL of the note's own", () => {
      const stored = makeNote({ ...WHOLE, id: id(5), decision: "fail", seq: 5 });
      setNotes([stored]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      const row = heads()[0];
      const want = markTip({ category: stored.category, label: noteLabel(stored), time: moment(stored.time), decision: "none", link: null }).join("\n");
      expect(row.getAttribute("data-tip")).toBe(want);
      const region = document.getElementById(row.getAttribute("aria-controls")!)!;
      expect(region.textContent).not.toMatch(/pass|fail/i);
    });

    it("the row keeps its place when another note is added above it", () => {
      setNotes([WHOLE]);
      render(<RecordNotes record={REC} lookup={lookup} card="c" />);
      fireEvent.click(heads()[0]);
      act(() => setNotes([EARLY, WHOLE]));
      expect(heads().map((r) => r.getAttribute("aria-expanded"))).toEqual(["true", "false"]);
    });
  });

  it("for a record with no time, Write a note opens a draft linked to this record at the playhead's millisecond", () => {
    setNotes([]);
    act(() => usePlayhead.setState({ playhead: NOTE_TIME + 0.6 }));
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    fireEvent.click(screen.getByRole("button", { name: ADD_ON_RECORD.name }));
    const w = usePivotStore.getState().windows.find((x) => x.kind === "note");
    expect(w && w.kind === "note" && w.seed).toEqual({ scenario: SCENARIO, time: NOTE_TIME + 1, link: REC });
    expect(w && w.kind === "note" && w.noteId).toBeNull();
  });

  it("with no note of this record the only button is Write a note, named for the record", () => {
    setNotes([FREE]);
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    expect(screen.queryByRole("list")).toBeNull();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe(ADD_ON_RECORD.visible);
    expect(buttons[0].getAttribute("aria-label")).toBe("Write a note on this record.");
    expect(buttons[0].getAttribute("data-tip")).toBe(ADD_ON_RECORD.name);
  });

  it("Write a note is disabled while the notes store holds no scenario", () => {
    useNotesStore.setState({ scenario: null, notes: [] });
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    expect(screen.getByRole("button", { name: ADD_ON_RECORD.name })).toBeDisabled();
  });

  it("Write a note moves no playhead and selects nothing", () => {
    setNotes([EARLY]);
    render(<RecordNotes record={REC} lookup={lookup} card="c" />);
    const before = usePlayhead.getState().playhead;
    fireEvent.click(screen.getByRole("button", { name: ADD_ON_RECORD.name }));
    expect(usePlayhead.getState().playhead).toBe(before);
    expect(useSelection.getState().selected).toBeNull();
  });

  describe("a note made here takes the record's own time (P3) and opens beside the record's window", () => {
    const RECORD_TIME = NOTE_TIME + 90_000;
    const timed: RecordLookup = (link) => (link.id === "rec-1" ? infoOf({ time: RECORD_TIME + 0.4 }) : null);
    const seedOf = () => {
      const w = usePivotStore.getState().windows.find((x) => x.kind === "note");
      return w && w.kind === "note" ? w.seed : null;
    };
    it("the draft's seed time is the record's time while the playhead is elsewhere", () => {
      setNotes([]);
      act(() => usePlayhead.setState({ playhead: NOTE_TIME }));
      render(<RecordNotes record={REC} lookup={timed} card="c" />);
      fireEvent.click(screen.getByRole("button", { name: ADD_ON_RECORD.name }));
      expect(seedOf()).toEqual({ scenario: SCENARIO, time: RECORD_TIME, link: REC });
      expect(usePlayhead.getState().playhead).toBe(NOTE_TIME);
    });

    it("the draft is written in the card: it names the card and no place beside it is computed", () => {
      setNotes([]);
      render(<RecordNotes record={REC} lookup={timed} card="c" />);
      fireEvent.click(screen.getByRole("button", { name: ADD_ON_RECORD.name }));
      const w = usePivotStore.getState().windows.find((x) => x.kind === "note");
      expect(w && w.kind === "note" && w.inside).toBe("c");
      expect(screen.getByRole("textbox", { name: "Note text" })).toBeInTheDocument();
    });

    it("Write a note is gone while a new note is open", () => {
      setNotes([EARLY]);
      render(<RecordNotes record={REC} lookup={timed} card="c" />);
      fireEvent.click(screen.getByRole("button", { name: ADD_ON_RECORD.name }));
      expect(screen.queryByRole("button", { name: ADD_ON_RECORD.name })).toBeNull();
      // The new note stands last, after the stored one.
      const items = within(screen.getByRole("list")).getAllByRole("listitem");
      expect(items).toHaveLength(2);
      expect(items[1].querySelector("[data-card-note]")).not.toBeNull();
    });
  });
});
