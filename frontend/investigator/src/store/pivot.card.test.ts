/**
 * The record's window as a card that holds a note: the note is one row of the window store, named
 * to its card by `inside`. No action may lose a card whose note has changes, and no action may
 * leave a note that names a window which is not there.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { usePivotStore, type NoteWindowState, type RecordWindowState, type WorkspaceWindow } from "./pivot";

const SEED = { scenario: "card-fraud", time: 1763556003600, link: { kind: "stop", id: "rec-1" } };
const SAVED = "note-0123456789abcdef0123456789abcdef";
const OTHER = "note-1123456789abcdef0123456789abcdef";
const PLACE = { kind: "place", place: { id: "p", name: "P", category: "c", lat: 0, lng: 0 } } as const;

const st = () => usePivotStore.getState();
const win = (id: string): WorkspaceWindow | undefined => st().windows.find((w) => w.id === id);
const note = (id: string) => win(id) as NoteWindowState;
const card = (id: string) => win(id) as RecordWindowState;
const openCard = (record = "rec-1", pinned = false) => st().openRecord({ kind: "stop", id: record }, { lngLat: { lng: 3, lat: 6 }, pinned });
/** A note in the card, with changes that are not stored. */
function written(cardId: string, noteId?: string): string {
  const id = st().openNote(noteId ? { noteId } : { seed: SEED }, undefined, cardId);
  st().setNoteDirty(id, true);
  return id;
}

beforeEach(() => usePivotStore.setState({ windows: [], nextZ: 20 }));
afterEach(() => {
  // No note names a window that is not there.
  for (const w of st().windows) if (w.kind === "note" && w.inside) expect(win(w.inside)?.kind).toBe("record");
});

describe("openNote in a card", () => {
  it("opens a note that names its card, far off the screen so that nothing avoids it", () => {
    const c = openCard();
    const n = st().openNote({ seed: SEED }, undefined, c);
    expect(note(n).inside).toBe(c);
    expect(note(n).anchor.x).toBeLessThan(-10000);
    expect(note(n).editing).toBeUndefined();
  });

  it("raises the card's open new note instead of a second one", () => {
    const c = openCard();
    const a = st().openNote({ seed: SEED }, undefined, c);
    expect(st().openNote({ seed: SEED }, undefined, c)).toBe(a);
    expect(st().windows).toHaveLength(2);
  });

  it("replaces at once a note of the card without changes", () => {
    const c = openCard();
    const a = st().openNote({ noteId: SAVED }, undefined, c);
    const b = st().openNote({ noteId: OTHER }, undefined, c);
    expect(win(a)).toBeUndefined();
    expect(note(b).noteId).toBe(OTHER);
  });

  it("a framed window opens at the first place while a card holds a note", () => {
    st().openNote({ seed: SEED }, undefined, openCard());
    expect(note(st().openNote({ noteId: OTHER })).anchor).toMatchObject({ x: 120, y: 80 });
  });

  it("asks a note with changes to store itself, and opens the wished one when it has gone", () => {
    const c = openCard();
    const a = written(c, SAVED);
    expect(st().openNote({ noteId: OTHER }, undefined, c)).toBe(a);
    expect(note(a).closeAsked).toBe(true);
    expect(card(c).next).toEqual({ noteId: OTHER });
    st().discardNote(a);
    expect(win(a)).toBeUndefined();
    expect(st().windows.some((w) => w.kind === "note" && w.noteId === OTHER && w.inside === c)).toBe(true);
    expect(card(c).next).toBeUndefined();
  });

  it("raises and unfolds the card of a note that is open in it, and a folded leaving card stays", () => {
    const c = openCard();
    const n = st().openNote({ noteId: SAVED }, undefined, c);
    st().toggleCollapsed(c);
    const z = card(c).z;
    expect(st().openNote({ noteId: SAVED }, { x: 1, y: 1 })).toBe(n);
    expect(card(c).collapsed).toBe(false);
    expect(card(c).z).toBeGreaterThan(z);
  });

  it("a press on the card, and Cancel, clear the wish and the leaving", () => {
    for (const keep of [(c: string) => st().bringToFront(c), (_: string, n: string) => st().cancelNoteClose(n)]) {
      usePivotStore.setState({ windows: [], nextZ: 20 });
      const c = openCard();
      const n = written(c, SAVED);
      st().openNote({ noteId: OTHER }, undefined, c);
      st().closeWindow(c);
      st().openNote({ noteId: OTHER }, undefined, c);
      keep(c, n);
      expect(card(c).leaving).toBeFalsy();
      expect(card(c).next).toBeUndefined();
    }
  });

  it("keeps the question flag of a note in a card when it becomes clean, so that it still goes", () => {
    const c = openCard();
    const n = written(c);
    st().closeWindow(c);
    st().setNoteDirty(n, false);
    expect(note(n).closeAsked).toBe(true);
  });
});

describe("closing and replacing a card", () => {
  it("closes a card at once with its notes without changes", () => {
    const c = openCard();
    st().openNote({ seed: SEED }, undefined, c);
    st().closeWindow(c);
    expect(st().windows).toHaveLength(0);
  });

  it("keeps a closed card whose note has changes, unfolded and leaving, until the note has gone", () => {
    const c = openCard();
    const n = written(c);
    st().toggleCollapsed(c);
    st().closeWindow(c);
    expect(card(c)).toMatchObject({ leaving: true, collapsed: false });
    expect(note(n).closeAsked).toBe(true);
    const z = note(n).z;
    st().closeWindow(c); // a second press asks again
    expect(note(n).z).toBeGreaterThan(z);
    st().discardNote(n);
    expect(st().windows).toHaveLength(0);
  });

  it.each([
    ["a glance", () => st().openGlance(PLACE, { x: 1, y: 1 })],
    ["another record's card", () => void openCard("rec-2")],
  ])("%s keeps a card whose note has changes, and takes a clean one with its note", (_, open) => {
    const clean = openCard();
    st().openNote({ seed: SEED }, undefined, clean);
    open();
    expect(win(clean)).toBeUndefined();
    expect(st().windows.filter((w) => w.kind === "note")).toHaveLength(0);

    usePivotStore.setState({ windows: [], nextZ: 20 });
    const c = openCard();
    const n = written(c);
    open();
    expect(card(c).leaving).toBe(true);
    expect(note(n).closeAsked).toBe(true);
  });

  it("keeps a card with changes over the card that opens beside it, so that its question is in sight", () => {
    const c = openCard();
    written(c);
    const other = openCard("rec-2");
    expect(card(c).z).toBeGreaterThan(card(other).z);
    expect(st().nextZ).toBeGreaterThan(card(c).z);
  });

  it("leaves a pinned card and its note alone", () => {
    const c = openCard("rec-1", true);
    const n = written(c);
    st().openGlance(PLACE, { x: 1, y: 1 });
    expect(card(c).leaving).toBeFalsy();
    expect(note(n).closeAsked).toBe(false);
  });

  it("asking for a leaving card again keeps it, with its note", () => {
    const c = openCard();
    const n = written(c);
    st().openGlance(PLACE, { x: 1, y: 1 });
    expect(openCard()).toBe(c);
    expect(card(c).leaving).toBeFalsy();
    expect(note(n).closeAsked).toBe(false);
  });

  it("opens a card at the offset it is given", () => {
    const id = st().openRecord({ kind: "stop", id: "rec-9" }, { lngLat: { lng: 1, lat: 1 }, pinned: false, offset: { dx: 77, dy: -5 } });
    expect(card(id).anchor).toMatchObject({ type: "node", offset: { dx: 77, dy: -5 } });
  });
});
