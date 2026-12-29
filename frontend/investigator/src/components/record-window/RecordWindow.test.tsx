import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RecordWindow } from "./RecordWindow";
import { lookupFromContext, type RecordLookup } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, SCENARIO } from "../notes/test-support";
import { bodyOf, makeNote } from "../../lib/notes/test-fixtures";
import { moment } from "../../lib/time-words";
import { RECORD_WINDOW_DIMS } from "../../lib/window-dims";
import { PIN, STATUS, WINDOW_TITLE, MISSING } from "../../lib/tooltip-words/record-window";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import type { ScenarioNode } from "../../lib/scenarios";
import type { MarksBacking } from "../../lib/notes-io/transport";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePivotStore, type RecordWindowState } from "../../store/pivot";
import { useSchema } from "../../store/schema";

const REC = { kind: "stop", id: "rec-1" };
const GONE = { kind: "stop", id: "rec-404" };
const lookup: RecordLookup = lookupFromContext(CONTEXT);
const STOP_NODE = { kind: "stop", label: "Stop", palette: "accent", source: "stops" } as ScenarioNode;

function windowFor(record = REC): RecordWindowState {
  const id = usePivotStore.getState().openRecord(record, { lngLat: null, pinned: false, at: { x: 100, y: 100 } });
  return usePivotStore.getState().windows.find((w) => w.id === id) as RecordWindowState;
}

function show(record = REC, over: Partial<Parameters<typeof RecordWindow>[0]> = {}) {
  const w = windowFor(record);
  return render(<RecordWindow window={w} lookup={lookup} {...over} />);
}

function nodeOf(record = REC) {
  return useMarksStore.getState().nodes.find((n) => n.record.id === record.id) ?? null;
}

beforeEach(async () => {
  resetNotesTransport();
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSchema.setState({ nodes: [STOP_NODE] });
  useMarksStore.getState().clear();
  useNotesStore.setState({ scenario: null, notes: [] });
  startNotesTransport(true);
  await useNotesStore.getState().load(SCENARIO);
  await useMarksStore.getState().load(SCENARIO);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RecordWindow: the frame and its first line", () => {
  it("is a dialog named with the record's id and Your mark", () => {
    show();
    expect(screen.getByRole("dialog", { name: WINDOW_TITLE("rec-1") })).toBeInTheDocument();
    expect(WINDOW_TITLE("rec-1")).toBe("rec-1, Your mark");
  });

  it("is the frame of every window, as wide as its estimate says, with a cue at its foot", () => {
    const { container } = show();
    expect(RECORD_WINDOW_DIMS.width).toBe(300);
    // The class is read through classList: the bracket form is not safe in a selector string.
    expect(container.querySelector(".chrome-zoom")!.classList.contains("max-w-[300px]")).toBe(true);
    expect(container.querySelector("[data-foot-cue]")).not.toBeNull();
  });

  it("the line under its name reads the kind's label and the record's time", () => {
    const { container } = show();
    expect(container.querySelector("[data-window-sub]")!.textContent).toBe(`Stop, ${moment(NOTE_TIME)}`);
  });

  it("a kind the story's manifest does not hold prints the kind itself", () => {
    useSchema.setState({ nodes: [] });
    show();
    expect(screen.getByText(`stop, ${moment(NOTE_TIME)}`)).toBeInTheDocument();
  });

  it("the header draws the record's name; its id is the dialog's name and the header's tooltip, and nowhere on the card", () => {
    show();
    const dialog = screen.getByRole("dialog", { name: WINDOW_TITLE("rec-1") });
    const head = dialog.querySelector("[data-window-name]")!;
    expect(head.textContent).toBe("Corner Store");
    expect(head.getAttribute("data-tip")).toBe(WINDOW_TITLE("rec-1"));
    expect(dialog.textContent).not.toContain("rec-1");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("has no flag control", () => {
    show();
    expect(screen.queryByRole("button", { name: /flag/i })).toBeNull();
  });

  it("a record not in the data: the first line says so, the title keeps its id, and the buttons still work", async () => {
    show(GONE);
    expect(screen.getByText(MISSING)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: WINDOW_TITLE("rec-404") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    await waitFor(() => expect(nodeOf(GONE)?.disposition).toBe("fail"));
  });

  it("the dim the layer passes reaches the frame", () => {
    show(REC, { dimmed: true });
    expect(screen.getByRole("dialog").hasAttribute("data-later")).toBe(true);
  });

  it("a screen window sits where the layer or its anchor says", () => {
    show();
    expect(screen.getByRole("dialog").style.left).toBe("100px");
    expect(screen.getByRole("dialog").style.top).toBe("100px");
  });
});

describe("RecordWindow: the buttons, the pin and the status line", () => {
  it("a press on Fail stores the disposition and Fail shows pressed; a second press clears it", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Fail" })).toHaveAttribute("aria-pressed", "true"));
    expect(nodeOf()?.disposition).toBe("fail");
    expect(screen.getByRole("button", { name: "Pass" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Fail" })).toHaveAttribute("aria-pressed", "false"));
    expect(nodeOf()?.disposition).toBe("none");
  });

  it("every button is disabled while a press waits for its answer", async () => {
    const marks = useMarksStore.getState().backing as MarksBacking;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    useMarksStore.getState().setBacking({
      ...marks,
      putNode: async (n, ifUnsettled) => {
        await gate;
        return marks.putNode(n, ifUnsettled);
      },
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Waiting" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Fail" })).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(screen.getByRole("button", { name: "Waiting" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Pass" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the frame's pin is the record's pin: it stores the pin, pins the window, is filled and turns to Unpin", async () => {
    const { container } = show();
    const drawn = () => container.querySelector("[data-window-corner] svg")!.getAttribute("fill");
    expect(drawn()).toBe("none");
    fireEvent.click(screen.getByRole("button", { name: PIN.unpinned.name }));
    await waitFor(() => expect(nodeOf()?.pinned).toBe(true));
    expect(usePivotStore.getState().windows[0]).toMatchObject({ kind: "record", pinned: true });
    const unpin = await screen.findByRole("button", { name: PIN.pinned.name });
    expect(unpin).toHaveAttribute("data-tip", PIN.pinned.tip);
    expect(drawn()).toBe("currentColor");
    fireEvent.click(unpin);
    await waitFor(() => expect(nodeOf()?.pinned).toBe(false));
    expect(screen.getByRole("button", { name: PIN.unpinned.name })).toHaveAttribute("data-tip", PIN.unpinned.tip);
  });

  it("a backing that throws shows one line in the status line and Fail is not pressed; nothing goes to browser storage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const marks = useMarksStore.getState().backing as MarksBacking;
    useMarksStore.getState().setBacking({
      ...marks,
      putNode: async () => {
        throw new Error("down");
      },
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    const status = await screen.findByRole("status");
    await waitFor(() => expect(status.textContent).toBe(STATUS.backingFailed));
    expect(screen.getByRole("button", { name: "Fail" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Fail" })).toBeEnabled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("a good press after a refusal clears the status line", async () => {
    const marks = useMarksStore.getState().backing as MarksBacking;
    let fail = true;
    useMarksStore.getState().setBacking({
      ...marks,
      putNode: async (n, ifUnsettled) => {
        if (fail) throw new Error("down");
        return marks.putNode(n, ifUnsettled);
      },
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(STATUS.backingFailed));
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(""));
  });

  it("holds the record's notes as rows with Write a note under the buttons", async () => {
    useNotesStore.setState({
      scenario: SCENARIO,
      notes: [makeNote({ id: `note-${"b".repeat(32)}`, time: NOTE_TIME, link: REC, body: bodyOf("Seen at the terminal."), seq: 1 })],
    });
    show();
    expect(screen.getByText("Seen at the terminal.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Write a note on this record." })).toBeInTheDocument();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("the row of the reason shows only while Fail is held, and a press off Fail hides it and clears the category", async () => {
    const row = () => screen.queryByRole("button", { name: /^Reason/ });
    show();
    expect(row()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Pass" })).toHaveAttribute("aria-pressed", "true"));
    expect(row()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Waiting" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Waiting" })).toHaveAttribute("aria-pressed", "true"));
    expect(row()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    const trigger = await screen.findByRole("button", { name: /^Reason/ });
    // The row sits between the three buttons and the notes' Write a note.
    const waiting = screen.getByRole("button", { name: "Waiting" });
    const addNote = screen.getByRole("button", { name: "Write a note on this record." });
    expect(waiting.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trigger.compareDocumentPosition(addNote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await useMarksStore.getState().setCategory(REC, "Lead");
    await waitFor(() => expect(screen.getByRole("button", { name: "Reason Lead" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    await waitFor(() => expect(row()).toBeNull());
    expect(nodeOf()?.category).toBeNull();
    expect(nodeOf()?.disposition).toBe("pass");
  });

  it("a category typed in the window is stored on the record's node and in the shared list", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Reason/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add a reason" }));
    fireEvent.change(screen.getByRole("textbox", { name: "New reason" }), { target: { value: "Lead" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(nodeOf()?.category).toBe("Lead"));
    expect(useMarksStore.getState().failCategories).toEqual(["Lead"]);
  });

  it("a press stores a fraud kind as auth and the window finds it again", async () => {
    show({ kind: "fraud", id: "rec-1" });
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    await waitFor(() => expect(useMarksStore.getState().nodes[0]?.record.kind).toBe("auth"));
  });
});

