/**
 * A note written in the record's window: every way to leave it, and every way its words could be
 * lost. Drawn by the window layer, as in the app. The test environment does not move the focus as a
 * browser does, so each leave is a focus moved by hand; the browser probe shows the real presses.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type maplibregl from "maplibre-gl";
import { EditorView } from "prosemirror-view";
import { PivotWindowsLayer } from "../pivot/PivotWindowsLayer";
import { ScenarioSwitcher } from "../ScenarioSwitcher";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { usePathSession } from "../paths/path-session";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD, SCENARIO, fakeBacking, fakeClipboard } from "../notes/test-support";
import { bodyOf, makeNote } from "../../lib/notes/test-fixtures";
import { noteLabel } from "../../lib/notes/body";
import { writeAbout, openSavedNote } from "../notes/open-note";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import { STATUS, CLOSE, DELETE, HINT } from "../../lib/tooltip-words/notes";
import { useMarksStore, openRecordWindow } from "../../store/marks";
import { useNotesStore, type NotesBacking } from "../../store/notes";
import { useNavigation } from "../../store/navigation";
import { usePivotStore, type NoteWindowState, type RecordWindowState } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { useSelection } from "../../store/selection";
import type { Note } from "../../lib/notes/types";
import type { PivotContext } from "../../lib/matches";
import { popoutOpened } from "../../lib/window-focus";

const REC = { kind: "stop", id: "rec-1" };
const lookup = lookupFromContext(CONTEXT);
const A = `note-${"a".repeat(32)}`;
const B = `note-${"b".repeat(32)}`;
const saved = (id = A, words = "First words.", seq = 1): Note => makeNote({ id, time: NOTE_TIME, link: REC, body: bodyOf(words), seq });

let backing: ReturnType<typeof fakeBacking>;
let outside: HTMLButtonElement;
let centre = { lng: -95.37, lat: 29.76 };
let moved: (() => void)[] = [];
let canvas: HTMLCanvasElement;
const MAP = {
  project: () => ({ x: 300, y: 300 }),
  getCenter: () => centre,
  getCanvas: () => canvas,
  on: (name: string, fn: () => void) => void (name === "move" && moved.push(fn)),
  off: () => {},
} as unknown as maplibregl.Map;

const windows = () => usePivotStore.getState().windows;
const noteRow = () => windows().find((w): w is NoteWindowState => w.kind === "note");
const card = () => windows().find((w): w is RecordWindowState => w.kind === "record");
const box = () => screen.queryByRole("textbox", { name: "Note text" });
const field = () => box() as HTMLElement;
const frame = () => document.querySelector<HTMLElement>("[data-window-frame]");
const stored = () => [...backing.rows.values()];
const text = (n: Note) => noteLabel(n);
const body = (n: Note) => JSON.stringify(n.body);
const toolbar = () => screen.queryByRole("radiogroup", { name: "Colour" });
const says = () => document.querySelector("[data-note-status]")?.textContent ?? "";

const tick = () => act(async () => void (await new Promise((r) => setTimeout(r, 15))));
const paste = async (words: string) => {
  await act(async () => void fireEvent.paste(field(), { clipboardData: fakeClipboard(words) }));
};
const press = async (el: HTMLElement) => {
  await act(async () => void fireEvent.click(el));
  await tick();
};
/** Leave the card as a press on the map or on another control does: the focus goes there. */
const leave = async (to: HTMLElement = outside) => {
  await act(async () => to.focus());
  await tick();
};

/** The pointer goes down on the map: the canvas takes the focus, as in a browser, unless the press is held back. */
const downOnMap = async () => {
  await act(async () => {
    fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10 });
    if (fireEvent.mouseDown(canvas, { clientX: 10, clientY: 10 })) canvas.focus();
  });
  await tick();
};
const upOnMap = async (x: number) => {
  await act(async () => {
    fireEvent.pointerUp(window, { clientX: x, clientY: 10 });
    fireEvent.mouseUp(window, { clientX: x, clientY: 10 });
  });
  await tick();
};
/** Take every word out of the field, by the keys. */
const empty = async () => {
  await act(async () => {
    field().focus();
    fireEvent.keyDown(field(), { key: "a", ctrlKey: true, keyCode: 65 });
    fireEvent.keyDown(field(), { key: "Backspace", keyCode: 8 });
  });
};

async function start(notes: Note[] = []) {
  for (const n of notes) backing.rows.set(n.id, n);
  await act(async () => void (await useNotesStore.getState().load(SCENARIO)));
}
const layer = (map: maplibregl.Map | null = MAP) => <PivotWindowsLayer map={map} context={CONTEXT} />;
/** The card with a new note in it and the cursor in its words. */
async function writing(words?: string) {
  const view = render(layer());
  await act(async () => writeAbout(REC, lookup, { opener: outside }));
  await tick();
  if (words) await paste(words);
  return view;
}
/** The card with the stored note opened for editing, as a press on its words does. */
async function editing(words?: string, notes: Note[] = [saved()]) {
  await start(notes);
  const view = render(layer());
  await act(async () => void openRecordWindow(REC, lookup));
  await act(async () => void usePivotStore.getState().openNote({ noteId: notes[0].id }, undefined, card()!.id));
  await tick();
  if (words) await paste(words);
  return view;
}
const gate = () => {
  let open = () => {};
  const held = new Promise<void>((r) => (open = r));
  return { held, open: async () => (await act(async () => open()), await tick()) };
};
const set = (b: Partial<NotesBacking>) => useNotesStore.setState({ backing: { ...backing, ...b } });
const down = { create: async (): Promise<Note> => { throw new Error("down"); }, update: async (): Promise<Note> => { throw new Error("down"); } };

beforeEach(async () => {
  resetNotesTransport();
  startNotesTransport(true);
  usePivotStore.setState({ windows: [], nextZ: 20 });
  usePlayhead.setState({ playhead: NOTE_TIME, isPlaying: false });
  useMarksStore.getState().clear();
  await useMarksStore.getState().load(SCENARIO);
  backing = fakeBacking();
  useNotesStore.setState({ backing, scenario: SCENARIO, notes: [], customCategories: [], error: null });
  outside = document.body.appendChild(document.createElement("button"));
  canvas = document.body.appendChild(document.createElement("canvas"));
  canvas.tabIndex = 0;
  centre = { lng: -95.37, lat: 29.76 };
  moved = [];
});
afterEach(() => {
  outside.remove();
  canvas.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a note written in the card", () => {
  it("is drawn inside the record's window, with no frame of its own", async () => {
    await writing();
    expect(document.querySelectorAll("[data-window-frame]")).toHaveLength(1);
    expect(frame()!.contains(field())).toBe(true);
    expect(document.activeElement).toBe(field());
    expect(screen.queryByRole("button", { name: "Save note" })).toBeNull();
    expect(screen.queryByText("Do not type card data.")).toBeNull();
    expect(screen.queryByText(/^Linked record/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Write a note on this record." })).toBeNull();
    expect(toolbar()).not.toBeNull();
  });

  it("the field's tooltip is the two hint lines, beside the card so that it does not lie over the buttons", async () => {
    await writing();
    const host = document.querySelector("[data-card-field]") as HTMLElement;
    expect(host.getAttribute("data-tip")).toBe(HINT.lines.join("\n"));
    expect(host.getAttribute("data-tip-beside")).toBe("right");
    // A screen reader hears them on the field itself: the wrapper has no role, and is not read.
    expect(field().getAttribute("aria-description")).toBe("Do not type card data. The editor refuses card numbers only.");
    expect(host.hasAttribute("aria-description")).toBe(false);
  });

  it("the format buttons are one Tab stop, with the arrow keys, Home and End along them", async () => {
    await writing("Words.");
    const buttons = [...screen.getByRole("toolbar").querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const stop = () => buttons.findIndex((b) => b.tabIndex === 0);
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    for (const [key, at] of [["ArrowRight", 1], ["End", buttons.length - 1], ["ArrowRight", 0], ["ArrowLeft", buttons.length - 1], ["Home", 0]] as const) {
      await act(async () => void fireEvent.keyDown(buttons[stop()], { key }));
      expect([key, stop()]).toEqual([key, at]);
      expect(document.activeElement).toBe(buttons[at]);
    }
  });

  it("W1: leaving stores the words once, keeps them in their field, puts the tools away and leaves the focus", async () => {
    await writing("Ask for the receipt.");
    expect(says()).toBe("");
    const before = field();
    await leave();
    expect(stored()).toHaveLength(1);
    expect(backing.calls.filter((c) => c === "create")).toHaveLength(1);
    expect(field()).toBe(before);
    expect(field().textContent).toBe("Ask for the receipt.");
    expect(toolbar()).toBeNull();
    expect(says()).toBe(STATUS.saved);
    expect(document.activeElement).toBe(outside);
    expect(screen.getByRole("button", { name: "Write a note on this record." })).toBeInTheDocument();
  });

  it("W1: a press on the card's header is not leaving", async () => {
    await writing("Words.");
    await leave(frame()!);
    expect(stored()).toHaveLength(0);
    expect(toolbar()).not.toBeNull();
  });

  it("a number like a card's is told of when the card is left, not when a press in the card begins, which would move the foot", async () => {
    const focus = vi.spyOn(EditorView.prototype, "focus");
    await writing();
    // Letter by letter: a paste of such a number is refused at once, and the sentence stands from then on.
    const view = focus.mock.instances[0] as unknown as EditorView;
    await act(async () => [..."4111 1111 1111 1111"].forEach((ch) => view.dispatch(view.state.tr.insertText(ch))));
    expect(field().textContent).toBe("4111 1111 1111 1111");
    await leave(screen.getByRole("button", { name: "All fields" }));
    expect(says()).toBe("");
    await leave();
    expect(says()).toBe(STATUS.card);
    expect(stored()).toHaveLength(0);
  });

  it("W2: a drag of the globe leaves the cursor in the words from its start to its end; a press without a drag takes it", async () => {
    await writing("Half of a sentence");
    await downOnMap();
    expect(document.activeElement).toBe(field());
    await upOnMap(60);
    expect(document.activeElement).toBe(field());
    expect(stored()).toHaveLength(0);
    await paste(" and the rest.");
    await downOnMap();
    await upOnMap(12);
    expect(document.activeElement).toBe(canvas);
    expect(stored()).toHaveLength(1);
    expect(body(stored()[0])).toContain("and the rest.");
  });

  it("W2: a drag closes no field that has no words yet, and asks nothing about a stored note whose words are out", async () => {
    await writing();
    await downOnMap();
    expect(box()).not.toBeNull();
    await upOnMap(60);
    await act(async () => screen.getByRole("radio", { name: "Colour 3" }).focus());
    await downOnMap();
    expect(box()).not.toBeNull();
    await upOnMap(60);
    await paste("Old words.");
    await leave();
    await empty();
    await downOnMap();
    expect(screen.queryByRole("group", { name: DELETE.ask })).toBeNull();
    await upOnMap(60);
    await paste("New words.");
    await leave();
    expect(stored().map(text)).toEqual(["New words."]);
  });

  it("W3: after a save the words take the cursor again, and more goes into the same note", async () => {
    await writing("One.");
    await leave();
    await act(async () => field().focus());
    expect(toolbar()).not.toBeNull();
    await paste(" Two.");
    await leave();
    expect(stored()).toHaveLength(1);
    expect(body(stored()[0])).toContain("Two.");
    expect(backing.calls.filter((c) => c === "create")).toHaveLength(1);
  });

  it("W4: another record's card stores the words once and the card then goes", async () => {
    await writing("Keep these.");
    const id = card()!.id;
    await act(async () => void usePivotStore.getState().openRecord({ kind: "stop", id: "rec-2" }, { lngLat: null, pinned: false }));
    await tick();
    expect(stored()).toHaveLength(1);
    expect(windows().some((w) => w.id === id)).toBe(false);
    expect(noteRow()).toBeUndefined();
  });

  it("W4: a refused save keeps the card, unfolded, with the sentence and the question; Discard lets it go", async () => {
    await writing("Keep these.");
    const { id } = card()!;
    set(down);
    await act(async () => usePivotStore.getState().toggleCollapsed(id));
    await act(async () => void usePivotStore.getState().openRecord({ kind: "stop", id: "rec-2" }, { lngLat: null, pinned: false }));
    await tick();
    expect(card()).toMatchObject({ collapsed: false, leaving: true });
    expect(field().textContent).toBe("Keep these.");
    expect(says()).toBe(STATUS.noAnswer);
    // The question has a Save of its own: no second one stands over it.
    expect(screen.queryByRole("button", { name: "Save note" })).toBeNull();
    const ask = screen.getByRole("group", { name: CLOSE.ask });
    await press(within(ask).getByRole("button", { name: CLOSE.discard }));
    expect(windows().some((w) => w.id === id)).toBe(false);
    expect(stored()).toHaveLength(0);
  });

  it.each(["Cancel", "a press in the card"])("W4: %s keeps a card whose save was refused", async (how) => {
    await writing("Keep these.");
    set(down);
    await act(async () => void usePivotStore.getState().openRecord({ kind: "stop", id: "rec-2" }, { lngLat: null, pinned: false }));
    await tick();
    const ask = screen.getByRole("group", { name: CLOSE.ask });
    // A press on the question's own buttons does not count as a press on the card.
    await act(async () => void fireEvent.pointerDown(within(ask).getByRole("button", { name: CLOSE.discard })));
    expect(card()!.leaving).toBe(true);
    if (how === "Cancel") await press(within(ask).getByRole("button", { name: CLOSE.cancel }));
    else await act(async () => void fireEvent.pointerDown(field()));
    expect(card()!.leaving).toBeFalsy();
  });

  it("W5: the close control stores the words and gives the focus back to the control that opened the card", async () => {
    await writing("Keep these.");
    await press(screen.getByRole("button", { name: "Close window" }));
    expect(stored()).toHaveLength(1);
    expect(windows()).toHaveLength(0);
    expect(document.activeElement).toBe(outside);
  });

  it("W5: the close control with a refused save keeps the card and takes the focus to the question; Discard gives it back to the opener", async () => {
    await writing("Keep these.");
    set(down);
    await press(screen.getByRole("button", { name: "Close window" }));
    expect(card()!.leaving).toBe(true);
    const ask = screen.getByRole("group", { name: CLOSE.ask });
    expect(document.activeElement).toBe(within(ask).getByRole("button", { name: CLOSE.save }));
    await press(within(ask).getByRole("button", { name: CLOSE.discard }));
    expect(card()).toBeUndefined();
    expect(document.activeElement).toBe(outside);
  });

  it("W5: a second close after a refused one asks again, stores, and gives the focus back to the opener", async () => {
    await writing("Keep these.");
    set(down);
    await press(screen.getByRole("button", { name: "Close window" }));
    set({});
    // By the keys, so that no pointer goes down on the card between the two.
    const close = screen.getByRole("button", { name: "Close window" });
    await act(async () => close.focus());
    await press(close);
    expect(stored()).toHaveLength(1);
    expect(card()).toBeUndefined();
    expect(document.activeElement).toBe(outside);
  });

  it("W5: a press in the card after a refused close takes the question away, and the field outlives the next good save", async () => {
    await writing("Keep these.");
    set(down);
    await press(screen.getByRole("button", { name: "Close window" }));
    await act(async () => void fireEvent.pointerDown(frame()!));
    // The question stays until the press ends: its going would move the card's foot from under the pointer.
    expect(screen.getByRole("group", { name: CLOSE.ask })).toBeInTheDocument();
    await press(frame()!);
    expect(screen.queryByRole("group", { name: CLOSE.ask })).toBeNull();
    expect(says()).toBe(STATUS.noAnswer);
    set({});
    await act(async () => field().focus());
    await paste(" Mended.");
    await leave();
    expect(stored()).toHaveLength(1);
    expect(field().textContent).toContain("Mended.");
  });

  it("after a refusal the Save button of a new note stores it and keeps its field", async () => {
    await writing("Keep these.");
    set(down);
    await leave();
    set({});
    await press(screen.getByRole("button", { name: "Save note" }));
    expect(stored()).toHaveLength(1);
    expect(field().textContent).toBe("Keep these.");
  });

  it("W6: Ctrl Enter stores, gives the focus to the card's frame and leaves the field as it is", async () => {
    await writing("Now.");
    await act(async () => void fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true }));
    await tick();
    expect(stored()).toHaveLength(1);
    expect(document.activeElement).toBe(frame());
    expect(field().textContent).toBe("Now.");
    expect(toolbar()).not.toBeNull();
    expect(windows()).toHaveLength(2);
  });

  it("W7: when the browser's window loses the focus the words are stored, and the tools and the cursor stay", async () => {
    await writing("Away.");
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    await act(async () => void fireEvent.focusOut(field()));
    await tick();
    expect(stored()).toHaveLength(1);
    expect(toolbar()).not.toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it("W8: behind the globe the card stays while he writes, goes with its dot when left, and comes back without taking the focus", async () => {
    const view = await writing("Far side.");
    const turn = async (lng: number) => {
      centre = { lng, lat: 0 };
      await act(async () => moved.forEach((fn) => fn()));
    };
    await turn(84.63);
    expect(field()).not.toBeNull();
    expect(view.container.querySelector("line")).toBeNull();
    await leave();
    expect(stored()).toHaveLength(1);
    expect(box()).toBeNull();
    await turn(-95.37);
    expect(screen.getByText("Far side.")).toBeInTheDocument();
    expect(document.activeElement).toBe(outside);
  });

  it("W8: he drags the globe until the dot is behind it, writes on, and one note holds it all", async () => {
    await writing("Far side.");
    const turn = async (lng: number) => {
      centre = { lng, lat: 0 };
      await act(async () => moved.forEach((fn) => fn()));
    };
    await downOnMap();
    await turn(84.63);
    await upOnMap(60);
    expect(document.activeElement).toBe(field());
    await paste(" More.");
    await downOnMap();
    await turn(-95.37);
    await upOnMap(60);
    await leave();
    expect(stored().map(text)).toEqual(["Far side. More."]);
  });

  it("W8: a card with refused words stays behind the globe, also when it was left", async () => {
    await writing("Refused.");
    set(down);
    await leave();
    centre = { lng: 84.63, lat: 0 };
    await act(async () => moved.forEach((fn) => fn()));
    expect(field().textContent).toBe("Refused.");
  });

  it("W9: when the map stops while he writes, the card stays at the place it had", async () => {
    const view = await writing("Still here.");
    const at = [frame()!.style.left, frame()!.style.top];
    view.rerender(layer(null));
    expect(field().textContent).toBe("Still here.");
    expect([frame()!.style.left, frame()!.style.top]).toEqual(at);
  });

  it("W10: words typed while a save runs are stored too, into the same note", async () => {
    const g = gate();
    await writing("First.");
    set({ create: async (d) => (await g.held, backing.create(d)) });
    await leave();
    await act(async () => field().focus());
    await paste(" Later.");
    await leave();
    await g.open();
    expect(stored()).toHaveLength(1);
    expect(body(stored()[0])).toContain("Later.");
  });

  it("W11: a lost answer keeps the words with Save, and the next Save writes one note", async () => {
    await editing(" More.");
    let lost = true;
    set({
      update: async (id, f) => {
        const n = await backing.update(id, f);
        if (lost) throw new Error("no answer");
        return n;
      },
    });
    await leave();
    expect(says()).toBe(STATUS.noAnswer);
    expect(field().textContent).toContain("More.");
    lost = false;
    await press(screen.getByRole("button", { name: "Save note" }));
    expect(stored()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Save note" })).toBeNull();
    expect(says()).toBe(STATUS.saved);
  });

  it.each([
    ["changed", STATUS.changed, (): void => void backing.rows.set(A, saved(A, "Other words."))],
    ["removed", STATUS.deleted, (): void => void backing.rows.delete(A)],
  ])("W12: a note %s somewhere else says so, with Save", async (_, sentence, meddle) => {
    await editing(" Mine.");
    meddle();
    await leave();
    expect(says()).toBe(sentence);
    expect(field().textContent).toContain("Mine.");
    await press(screen.getByRole("button", { name: "Save note" }));
    expect(stored()).toHaveLength(1);
    expect(body(stored()[0])).toContain("Mine.");
  });

  it("W13: a stored note with its words taken out is not stored empty; leaving asks, and Keep puts them back", async () => {
    await editing();
    await empty();
    expect(field().textContent).toBe("");
    await leave();
    expect(backing.calls).not.toContain("update");
    const ask = screen.getByRole("group", { name: DELETE.ask });
    await press(within(ask).getByRole("button", { name: DELETE.keep }));
    expect(field().textContent).toBe(text(saved()));
    expect(stored()).toHaveLength(1);
  });

  it("W13: words typed over the question take it away, so that no Delete stands over them", async () => {
    await editing();
    await empty();
    await leave();
    expect(screen.getByRole("group", { name: DELETE.ask })).toBeInTheDocument();
    await act(async () => field().focus());
    await paste("New words.");
    expect(screen.queryByRole("group", { name: DELETE.ask })).toBeNull();
    await leave();
    expect(stored().map(text)).toEqual(["New words."]);
  });

  it("a question's button that takes the focus brings no tools back, which would move it from under the pointer", async () => {
    await editing();
    await empty();
    await leave();
    await act(async () => void within(screen.getByRole("group", { name: DELETE.ask })).getByRole("button", { name: DELETE.keep }).focus());
    expect(toolbar()).toBeNull();
  });

  it("W13: Delete removes it", async () => {
    await editing();
    await empty();
    await leave();
    await press(within(screen.getByRole("group", { name: DELETE.ask })).getByRole("button", { name: DELETE.confirm }));
    expect(stored()).toHaveLength(0);
    expect(card()).toBeDefined();
    expect(noteRow()).toBeUndefined();
  });

  it.each(["nothing", "a colour"])("W14: a new note with %s but no words stores nothing and its field closes", async (what) => {
    await writing();
    if (what === "a colour") await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Colour 3" })));
    await leave();
    expect(backing.calls).not.toContain("create");
    expect(box()).toBeNull();
    expect(noteRow()).toBeUndefined();
  });

  it("W15: Edit note for a note open in its own window raises that window and gives it the focus", async () => {
    await start([saved()]);
    render(layer());
    await act(async () => void usePivotStore.getState().openNote({ noteId: A }, { x: 10, y: 10 }));
    await act(async () => void openRecordWindow(REC, lookup));
    await leave();
    await press(screen.getByRole("button", { name: "Edit note" }));
    expect(windows().filter((w) => w.kind === "note")).toHaveLength(1);
    expect(noteRow()!.inside).toBeUndefined();
    const own = screen.getByRole("dialog", { name: /^Note, / });
    expect(document.activeElement).toBe(own);
  });

  it("W15: opening a note that is open in a card raises and unfolds the card, with the cursor in the words", async () => {
    await editing();
    await leave();
    await act(async () => usePivotStore.getState().toggleCollapsed(card()!.id));
    await act(async () => openSavedNote(saved(), lookup));
    await tick();
    expect(card()!.collapsed).toBe(false);
    expect(document.activeElement).toBe(field());
    expect(document.querySelectorAll("[data-window-frame]")).toHaveLength(1);
  });

  const two = () => [saved(), saved(B, "Second note.", 2)];
  /** Ask for the second note, as a press on its row does: the focus stays in the card. */
  const askSecond = async () => {
    await act(async () => void usePivotStore.getState().openNote({ noteId: B }, undefined, card()!.id));
    await tick();
  };

  it("W16: another note of the card opens after the first is stored", async () => {
    await editing(" Added.", two());
    await askSecond();
    expect(backing.rows.get(A)!.body).not.toEqual(saved().body);
    expect(noteRow()!.noteId).toBe(B);
    expect(field().textContent).toBe("Second note.");
    expect(document.activeElement).toBe(field());
  });

  it("W16: a refusal keeps the first and says so, and the second opens only after Discard", async () => {
    await editing(" Added.", two());
    set(down);
    await askSecond();
    expect(noteRow()!.noteId).toBe(A);
    expect(says()).toBe(STATUS.noAnswer);
    await press(within(screen.getByRole("group", { name: CLOSE.ask })).getByRole("button", { name: CLOSE.discard }));
    expect(noteRow()!.noteId).toBe(B);
    expect(card()).toBeDefined();
  });

  it("W16: a note that waited opens without the cursor when he has gone elsewhere meanwhile", async () => {
    await editing(" Added.", two());
    set(down);
    await askSecond();
    set({});
    await leave();
    expect(noteRow()!.noteId).toBe(B);
    expect(document.activeElement).toBe(outside);
  });

  it("W17: a card raised by a press, or drawn again, takes no focus by itself", async () => {
    const view = await writing("Mine.");
    await leave();
    await act(async () => usePivotStore.getState().bringToFront(card()!.id));
    expect(document.activeElement).toBe(outside);
    view.rerender(layer(null));
    view.rerender(layer());
    await tick();
    expect(document.activeElement).toBe(outside);
  });

  it("W18: another story is picked: the words are stored before the page loads again", async () => {
    const list = [{ id: SCENARIO, label: "One" }, { id: "other", label: "Two" }];
    vi.stubGlobal("fetch", async (url: string) => ({ ok: true, status: 200, json: async () => (url === "/api/scenarios" ? list : url === "/api/scenario" ? list[0] : list[1]) }));
    const atReload: string[][] = [];
    render(<ScenarioSwitcher reload={() => void atReload.push(stored().map(text))} />);
    await writing("Before the story changes.");
    const menu = screen.getByRole("button", { name: /^Scenario:/ });
    await act(async () => menu.focus());
    await press(menu);
    await press(screen.getByRole("option", { name: /Two/ }));
    expect(atReload).toEqual([["Before the story changes."]]);
  });

  it("a control that is disabled while its press is answered drops the focus: that is not leaving", async () => {
    await writing("Words.");
    const fail = screen.getByRole<HTMLButtonElement>("button", { name: "Fail" });
    await act(async () => fail.focus());
    await act(async () => {
      fail.disabled = true;
      fail.blur();
    });
    await tick();
    expect(document.activeElement).toBe(frame());
    expect(toolbar()).not.toBeNull();
    expect(stored()).toHaveLength(0);
  });

  it("a control of the card that goes away with the focus on it is not leaving", async () => {
    await writing("Words.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add a category." })));
    const cancel = screen.getByRole("button", { name: "Cancel" });
    await act(async () => cancel.focus());
    await press(cancel);
    expect(toolbar()).not.toBeNull();
    expect(stored()).toHaveLength(0);
    expect(document.activeElement).toBe(frame());
  });
});

describe("the card's foot", () => {
  const at = (id: string, lng: number, name: string) => ({ ...RECORD, id, coords: { lat: 29.76, lng }, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: name } });
  const THREE = { ...CONTEXT, entities: [RECORD, at("rec-2", -95.4, "Pump"), at("rec-3", -95.5, "Station")] };
  const find = lookupFromContext(THREE);
  const stop = (id: string) => ({ kind: "stop", id });
  const path = (id: string, name: string, ...stops: string[]) => ({ id: `path-${id.repeat(32)}`, scenario: SCENARIO, seq: 1, name, stops: stops.map(stop) });
  const navigate = vi.fn();
  const panTo = vi.fn();
  const was = useNavigation.getState();
  beforeEach(() => {
    navigate.mockReset();
    panTo.mockReset();
    useNavigation.setState({ navigate, panTo });
    usePathSession.setState({ shown: null, hidden: [], picked: null });
  });
  afterEach(() => useNavigation.setState({ navigate: was.navigate, panTo: was.panTo }));

  /** The card of one record of the three, opened from the control outside. */
  async function on(id: string) {
    const view = render(<PivotWindowsLayer map={MAP} context={THREE} />);
    await act(async () => popoutOpened(openRecordWindow(stop(id), find)!, outside));
    await tick();
    return view;
  }
  const where = () => document.querySelector<HTMLElement>("[data-card-stop]");
  const arrow = (name: "Previous stop" | "Next stop") => screen.getByRole("button", { name });
  const cards = () => windows().filter((w): w is RecordWindowState => w.kind === "record");

  it("says where the record stands in the path the list shows, else in the first that holds it", async () => {
    useMarksStore.setState({ paths: [path("a", "Short", "rec-2", "rec-3"), path("b", "Long", "rec-1", "rec-2", "rec-3")] });
    await on("rec-2");
    expect(where()!.textContent).toBe("Stop 1 of 2");
    expect(where()!.getAttribute("data-tip")).toBe("Your path, Short");
    // The arrows take the focus and the text does not: by keys the path's name is read on them.
    expect(arrow("Next stop").getAttribute("data-tip")).toBe("Go to the stop after this one.\nYour path, Short");
    await act(async () => usePathSession.setState({ shown: path("b", "Long").id }));
    expect(where()!.textContent).toBe("Stop 2 of 3");
    expect(where()!.getAttribute("data-tip")).toBe("Your path, Long");
  });

  it("says where the record stands in the path that was picked, over the one the list shows", async () => {
    useMarksStore.setState({ paths: [path("a", "Short", "rec-2", "rec-3"), path("b", "Long", "rec-1", "rec-2", "rec-3")] });
    usePathSession.setState({ picked: path("b", "Long").id });
    await on("rec-2");
    expect(where()!.textContent).toBe("Stop 2 of 3");
  });

  it("calls a path of the data by its name alone: only a path the investigator made is theirs", async () => {
    const seat = { ...path("c", "seat-7259", "rec-2", "rec-3"), id: "data:login:seat-7259", kind: "login", countries: [], miles: null };
    useDataPaths.setState({ paths: [seat], all: [seat] });
    useLayers.setState({ pathKinds: { login: true } });
    usePathSession.setState({ picked: seat.id });
    await on("rec-2");
    expect(where()!.getAttribute("data-tip")).toBe("seat-7259");
    expect(arrow("Next stop").getAttribute("data-tip")).toBe("Go to the stop after this one.\nseat-7259");
    act(() => useDataPaths.setState({ paths: [], all: [] }));
  });

  it("takes the first path that holds the record when the shown one does not", async () => {
    useMarksStore.setState({ paths: [path("a", "Short", "rec-2", "rec-3"), path("b", "Long", "rec-1", "rec-2")] });
    await on("rec-1");
    expect(where()!.textContent).toBe("Stop 1 of 2");
    expect(where()!.getAttribute("data-tip")).toBe("Your path, Long");
  });

  it("shows no stop for a record in no path, and still All fields", async () => {
    await on("rec-1");
    expect(where()).toBeNull();
    expect(screen.queryByRole("button", { name: "Next stop" })).toBeNull();
    expect(screen.getByRole("button", { name: "All fields" })).toBeTruthy();
  });

  it("an arrow stores what is written, goes to the next stop and shows its card in the same place", async () => {
    useMarksStore.setState({ paths: [path("a", "Run", "rec-1", "rec-2", "rec-3")] });
    await on("rec-1");
    const place = cards()[0].anchor;
    await press(screen.getByRole("button", { name: "Write a note on this record." }));
    await paste("Till receipt.");
    await press(arrow("Next stop"));
    expect(navigate).toHaveBeenCalledWith(find(stop("rec-2"))!.match, { pan: false });
    expect(panTo).toHaveBeenCalledWith(find(stop("rec-2"))!.lngLat);
    expect(stored().map(text)).toEqual(["Till receipt."]);
    expect(cards().map((c) => c.record.id)).toEqual(["rec-2"]);
    expect(cards()[0].anchor).toMatchObject({ type: "node", offset: (place as { offset: object }).offset });
    expect(document.activeElement).toBe(arrow("Next stop"));
    await press(screen.getByRole("button", { name: "Close window" }));
    expect(document.activeElement).toBe(outside);
  });

  it("an arrow waits for refused words: nothing moves until they are dropped or stored", async () => {
    useMarksStore.setState({ paths: [path("a", "Run", "rec-1", "rec-2")] });
    await on("rec-1");
    await press(screen.getByRole("button", { name: "Write a note on this record." }));
    await paste("Till receipt.");
    set(down);
    await press(arrow("Next stop"));
    expect(cards().map((c) => c.record.id)).toEqual(["rec-1"]);
    expect(navigate).not.toHaveBeenCalled();
    const ask = screen.getByRole("group", { name: CLOSE.ask });
    expect(document.activeElement).toBe(within(ask).getByRole("button", { name: CLOSE.save }));
    await press(within(ask).getByRole("button", { name: CLOSE.discard }));
    expect(cards().map((c) => c.record.id)).toEqual(["rec-2"]);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(arrow("Next stop"));
    expect(stored()).toHaveLength(0);
  });

  it.each(["Cancel", "a leave"])("after a refusal, %s gives the stop up: no later save goes there", async (how) => {
    useMarksStore.setState({ paths: [path("a", "Run", "rec-1", "rec-2")] });
    await on("rec-1");
    await press(screen.getByRole("button", { name: "Write a note on this record." }));
    await paste("Till receipt.");
    set(down);
    await press(arrow("Next stop"));
    if (how === "Cancel") await press(within(screen.getByRole("group", { name: CLOSE.ask })).getByRole("button", { name: CLOSE.cancel }));
    set({});
    await leave();
    expect(stored().map(text)).toEqual(["Till receipt."]);
    expect(navigate).not.toHaveBeenCalled();
    expect(cards().map((c) => c.record.id)).toEqual(how === "Cancel" ? ["rec-1"] : []);
    expect(document.activeElement).toBe(outside);
  });

  it("at an end the arrow is out of use and can still be reached", async () => {
    useMarksStore.setState({ paths: [path("a", "Run", "rec-1", "rec-2")] });
    await on("rec-1");
    const back = arrow("Previous stop") as HTMLButtonElement;
    expect(back.getAttribute("aria-disabled")).toBe("true");
    expect(back.disabled).toBe(false);
    expect(arrow("Next stop").getAttribute("aria-disabled")).toBe("false");
    await press(back);
    expect(navigate).not.toHaveBeenCalled();
    expect(cards().map((c) => c.record.id)).toEqual(["rec-1"]);
  });

  it("passes over a stop whose record is not in the data", async () => {
    useMarksStore.setState({ paths: [path("a", "Run", "rec-1", "gone", "rec-3")] });
    await on("rec-1");
    await press(arrow("Next stop"));
    expect(cards().map((c) => c.record.id)).toEqual(["rec-3"]);
    expect(where()!.textContent).toBe("Stop 3 of 3");
  });

  it("leaves a pinned card where it is", async () => {
    const pinned = { scenario: SCENARIO, record: stop("rec-1"), pinned: true, disposition: "none" as const, category: null, settled: false };
    useMarksStore.setState({ paths: [path("a", "Run", "rec-1", "rec-2")], nodes: [pinned] });
    await on("rec-1");
    await press(arrow("Next stop"));
    expect(cards().map((c) => c.record.id)).toEqual(["rec-1", "rec-2"]);
  });

  it("All fields shows the record in the Inspector and stops the clock", async () => {
    const inspector = document.body.appendChild(document.createElement("aside"));
    inspector.setAttribute("aria-label", "Inspector");
    inspector.tabIndex = -1;
    await on("rec-1");
    usePlayhead.setState({ isPlaying: true });
    await press(screen.getByRole("button", { name: "All fields" }));
    expect(usePlayhead.getState().isPlaying).toBe(false);
    expect(document.activeElement).toBe(inspector);
    inspector.remove();
  });
});

describe("the card's foot while the Inspector shows the same record", () => {
  const shows = (selected: typeof RECORD | null) => act(() => useSelection.setState({ selected: selected && { kind: "entity", entity: selected } }));
  afterEach(() => shows(null));

  it("has no All fields, and is no line of its own in a record of no path", async () => {
    render(layer());
    await act(async () => void openRecordWindow(REC, lookup));
    shows(RECORD);
    expect(document.querySelector("[data-card-foot]")).toBeNull();
    shows({ ...RECORD, id: "rec-2" });
    expect(screen.getByRole("button", { name: "All fields" })).toBeTruthy();
  });
});

describe("the card's head", () => {
  it("is the record's long name, the amount and its shop", async () => {
    const tx = { id: "tx-1", amount: 1240, merchant_name: "Corner Mall", timestamp: new Date(NOTE_TIME).toISOString(), is_fraud: false, merchant_lat: 29.76, merchant_lng: -95.37, mcc: "5311", merchant_country: "US", auth_response_code: "00" };
    const context = { ...CONTEXT, transactions: [tx as unknown as PivotContext["transactions"][number]] };
    render(<PivotWindowsLayer map={MAP} context={context} />);
    await act(async () => void openRecordWindow({ kind: "auth", id: "tx-1" }, lookupFromContext(context)));
    await tick();
    expect(document.querySelector("[data-window-name]")?.textContent).toBe("$1,240.00 at Corner Mall");
    expect(document.querySelector("[data-window-sub]")?.textContent).toContain(", ");
  });
});
