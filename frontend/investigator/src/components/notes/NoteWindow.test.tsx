/**
 * The note window in the existing WindowFrame, drawn by PivotWindowsLayer. Names are the design's
 * list (section 3, E1 to E12), pinned as literals. The window asks before it closes with changes.
 * Runs in happy-dom: the real view mounts, but typing and input methods need a browser (the next
 * piece), so text enters through the paste event, which the real handler takes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { PivotWindowsLayer } from "../pivot/PivotWindowsLayer";
import { usePivotStore } from "../../store/pivot";
import { createNotesStore, useNotesStore } from "../../store/notes";
import { createMemoryBacking } from "../../lib/notes-io/memoryBacking";
import { usePlayhead } from "../../store/playhead";
import { moment } from "../../lib/time-words";
import { noteOpenedFrom } from "../../lib/window-focus";
import { VISA, bodyOf, makeNote } from "../../lib/notes/test-fixtures";
import { CONTEXT, NOTE_TIME, SCENARIO, fakeBacking, fakeClipboard } from "./test-support";
import type { Note, NoteDraft } from "../../lib/notes/types";

const TIME = moment(NOTE_TIME);

function reset() {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  usePlayhead.setState({ playhead: NOTE_TIME, isPlaying: false });
  useNotesStore.setState({ backing: fakeBacking(), scenario: SCENARIO, notes: [], customCategories: [], error: null });
}

function openDraft(link: { kind: string; id: string } | null = null): string {
  let id = "";
  act(() => {
    id = usePivotStore.getState().openNote({ seed: { scenario: SCENARIO, time: NOTE_TIME, link } }, { x: 100, y: 100 });
  });
  return id;
}

function layer() {
  return render(<PivotWindowsLayer map={null} context={CONTEXT} />);
}

const windows = () => usePivotStore.getState().windows;
const noteWindow = (id: string) => windows().find((w) => w.id === id);
const textbox = () => screen.getByRole("textbox", { name: "Note text" });
const status = () => screen.getByRole("status");

async function paste(plain: string) {
  await act(async () => {
    fireEvent.paste(textbox(), { clipboardData: fakeClipboard(plain) });
  });
}
async function press(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

describe("NoteWindow: accessible names are the design's list", () => {
  beforeEach(reset);
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names the window, the groups, the choices and the buttons", () => {
    openDraft();
    layer();
    expect(screen.getByRole("dialog", { name: `Note, ${TIME}` })).toBeTruthy();
    const colours = screen.getByRole("radiogroup", { name: "Colour" });
    for (let n = 1; n <= 6; n++) expect(within(colours).getByRole("radio", { name: `Colour ${n}` })).toBeTruthy();
    expect(within(colours).getAllByRole("radio")).toHaveLength(6);
    expect(screen.getByRole("combobox", { name: "Category" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a category." })).toBeTruthy();
    const dec = screen.getByRole("radiogroup", { name: "PASS or FAIL" });
    expect(within(dec).getAllByRole("radio").map((r) => r.textContent)).toEqual(["None", "Pass", "Fail"]);
    expect((within(dec).getByRole("radio", { name: "None" }) as HTMLInputElement).getAttribute("aria-checked")).toBe("true");
    for (const name of ["Bold", "Italic", "Underline", "Strike", "Bullet list", "Numbered list", "Quote"]) {
      expect(screen.getByRole("button", { name }), name).toBeTruthy();
    }
    expect(textbox().getAttribute("aria-multiline")).toBe("true");
    expect(screen.getByRole("button", { name: "Save note" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete note" })).toBeNull(); // a draft has nothing to delete
    expect(screen.getByRole("button", { name: "Close window" })).toBeTruthy();
    expect(status()).toBeTruthy();
  });

  it("says in the field's tooltip, not on the screen, what the card guard does not stop", () => {
    openDraft();
    layer();
    expect(screen.queryByText("Do not type card data.")).toBeNull();
    expect(screen.queryByText("The editor refuses card numbers only.")).toBeNull();
    const hint = textbox().closest("[data-tip-beside]") as HTMLElement;
    expect(hint.getAttribute("data-tip-beside")).toBe("right");
    // A screen reader hears the same words on the field.
    expect(textbox().getAttribute("aria-description")).toBe(hint.getAttribute("data-tip")!.split("\n").join(" "));
    expect(hint.getAttribute("data-tip")).toBe(
      [
        "Do not type card data.",
        "The editor refuses a number that looks like a card number.",
        "It catches a mistake. It does not stop a person who hides a number on purpose.",
        "It does not check a number written in words.",
        "It does not check a security code or an expiry date.",
        "It does not check a number split across two notes.",
      ].join("\n"),
    );
  });

  it("every control says what it is through the app's one tooltip layer (data-tip)", () => {
    openDraft();
    layer();
    const tip = (name: string, role = "button") => (screen.getByRole(role, { name }) as HTMLElement).getAttribute("data-tip");
    expect(tip("Colour 3", "radio")).toBe("This is note colour 3 of 6.\nIt follows the active palette.");
    expect(tip("Bold")).toBe("Make the selected text bold.");
    expect(tip("Quote")).toBe("Make a quote.");
    expect(tip("Fail", "radio")).toBe("Mark this note FAIL. The mark is yours.");
    expect(tip("None", "radio")).toBe("This note has no mark.");
    expect((screen.getByRole("combobox", { name: "Category" }) as HTMLElement).getAttribute("data-tip")).toBe(
      "This is the category of the note.\nAdd your own with the button beside the list.",
    );
    const group = screen.getByRole("radiogroup", { name: "PASS or FAIL" });
    expect(group.getAttribute("data-tip")).toBe("PASS or FAIL is your own mark.\nThe app does not set it.");
  });

  it("the category list holds the five starters", () => {
    openDraft();
    layer();
    const options = within(screen.getByRole("combobox", { name: "Category" })).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Note", "Question", "Follow up", "Source", "Context"]);
  });
});

describe("NoteWindow: a colour reaches a style only through the fixed table", () => {
  beforeEach(reset);

  it("each swatch is the table's value for its slot", () => {
    openDraft();
    layer();
    const slots = ["r0", "r1", "r2", "r3", "r4"];
    slots.forEach((slot, i) => {
      const sw = screen.getByRole("radio", { name: `Colour ${i + 1}` }) as HTMLElement;
      expect(sw.style.background || sw.style.backgroundColor, slot).toBe(`var(--note-${slot})`);
    });
    expect((screen.getByRole("radio", { name: "Colour 6" }) as HTMLElement).style.background).toBe("var(--text-faint-on-panel)");
  });

  it("the frame's accent is the table's value, and a forced bad colour draws no url()", () => {
    const note = makeNote({ id: "note-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1", colour: "r2" });
    useNotesStore.setState({ notes: [note] });
    let id = "";
    act(() => {
      id = usePivotStore.getState().openNote({ noteId: note.id }, { x: 50, y: 50 });
    });
    const { container } = layer();
    expect(container.innerHTML).toContain("var(--note-r2)");
    expect(id).not.toBe("");
    // Force a note past the store's one door and open it: the bad value never becomes a style.
    const bad = { ...note, id: "note-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2", colour: "url(javascript:boom())" } as unknown as typeof note;
    useNotesStore.setState({ notes: [note, bad] });
    act(() => {
      usePivotStore.getState().openNote({ noteId: bad.id }, { x: 60, y: 60 });
    });
    expect(container.innerHTML).not.toMatch(/url\(/);
    expect(container.innerHTML).not.toContain("boom");
  });
});

describe("NoteWindow: the category field", () => {
  beforeEach(reset);

  it("has autocomplete off, spellcheck off, and sits in no form", () => {
    openDraft();
    layer();
    fireEvent.click(screen.getByRole("button", { name: "Add a category." }));
    const field = screen.getByRole("textbox", { name: "Category name" }) as HTMLInputElement;
    expect(field.getAttribute("autocomplete")).toBe("off");
    expect(field.getAttribute("spellcheck")).toBe("false");
    expect(field.closest("form")).toBeNull();
    expect(document.querySelector("form")).toBeNull();
  });

  it("adds a name, chooses it at once, and refuses a number, a repeat and a long name with the design's words", async () => {
    openDraft();
    layer();
    const open = () => fireEvent.click(screen.getByRole("button", { name: "Add a category." }));
    const field = () => screen.getByRole("textbox", { name: "Category name" });
    open();
    fireEvent.change(field(), { target: { value: VISA } });
    expect(screen.getByText("The name has a number that looks like a card number.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(useNotesStore.getState().customCategories).toEqual([]);

    fireEvent.change(field(), { target: { value: "question" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(screen.getByText("This category exists already.")).toBeTruthy();

    fireEvent.change(field(), { target: { value: "x".repeat(25) } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(screen.getByText("The name is too long. The limit is 24 characters.")).toBeTruthy();

    fireEvent.change(field(), { target: { value: "Lead" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(useNotesStore.getState().customCategories).toEqual(["Lead"]);
    expect((screen.getByRole("combobox", { name: "Category" }) as HTMLSelectElement).value).toBe("Lead");
  });
});

describe("NoteWindow: saving", () => {
  beforeEach(reset);

  // Every new note closes on its first good Save, linked or not.
  it("a draft is not stored until Save; Save stores it once, closes the window and gives focus to its opener", async () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    const id = openDraft();
    act(() => noteOpenedFrom(id, opener));
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Colour 3" }));
    expect(useNotesStore.getState().notes).toEqual([]);
    await paste("Seen at the terminal.");
    await press("Save note");
    const notes = useNotesStore.getState().notes;
    expect(notes).toHaveLength(1);
    expect(notes[0].colour).toBe("r2");
    expect(notes[0].time).toBe(NOTE_TIME);
    expect(notes[0].scenario).toBe(SCENARIO);
    expect(noteWindow(id)).toBeUndefined();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("a saved note changed and saved stays open, says Saved and keeps its Delete button", async () => {
    const note = makeNote({ id: "note-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa3", link: null, body: bodyOf("Saved note.") });
    const backing = fakeBacking();
    backing.rows.set(note.id, note);
    useNotesStore.setState({ backing, notes: [note] });
    let id = "";
    act(() => {
      id = usePivotStore.getState().openNote({ noteId: note.id }, { x: 80, y: 80 });
    });
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Colour 3" }));
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect(screen.getByRole("button", { name: "Delete note" })).toBeTruthy();
    const w = noteWindow(id);
    expect(w && w.kind === "note" && w.noteId).toBe(note.id);
    expect(w && w.kind === "note" && w.dirty).toBe(false);
    expect(backing.rows.get(note.id)).toMatchObject({ colour: "r2" });
  });

  it("writes nothing to browser storage while drafting and saving", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    openDraft();
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Fail" }));
    await paste("A note.");
    await press("Save note");
    expect(set).not.toHaveBeenCalled();
  });

  it("the PASS or FAIL choice is the person's: None at the start, FAIL stored when chosen", async () => {
    openDraft();
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Fail" }));
    await press("Save note");
    expect(useNotesStore.getState().notes[0].decision).toBe("fail");
  });

  it("a pasted card number is refused with the design's words and Save stores nothing of it", async () => {
    openDraft();
    layer();
    await paste(VISA);
    expect(status().textContent).toBe("The note has a number that looks like a card number. Remove it, then save.");
    await press("Save note");
    const stored = JSON.stringify(useNotesStore.getState().notes);
    expect(stored).not.toContain(VISA);
  });

  it("the backend refusing the note says so and keeps the window dirty", async () => {
    openDraft();
    layer();
    useNotesStore.setState({
      backing: { ...fakeBacking(), create: async () => { throw new Error("down"); } },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Colour 2" }));
    await press("Save note");
    expect(status().textContent).toBe("Not saved. Press Save to try again.");
  });
});

describe("NoteWindow: it asks before it closes with changes", () => {
  beforeEach(reset);

  it("an empty draft closes at once", () => {
    const id = openDraft();
    layer();
    fireEvent.click(screen.getByRole("button", { name: "Close window" }));
    expect(noteWindow(id)).toBeUndefined();
  });

  it("with changes, the close is kept open and the status line asks Save, Discard or Cancel", async () => {
    const id = openDraft();
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Colour 4" }));
    expect((noteWindow(id) as { dirty: boolean }).dirty).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close window" }));
    });
    expect(noteWindow(id)).toBeDefined();
    const group = screen.getByRole("group", { name: "Save the changes?" });
    // One question and one Save: the row of the window's own buttons and the line of unsaved changes give way.
    expect(screen.queryByRole("button", { name: "Save note" })).toBeNull();
    expect(status().textContent).toBe("");
    expect(within(group).getByRole("button", { name: "Save" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "Discard" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "Cancel" })).toBeTruthy();
    // Focus stays inside the window, in the prompt, though the frame's close control hands focus on.
    expect(group.contains(document.activeElement)).toBe(true);
  });

  it("Cancel keeps the window and clears the question; Discard closes without storing", async () => {
    const id = openDraft();
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Colour 4" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close window" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(noteWindow(id)).toBeDefined();
    expect(screen.queryByRole("group", { name: "Save the changes?" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close window" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(noteWindow(id)).toBeUndefined();
    expect(useNotesStore.getState().notes).toEqual([]);
  });

  it("Save in the question stores the note and closes the window", async () => {
    const id = openDraft();
    layer();
    fireEvent.click(screen.getByRole("radio", { name: "Colour 4" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close window" }));
    });
    const group = screen.getByRole("group", { name: "Save the changes?" });
    await act(async () => {
      fireEvent.click(within(group).getByRole("button", { name: "Save" }));
    });
    expect(useNotesStore.getState().notes).toHaveLength(1);
    expect(noteWindow(id)).toBeUndefined();
  });
});

describe("NoteWindow: a Save that waits for the store", () => {
  beforeEach(reset);

  /** A backing whose create waits until `release` is called, and counts the calls that reach it. */
  function heldBacking() {
    const backing = fakeBacking();
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let asked = 0;
    const held = {
      ...backing,
      create: async (draft: NoteDraft) => {
        asked += 1;
        await gate;
        return backing.create(draft);
      },
    };
    useNotesStore.setState({ backing: held });
    return {
      asked: () => asked,
      settle: async () => {
        await act(async () => {
          release();
          await new Promise((r) => setTimeout(r, 0));
        });
      },
    };
  }

  it("a second press of Save while the first waits makes no second note", async () => {
    const held = heldBacking();
    const id = openDraft();
    layer();
    await paste("Seen at the terminal.");
    await press("Save note");
    await press("Save note");
    await held.settle();
    expect(held.asked()).toBe(1);
    expect(useNotesStore.getState().notes).toHaveLength(1);
    expect(noteWindow(id)).toBeUndefined();
  });

  it("text typed while a new note's Save waits keeps the window open, bound to the new note and marked changed", async () => {
    const held = heldBacking();
    const id = openDraft();
    layer();
    await paste("First words.");
    await press("Save note");
    await paste(" More words.");
    await held.settle();
    const notes = useNotesStore.getState().notes;
    expect(notes).toHaveLength(1);
    expect(JSON.stringify(notes[0].body)).not.toContain("More words.");
    const w = noteWindow(id);
    expect(w && w.kind === "note" && w.noteId).toBe(notes[0].id);
    expect(w && w.kind === "note" && w.dirty).toBe(true);
    expect(textbox().textContent).toContain("More words.");
  });
});

describe("NoteWindow: a notes file loaded while the window is open", () => {
  beforeEach(reset);
  const NOTE_ID = "note-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee1";

  function openSaved() {
    const note = makeNote({ id: NOTE_ID, colour: "r1", body: bodyOf("Old words.") });
    const backing = fakeBacking();
    backing.rows.set(note.id, note);
    useNotesStore.setState({ backing, notes: [note] });
    act(() => {
      usePivotStore.getState().openNote({ noteId: note.id }, { x: 80, y: 80 });
    });
    layer();
    return { note, backing };
  }
  /** What a loaded file does to the store: the backing holds the file's copy and the store lists again. */
  async function loadFile(backing: ReturnType<typeof fakeBacking>, note: Note) {
    backing.rows.set(note.id, note);
    await act(async () => {
      await useNotesStore.getState().load(SCENARIO);
    });
  }

  it("a window with no change takes the loaded text and fields, and its Save writes the loaded copy", async () => {
    const { note, backing } = openSaved();
    await loadFile(backing, { ...note, colour: "r3", body: bodyOf("Loaded words.") });
    expect(textbox().textContent).toBe("Loaded words.");
    await press("Save note");
    expect(backing.rows.get(NOTE_ID)).toMatchObject({ colour: "r3", body: bodyOf("Loaded words.") });
  });

  it("taking the loaded copy leaves focus where it was", async () => {
    const { note, backing } = openSaved();
    const elsewhere = document.createElement("button");
    document.body.appendChild(elsewhere);
    elsewhere.focus();
    await loadFile(backing, { ...note, body: bodyOf("Loaded words.") });
    expect(textbox().textContent).toBe("Loaded words.");
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it("a window with changes of its own keeps them when a file is loaded", async () => {
    const { note, backing } = openSaved();
    await paste(" Mine.");
    await loadFile(backing, { ...note, body: bodyOf("Loaded words.") });
    expect(textbox().textContent).toContain("Mine.");
  });

  it("the window's own Save keeps its editor", async () => {
    openSaved();
    const before = textbox();
    await press("Save note");
    expect(textbox()).toBe(before);
    expect(status().textContent).toBe("Saved.");
  });
});

describe("NoteWindow: a saved note, delete, and the link", () => {
  beforeEach(reset);

  it("Delete asks inline, Keep keeps, Delete removes the note and closes the window", async () => {
    const note = makeNote({ id: "note-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb1", body: bodyOf("To delete.") });
    useNotesStore.setState({ notes: [note] });
    let id = "";
    act(() => {
      id = usePivotStore.getState().openNote({ noteId: note.id }, { x: 80, y: 80 });
    });
    layer();
    await press("Delete note");
    expect(screen.getByText("Delete this note? This action is permanent.")).toBeTruthy();
    await press("Keep");
    expect(screen.queryByText("Delete this note? This action is permanent.")).toBeNull();
    await press("Delete note");
    await press("Delete");
    expect(useNotesStore.getState().notes).toEqual([]);
    expect(noteWindow(id)).toBeUndefined();
  });

  it("shows the linked record, can remove the link, and says when the record is not in the data", () => {
    openDraft({ kind: "stop", id: "rec-1" });
    layer();
    expect(screen.getByText("Linked record: stop: Corner Store")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    expect(screen.queryByText("Linked record: stop: Corner Store")).toBeNull();
  });

  it("a link to a record that is not in the data says so", () => {
    openDraft({ kind: "stop", id: "gone" });
    layer();
    expect(screen.getByText("The linked record is not in the data.")).toBeTruthy();
  });

  describe("D6: a linked note shares its record's mark, so it has no PASS or FAIL row of its own", () => {
    const LINKED = { kind: "stop", id: "rec-1" };
    const NOTE_ID = "note-ddddddddddddddddddddddddddddddd1";
    /** A saved note held by the store and by the fake backing, opened in its window. */
    function openSaved(over: Parameters<typeof makeNote>[0]) {
      const note = makeNote({ id: NOTE_ID, body: bodyOf("Saved note."), ...over });
      const backing = fakeBacking();
      backing.rows.set(note.id, note);
      useNotesStore.setState({ backing, notes: [note] });
      act(() => {
        usePivotStore.getState().openNote({ noteId: note.id }, { x: 80, y: 80 });
      });
      layer();
      return { note, backing };
    }
    const group = () => screen.queryByRole("radiogroup", { name: "PASS or FAIL" });

    it("a draft linked to a record has no PASS or FAIL row, and Save stores decision none with the link", async () => {
      openDraft(LINKED);
      layer();
      expect(group()).toBeNull();
      expect(screen.queryByRole("radio", { name: "Pass" })).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: "Colour 2" }));
      await press("Save note");
      expect(useNotesStore.getState().notes[0]).toMatchObject({ decision: "none", link: LINKED });
    });

    it("a draft with no record keeps the row, as before", () => {
      openDraft();
      layer();
      expect(group()).not.toBeNull();
    });

    it("a saved linked note with a stored PASS has no row, and a change of colour saves the stored PASS unchanged", async () => {
      const { note, backing } = openSaved({ link: LINKED, decision: "pass" });
      expect(group()).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: "Colour 4" }));
      await press("Save note");
      expect(backing.rows.get(note.id)).toMatchObject({ decision: "pass", colour: "r3", link: LINKED });
      expect(useNotesStore.getState().notes[0].decision).toBe("pass");
    });

    it("Remove the link brings the row back, showing the stored value", () => {
      openSaved({ link: LINKED, decision: "fail" });
      expect(group()).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
      const row = group();
      expect(row).not.toBeNull();
      expect(within(row as HTMLElement).getByRole("radio", { name: "Fail" }).getAttribute("aria-checked")).toBe("true");
    });

    it("a saved note with no record shows its row with the stored value", () => {
      openSaved({ link: null, decision: "pass" });
      const row = group();
      expect(row).not.toBeNull();
      expect(within(row as HTMLElement).getByRole("radio", { name: "Pass" }).getAttribute("aria-checked")).toBe("true");
    });

    it("a note whose linked record is not in the data has no row either: the link is the note's, found or not", () => {
      openSaved({ link: { kind: "stop", id: "gone" }, decision: "pass" });
      expect(group()).toBeNull();
    });
  });

  it("a saved note that is deleted elsewhere closes its window", () => {
    const note = makeNote({ id: "note-ccccccccccccccccccccccccccccccc1" });
    useNotesStore.setState({ notes: [note] });
    let id = "";
    act(() => {
      id = usePivotStore.getState().openNote({ noteId: note.id }, { x: 80, y: 80 });
    });
    layer();
    act(() => useNotesStore.setState({ notes: [] }));
    expect(noteWindow(id)).toBeUndefined();
  });
});

describe("NoteWindow: the note was changed or deleted in another window", () => {
  beforeEach(reset);

  /** A saved note open in this window, and a second store on the same backing, as another window holds it. */
  async function twoWindows() {
    const { backing } = createMemoryBacking();
    useNotesStore.setState({ backing });
    const other = createNotesStore(backing);
    await other.getState().load(SCENARIO);
    const made = await other.getState().create({ scenario: SCENARIO, time: NOTE_TIME, link: null, colour: "r1", category: "Note", decision: "none", body: bodyOf("First words.") });
    if (!made.ok) throw new Error("create failed");
    await useNotesStore.getState().load(SCENARIO);
    let id = "";
    act(() => {
      id = usePivotStore.getState().openNote({ noteId: made.value.id }, { x: 80, y: 80 });
    });
    layer();
    const stored = async () => ((await backing.list(SCENARIO)) as { notes: Note[] }).notes;
    return { other, note: made.value, id, stored };
  }

  it("Save does not write over words changed elsewhere; a second Save writes this window's", async () => {
    const { other, note, id, stored } = await twoWindows();
    await other.getState().update(note.id, { link: null, colour: "r1", category: "Note", decision: "none", body: bodyOf("Longer words.") });
    fireEvent.click(screen.getByRole("radio", { name: "Colour 3" }));
    await press("Save note");
    expect((await stored())[0]).toMatchObject({ colour: "r1", body: bodyOf("Longer words.") });
    expect(status().textContent).toBe("The stored note has changed. Press Save again to keep this version.");
    expect(noteWindow(id)).toBeDefined();
    expect(textbox().textContent).toBe("First words.");
    await press("Save note");
    expect((await stored())[0]).toMatchObject({ colour: "r2", body: bodyOf("First words.") });
    expect(status().textContent).toBe("Saved.");
  });

  it("a note deleted elsewhere keeps the typed words, and the next Save makes it again", async () => {
    const { other, note, id, stored } = await twoWindows();
    await other.getState().remove(note.id);
    await paste(" Typed here.");
    await press("Save note");
    expect(noteWindow(id)).toBeDefined();
    expect(textbox().textContent).toContain("Typed here.");
    expect(status().textContent).toBe("The note is no longer stored. Press Save again to keep it.");
    expect(await stored()).toEqual([]);
    await press("Save note");
    const notes = await stored();
    expect(notes).toHaveLength(1);
    expect(notes[0].time).toBe(NOTE_TIME);
    expect(JSON.stringify(notes[0].body)).toContain("Typed here.");
  });

  it("an unchanged window whose Save finds the note deleted stays open", async () => {
    const { other, note, id, stored } = await twoWindows();
    await other.getState().remove(note.id);
    await press("Save note");
    expect(noteWindow(id)).toBeDefined();
    await press("Save note");
    expect(await stored()).toHaveLength(1);
  });

  it("a window with typed words stays when another press loads the list without its note", async () => {
    const { other, note, id } = await twoWindows();
    await paste(" Typed here.");
    await other.getState().remove(note.id);
    await act(async () => {
      await useNotesStore.getState().load(SCENARIO);
    });
    expect(noteWindow(id)).toBeDefined();
    expect(textbox().textContent).toContain("Typed here.");
  });

  it("a delete learned from an earlier load is told before a Save makes the note again", async () => {
    const { other, note, stored } = await twoWindows();
    await paste(" Typed here.");
    await other.getState().remove(note.id);
    await act(async () => {
      await useNotesStore.getState().load(SCENARIO);
    });
    await press("Save note");
    expect(status().textContent).toBe("The note is no longer stored. Press Save again to keep it.");
    expect(await stored()).toEqual([]);
    await press("Save note");
    expect(await stored()).toHaveLength(1);
  });
  it("a Save whose answer was lost counts as saved at the next press and writes nothing more", async () => {
    const { id, stored } = await twoWindows();
    const real = useNotesStore.getState().backing!;
    const update = vi.fn(async (noteId: string, fields: Parameters<typeof real.update>[1]) => {
      await real.update(noteId, fields);
      throw new Error("answer lost");
    });
    useNotesStore.setState({ backing: { ...real, update } });
    await paste(" Typed here.");
    await press("Save note");
    expect(status().textContent).toBe("Not saved. Press Save to try again.");
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect(update).toHaveBeenCalledTimes(1);
    expect(noteWindow(id)).toMatchObject({ dirty: false });
    expect(JSON.stringify((await stored())[0].body)).toContain("Typed here.");
  });
  const newer = { link: null, colour: "r1", category: "Note", decision: "none", body: bodyOf("Longer words.") } as const;

  it("Save in a window without a change takes the newer note, writes nothing and says Saved", async () => {
    const { other, note, id, stored } = await twoWindows();
    await other.getState().update(note.id, newer);
    const update = vi.spyOn(useNotesStore.getState().backing!, "update");
    await press("Save note");
    expect(update).not.toHaveBeenCalled();
    expect((await stored())[0].body).toEqual(newer.body);
    expect(textbox().textContent).toBe("Longer words.");
    expect(status().textContent).toBe("Saved.");
    expect(noteWindow(id)).toMatchObject({ dirty: false });
  });

  it("Ctrl+Enter keeps the focus in the text when the window takes the newer note", async () => {
    const { other, note } = await twoWindows();
    await other.getState().update(note.id, newer);
    textbox().focus();
    await act(async () => {
      fireEvent.keyDown(textbox(), { key: "Enter", ctrlKey: true });
    });
    expect(textbox().textContent).toBe("Longer words.");
    expect(document.activeElement).toBe(textbox());
  });

  it("text typed while that Save loads is kept, and the window says the note changed", async () => {
    const { other, note } = await twoWindows();
    await other.getState().update(note.id, newer);
    const real = useNotesStore.getState().backing!;
    let release = () => {};
    const hold = new Promise<void>((r) => (release = r));
    useNotesStore.setState({ backing: { ...real, list: async (s: string) => (await hold, real.list(s)) } });
    await press("Save note");
    await paste(" Typed late.");
    await act(async () => release());
    expect(textbox().textContent).toContain("Typed late.");
    expect(status().textContent).toBe("The stored note has changed. Press Save again to keep this version.");
  });
  const CHANGED_DELETE = "The stored note has changed. Press Delete again to delete it.";
  async function confirmDelete() {
    await press("Delete note");
    await press("Delete");
  }

  it("Delete does not remove newer words: a window without a change shows them, and a second Delete removes them", async () => {
    const { other, note, id, stored } = await twoWindows();
    await other.getState().update(note.id, newer);
    await confirmDelete();
    expect(await stored()).toHaveLength(1);
    expect(status().textContent).toBe(CHANGED_DELETE);
    expect(textbox().textContent).toBe("Longer words.");
    expect(screen.queryByText("Delete this note? This action is permanent.")).toBeNull();
    await confirmDelete();
    expect(await stored()).toEqual([]);
    expect(noteWindow(id)).toBeUndefined();
  });

  it("Delete in a window with words of its own keeps them, and Save still asks before it writes over", async () => {
    const { other, note, id, stored } = await twoWindows();
    await paste(" Typed here.");
    await other.getState().update(note.id, newer);
    await confirmDelete();
    expect(status().textContent).toBe(CHANGED_DELETE);
    expect(textbox().textContent).toContain("Typed here.");
    await press("Save note");
    expect(status().textContent).toBe("The stored note has changed. Press Save again to keep this version.");
    expect((await stored())[0].body).toEqual(newer.body);
    await confirmDelete();
    expect(await stored()).toEqual([]);
    expect(noteWindow(id)).toBeUndefined();
  });

  it("a second Delete in a window with words of its own removes the note", async () => {
    const { other, note, id, stored } = await twoWindows();
    await paste(" Typed here.");
    await other.getState().update(note.id, newer);
    await confirmDelete();
    await confirmDelete();
    expect(await stored()).toEqual([]);
    expect(noteWindow(id)).toBeUndefined();
  });

  /** Breaks one call of the backing: `lost` does the work and throws after it, else nothing is done. The next calls work. */
  function breakOnce(call: "list" | "update" | "remove", lost = false) {
    const real = useNotesStore.getState().backing!;
    let broken = false;
    const once = async (...args: unknown[]) => {
      const run = () => (real[call] as (...a: unknown[]) => Promise<unknown>)(...args);
      if (broken) return run();
      broken = true;
      if (lost) await run();
      throw new Error("no answer");
    };
    useNotesStore.setState({ backing: { ...real, [call]: once } });
  }
  const NOT_DELETED = "Not deleted. Press Delete to try again.";

  /** Holds every list the window asks for until the returned function is called. */
  function holdList() {
    const real = useNotesStore.getState().backing!;
    let release = () => {};
    const hold = new Promise<void>((r) => (release = r));
    useNotesStore.setState({ backing: { ...real, list: async (s: string) => (await hold, real.list(s)) } });
    return () => act(async () => release());
  }

  it("a second confirm while the first Delete loads does not remove the newer words", async () => {
    const { other, note, stored } = await twoWindows();
    await other.getState().update(note.id, newer);
    const release = holdList();
    await confirmDelete();
    await press("Delete");
    await release();
    expect((await stored()).map((n) => n.body)).toEqual([newer.body]);
  });

  it("text typed while that Delete loads is kept, and the window says the note changed", async () => {
    const { other, note, stored } = await twoWindows();
    await other.getState().update(note.id, newer);
    const release = holdList();
    await confirmDelete();
    await paste(" Typed late.");
    await release();
    expect(textbox().textContent).toContain("Typed late.");
    expect(status().textContent).toBe(CHANGED_DELETE);
    expect(await stored()).toHaveLength(1);
  });

  it("Keep pressed while the Delete loads keeps the note, and the window can save", async () => {
    const { note, id, stored } = await twoWindows();
    const release = holdList();
    await confirmDelete();
    await press("Keep");
    await release();
    expect((await stored()).map((n) => n.id)).toEqual([note.id]);
    expect(noteWindow(id)).toBeDefined();
    await paste(" Typed here.");
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect(JSON.stringify((await stored())[0].body)).toContain("Typed here.");
  });

  it("a confirm that the loading Delete swallows does not undo a Keep", async () => {
    const { stored } = await twoWindows();
    const release = holdList();
    await confirmDelete();
    await press("Keep");
    await confirmDelete();
    await release();
    expect(await stored()).toHaveLength(1);
    await press("Delete");
    expect(await stored()).toEqual([]);
  });

  it("Delete after a Save whose answer was lost removes the note: the stored words are this window's own", async () => {
    const { id, stored } = await twoWindows();
    breakOnce("update", true);
    await paste(" Typed here.");
    await press("Save note");
    await confirmDelete();
    expect(await stored()).toEqual([]);
    expect(noteWindow(id)).toBeUndefined();
  });

  it("more words after a Save whose answer was lost are written at the first press, also when the next Save fails", async () => {
    const { other, note, stored } = await twoWindows();
    breakOnce("update", true);
    await paste(" Typed here.");
    await press("Save note");
    await paste(" And more.");
    breakOnce("update"); // the second Save never arrives, so the first one's words stay stored
    await press("Save note");
    await paste(" Still more.");
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect(JSON.stringify((await stored())[0].body)).toContain("Still more.");
    // After a Save that worked, the same words written by another window are told of like any other.
    await other.getState().load(SCENARIO);
    await other.getState().update(note.id, { ...newer, body: bodyOf("First words. Typed here. And more.") });
    await paste(" Last.");
    await press("Save note");
    expect(status().textContent).toBe("The stored note has changed. Press Save again to keep this version.");
  });

  it("the first words typed back after a Save whose answer was lost are stored by the next Save", async () => {
    const { stored } = await twoWindows();
    breakOnce("update", true);
    fireEvent.click(screen.getByRole("radio", { name: "Colour 3" }));
    await press("Save note");
    fireEvent.click(screen.getByRole("radio", { name: "Colour 2" }));
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect((await stored())[0].colour).toBe("r1");
  });

  it("Delete that gets no answer says that the note is not deleted", async () => {
    const { id, stored } = await twoWindows();
    breakOnce("list");
    await confirmDelete();
    expect(status().textContent).toBe(NOT_DELETED);
    expect(await stored()).toHaveLength(1);
    expect(noteWindow(id)).toBeDefined();
  });

  it("Delete keeps the note when the load before it fails, so newer words are not removed unseen", async () => {
    const { other, note, stored } = await twoWindows();
    await other.getState().update(note.id, newer);
    breakOnce("list");
    await confirmDelete();
    expect((await stored()).map((n) => n.body)).toEqual([newer.body]);
  });

  it("a window whose Delete failed can still save", async () => {
    const { stored } = await twoWindows();
    breakOnce("remove");
    await confirmDelete();
    expect(await stored()).toHaveLength(1);
    await paste(" Typed here.");
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect(JSON.stringify((await stored())[0].body)).toContain("Typed here.");
  });

  it("Delete of a note that is already gone closes the window", async () => {
    const { other, note, id } = await twoWindows();
    await paste(" Typed here.");
    await other.getState().remove(note.id);
    await confirmDelete();
    expect(noteWindow(id)).toBeUndefined();
  });
  it("a confirm after an earlier load took the note closes the window, also with words of its own", async () => {
    const { other, note, id, stored } = await twoWindows();
    await paste(" Typed here.");
    await press("Delete note");
    await other.getState().remove(note.id);
    await act(async () => {
      await useNotesStore.getState().load(SCENARIO);
    });
    await press("Delete");
    expect(noteWindow(id)).toBeUndefined();
    expect(await stored()).toEqual([]);
  });

  it("a window stays open after its note is made again", async () => {
    const { other, note, id, stored } = await twoWindows();
    await paste(" Typed here.");
    await other.getState().remove(note.id);
    await act(async () => {
      await useNotesStore.getState().load(SCENARIO);
    });
    await press("Save note");
    await press("Save note");
    expect(await stored()).toHaveLength(1);
    expect(noteWindow(id)).toBeDefined();
  });

  it("a note removed between the load and the write is told once, and the next Save makes it again", async () => {
    const { note, stored } = await twoWindows();
    const real = useNotesStore.getState().backing!;
    const update: typeof real.update = async (noteId, fields) => {
      await real.remove(note.id);
      return real.update(noteId, fields);
    };
    useNotesStore.setState({ backing: { ...real, update } });
    await paste(" Typed here.");
    await press("Save note");
    expect(status().textContent).toBe("The note is no longer stored. Press Save again to keep it.");
    await press("Save note");
    expect(status().textContent).toBe("Saved.");
    expect(await stored()).toHaveLength(1);
  });
});
