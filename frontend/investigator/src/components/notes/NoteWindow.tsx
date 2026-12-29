/**
 * The note window: the existing WindowFrame (draggable, foldable, pinnable, closed by its x only),
 * and inside it, top to bottom: six colour swatches; the category list and "Add a category";
 * the PASS or FAIL group; the format buttons; the text (the card data hint is its tooltip); the link
 * line; Save and Delete; the status line. Every sentence is from tooltip-words/notes.ts.
 *
 * A draft is not stored and has no mark until Save. The window keeps what the person has set in
 * its own state, and reads the text back from the editor only through `saveVerdict`, which judges
 * every run as closed. It reports `dirty` to the workspace store, and closes through it: a close
 * pressed while dirty is kept, and a question takes the place of Save and Delete: Save, Discard or
 * Cancel.
 *
 * Every new note closes on its first good Save, linked to a record or not; a saved note stays open
 * after Save. A Save that fails closes nothing and moves no focus. Every close of the window's own (that
 * Save, Discard, the question's Save, Delete) gives focus back to the control that opened it
 * (`returnNoteFocus`).
 *
 * The same note may be written or deleted elsewhere (another window, or a notes file loaded here), so
 * Save and Delete of a saved note load first. A Save writes nothing when the stored note already holds
 * what it would write, or when the window has no change of its own and takes the newer note. What a
 * Save sent without an answer counts as the window's own, not as a change made elsewhere. A window with
 * changes, whose note differs from the one it started from, or is gone, keeps its words and says so,
 * and the next Save writes them (as a new note when the old one is gone). Delete of a note that differs
 * removes nothing until it is pressed again; of a note that is gone, it closes the window, with or
 * without words of its own. Keep stops a Delete that is still loading; a remove already sent, or waiting
 * in the store's line, is not stopped. The status sentences name no other window and claim no outcome:
 * the app knows only that the stored note differs, or that no answer came.
 *
 * A note's colour is a slot name. It becomes a style only through the fixed table (`colourCss`),
 * and a value the table does not know draws the neutral grey.
 *
 * A note with `inside` is drawn without a frame, in its record's window, and saves itself when the
 * focus leaves that window: there is no Save button until a save is refused, and every rule above
 * about words that are not stored holds as it is. It is never stored without words.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WindowFrame } from "../pivot/WindowFrame";
import { NoteEditor } from "./NoteEditor";
import { ColourSwatches, DecisionGroup, FormatBar } from "./NoteControls";
import type { EditorHandle, EditorSnapshot } from "./editor-snapshot";
import { bodySignature, docFromBody } from "./editor";
import { saveVerdict, type RefusalCode } from "./editor-guard";
import { lookupFromContext } from "./record-lookup";
import { kindLabelOf } from "../record-window/record-window";
import { tip } from "../ui/Tip";
import { usePivotStore, type NoteWindowState } from "../../store/pivot";
import { useNotesStore } from "../../store/notes";
import { useMoment } from "../../hooks/useMoment";
import { useSchema } from "../../store/schema";
import { canonicalKind } from "../../lib/marks/types";
import { returnNoteFocus, takeInitialFocus } from "../../lib/window-focus";
import { IS_STATIC_BUILD } from "../../lib/build-flags";
import type { PivotContext } from "../../lib/matches";
import { charCount, emptyBody } from "../../lib/notes/body";
import { categoryExists, categoryList, normalizeCategoryName } from "../../lib/notes/categories";
import { colourCss } from "../../lib/notes/colours";
import { refusesText } from "../../lib/notes/guard";
import { checkNoteFields } from "../../lib/notes/schema";
import { LIMITS, ok, type ColourSlot, type Decision, type Note, type NoteErrorCode, type NoteFields, type NoteLink } from "../../lib/notes/types";
import { BUTTONS, CATEGORY, CATEGORY_ADD, CATEGORY_FIELD_BUTTONS, CLOSE, DELETE, HINT, LINK, SAVE_TIP, STATUS, noteWindowName } from "../../lib/tooltip-words/notes";

const FALLBACK = "var(--text-faint-on-panel)";
const FOCUS = "outline-none focus-visible:ring-1 focus-visible:ring-signal";
const BUTTON = `h-6 rounded-sm border border-panel-border-strong px-2 font-mono text-[9px] uppercase tracking-[0.14em] text-text hover:bg-text/10 ${FOCUS}`;

interface Props {
  window: NoteWindowState;
  /** For the link line of a framed window; a note in a card has none. */
  context?: PivotContext;
  screenPos?: { x: number; y: number };
  dimmed?: boolean;
  /** Unused: a note window is never flagged to a node. Given by the layer with the others. */
  onToggleFlag?: () => void;
  onDragTo?: (x: number, y: number) => void;
}

type Message = keyof typeof STATUS | null;

const hasNoWords = (h: EditorHandle): boolean => h.getState().doc.textContent.trim() === "";

const sameLink = (a: NoteLink | null, b: NoteLink | null): boolean => (a === null || b === null ? a === b : a.kind === b.kind && a.id === b.id);

/** The five things a Save writes, as one string: two copies of a note that differ here differ in what is stored. */
const stored = (n: NoteFields): string => JSON.stringify([n.colour, n.category, n.decision, n.link, n.body]);

/** The status sentence for a refusal code from the store or the guard. */
function messageFor(code: NoteErrorCode): keyof typeof STATUS {
  switch (code) {
    case "card_number":
      return "card";
    case "too_long":
      return "tooLong";
    case "backing_failed":
      return "noAnswer";
    case "limit_reached":
      return "limit";
    case "not_found":
      return "deleted";
    default:
      return "refused";
  }
}

interface Fields {
  colour: string;
  category: string;
  decision: Decision;
  link: NoteLink | null;
}

const fieldsOf = (note: Note | null, seedLink: NoteLink | null): Fields => ({
  colour: note?.colour ?? "r1",
  category: note?.category ?? "Note",
  decision: note?.decision ?? "none",
  link: note ? note.link : seedLink,
});

export function NoteWindow({ window: w, context, screenPos, dimmed, onDragTo }: Props) {
  const note = useNotesStore((s) => (w.noteId ? (s.notes.find((n) => n.id === w.noteId) ?? null) : null));
  const customCategories = useNotesStore((s) => s.customCategories);
  const allNotes = useNotesStore((s) => s.notes);
  const create = useNotesStore((s) => s.create);
  const update = useNotesStore((s) => s.update);
  const remove = useNotesStore((s) => s.remove);
  const addCategory = useNotesStore((s) => s.addCategory);
  const load = useNotesStore((s) => s.load);
  const setNoteDirty = usePivotStore((s) => s.setNoteDirty);
  const cancelNoteClose = usePivotStore((s) => s.cancelNoteClose);
  const discardNote = usePivotStore((s) => s.discardNote);
  const bindNote = usePivotStore((s) => s.bindNote);
  const clock = useMoment();
  const nodes = useSchema((s) => s.nodes);
  const setNoteEditing = usePivotStore((s) => s.setNoteEditing);
  const inside = w.inside !== undefined;
  const root = useRef<HTMLDivElement | null>(null);

  // Every new note closes on its first good Save, linked to a record or not. A saved note keeps Save as it
  // was and stays open, also when it is made again after a delete elsewhere. Read at the press: the
  // store's answer binds the window to the new note.
  // A new note in a card stays: its field is the one that made it.
  const closesOnSave = !inside && w.noteId === null;

  // What the person has set. The body lives in the editor's own state. `from` is the store's note the
  // window last took its copy from or wrote; `copy` counts the copies taken, and the editor starts
  // again on each.
  const [initial, setInitial] = useState<{ from: Note | null; copy: number; focus: boolean; fields: Fields; body: unknown }>(() => ({
    from: note,
    copy: 0,
    // A card that is drawn again takes no focus: its editor takes the cursor only when asked (below).
    focus: !inside,
    fields: fieldsOf(note, w.seed?.link ?? null),
    body: note?.body ?? emptyBody(),
  }));
  const [colour, setColour] = useState<string>(initial.fields.colour);
  const [category, setCategory] = useState(initial.fields.category);
  const [decision, setDecision] = useState<Decision>(initial.fields.decision);
  const [link, setLink] = useState<NoteLink | null>(initial.fields.link);
  const [base, setBase] = useState<Fields>(initial.fields);
  const [baseSig, setBaseSig] = useState<string | null>(null);
  const [snap, setSnap] = useState<EditorSnapshot | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [blurNumber, setBlurNumber] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [adding, setAdding] = useState(false);
  const [catName, setCatName] = useState("");
  const [catError, setCatError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** A Save found the window's note deleted: the words are stored nowhere, so the window counts as changed. */
  const [gone, setGone] = useState(false);
  const handle = useRef<EditorHandle | null>(null);
  const promptSave = useRef<HTMLButtonElement | null>(null);

  const fieldsDirty = colour !== base.colour || category !== base.category || decision !== base.decision || !sameLink(link, base.link);
  const dirty = (gone && !note) || fieldsDirty || (snap !== null && baseSig !== null && snap.signature !== baseSig);

  /** The signature of a copy just taken with a message: the editor's report of that copy keeps the message. */
  const said = useRef<string | null>(null);

  // The window takes a stored note: its fields and text become the window's, and the editor starts again.
  const take = useCallback((from: Note, focus = false) => {
    const fields = fieldsOf(from, null);
    setInitial((i) => ({ from, copy: i.copy + 1, focus, fields, body: from.body }));
    setColour(fields.colour);
    setCategory(fields.category);
    setDecision(fields.decision);
    setLink(fields.link);
    setBase(fields);
    setBaseSig(null);
    setSnap(null);
    setMessage(null);
    setBlurNumber(false);
  }, []);
  // For a handler only: the copy, and the message that stays while the copy is unchanged.
  const takeAndSay = useCallback((from: Note, message: Message, focus = false) => {
    const doc = docFromBody(from.body);
    said.current = doc.ok ? bodySignature(doc.value) : null;
    take(from, focus);
    setMessage(message);
  }, [take]);

  // A loaded notes file or another window's write puts a new copy of the note in the store. While the
  // window holds no change of its own and no Save of its own is in flight, it takes that copy, so its
  // Save cannot write the old text back over the newer one.
  if (note && note !== initial.from && !dirty && !saving) take(note);
  useEffect(() => {
    setNoteDirty(w.id, dirty);
  }, [dirty, w.id, setNoteDirty]);

  // A note deleted elsewhere closes its window, unless the window holds words of its own or is saving.
  useEffect(() => {
    if (w.noteId && !note && !dirty && !saving) discardNote(w.id);
  }, [w.noteId, note, dirty, saving, w.id, discardNote]);

  /** The last save was refused: the sentence says why. */
  const failed = message !== null && message !== "saved" && message !== "savedVisit";
  // A card stores first and asks only when that is refused.
  const asking = w.closeAsked && (!inside || failed);

  const frameOf = useCallback(() => root.current?.closest<HTMLElement>("[data-window-frame]") ?? null, []);

  // The close was pressed with changes: the window keeps focus, in the question. A card takes the
  // focus only from itself or from nowhere, never from a field he is writing in elsewhere.
  useEffect(() => {
    const at = document.activeElement;
    if (asking && (!inside || at === document.body || frameOf()?.contains(at))) promptSave.current?.focus();
  }, [asking, inside, frameOf]);

  const lookup = useMemo(() => (context ? lookupFromContext(context) : null), [context]);
  const info = link && lookup ? lookup(link) : null;
  const categories = useMemo(() => {
    const list = categoryList(customCategories, allNotes);
    return categoryExists(list, category) ? list : [...list, category];
  }, [customCategories, allNotes, category]);

  const time = clock(note?.time ?? initial.from?.time ?? w.seed?.time ?? 0);
  const accent = colourCss(colour) ?? FALLBACK;
  const pos = screenPos ?? { x: w.anchor.x, y: w.anchor.y };

  const seen = useRef<string | null>(null);
  const onChange = useCallback((s: EditorSnapshot) => {
    setSnap(s);
    setBaseSig((prev) => prev ?? s.signature);
    // In a card a press that only moves the cursor keeps the sentence, so the question stays with it.
    const written = s.signature !== seen.current;
    seen.current = s.signature;
    if (s.signature !== said.current && (written || !inside)) {
      said.current = null;
      setMessage(null);
      // Words typed while the card asks about an emptied note: Keep must not put the old ones over them.
      if (inside && handle.current && !hasNoWords(handle.current)) setConfirmingDelete(false);
    }
    setBlurNumber(false);
  }, [inside]);
  const onRefuse = useCallback((code: RefusalCode) => {
    if (code === "card_number") setMessage("card");
    else if (code === "too_long") setMessage("tooLong");
  }, []);
  // In a card the save on leaving tells of the number. Told as a press in the card begins, the sentence
  // would move the card's foot from under the pointer.
  const onBlur = useCallback((s: EditorSnapshot) => setBlurNumber(!inside && s.holdsNumberClosed), [inside]);

  /** What the last Save sent when it got no good answer: the backend may hold it, and it is this window's own. */
  const lost = useRef<string | null>(null);
  /** The stored note is as this window left it: the note it started from, or what it sent without an answer. */
  const isOwn = useCallback((n: Note) => (initial.from !== null && stored(n) === stored(initial.from)) || stored(n) === lost.current, [initial.from]);
  /** A stored note becomes the starting point; the window keeps what it holds. */
  const startFrom = useCallback((from: Note) => {
    const doc = docFromBody(from.body);
    setInitial((i) => ({ ...i, from }));
    setBase(fieldsOf(from, null));
    setBaseSig(doc.ok ? bodySignature(doc.value) : "");
  }, []);

  // Read after a wait: the pivot store's flag, not this render's, as the person may have typed meanwhile.
  const windowChanged = useCallback(() => usePivotStore.getState().windows.some((x) => x.id === w.id && x.kind === "note" && x.dirty), [w.id]);

  // True when the store took the note and the editor still holds the text that was sent, so a caller
  // may close the window. A Save pressed while one of this window's is in flight does nothing.
  const save = useCallback(async (): Promise<boolean> => {
    const h = handle.current;
    if (!h || saving) return false;
    if (inside && hasNoWords(h)) {
      if (w.noteId) setConfirmingDelete(true);
      return false;
    }
    const verdict = saveVerdict(h.getState());
    if (!verdict.ok) {
      setMessage(messageFor(verdict.code));
      return false;
    }
    const fields = { link, colour, category, decision, body: verdict.body };
    // A draft has its seed; a window whose note was deleted elsewhere has the note it started from.
    const at = initial.from ?? w.seed;
    if (!at) return false;
    const sent = bodySignature(h.getState().doc);
    // As the store would send it, to compare with what is stored.
    const checked = checkNoteFields(fields);
    const sends = checked.ok ? stored(checked.value) : null;
    const focused = document.activeElement;
    setSaving(true);
    // The stored note this Save writes over; null when it makes one. A window whose note was saved once
    // looks for it until the person has been told that it is gone: the store's list may already lack it.
    let target = note;
    let found: Note | null = null; // the stored note already holds what this Save would write
    if (w.noteId && (note || !gone)) {
      const listed = await load(at.scenario);
      const now = useNotesStore.getState().notes.find((n) => n.id === w.noteId);
      // True after a Save whose answer was lost: nothing is left to write.
      if (listed.ok && now && stored(now) === sends) found = now;
      if (!found && (!listed.ok || !now || !isOwn(now))) {
        setSaving(false);
        if (listed.ok && now && !windowChanged()) {
          // Nothing of its own to write: the window shows what is stored. The editor starts again, so it
          // takes the focus back when it held it.
          takeAndSay(now, IS_STATIC_BUILD ? "savedVisit" : "saved", focused === document.activeElement && !!focused?.classList.contains("ProseMirror"));
          return false;
        }
        if (listed.ok && now) startFrom(now);
        else if (listed.ok) setGone(true);
        setMessage(!listed.ok ? messageFor(listed.code) : now ? "changed" : "deleted");
        return false;
      }
      if (now && stored(now) === lost.current) startFrom(now);
      target = now ?? null;
    }
    const r = found ? ok(found) : await (target ? update(target.id, fields) : create({ scenario: at.scenario, time: at.time, ...fields }));
    setSaving(false);
    if (!r.ok) {
      if (r.code === "not_found") setGone(true);
      else if (target) lost.current = sends;
      setMessage(messageFor(r.code));
      return false;
    }
    setGone(false);
    lost.current = null;
    if (!target) bindNote(w.id, r.value.id);
    setInitial((i) => ({ ...i, from: r.value }));
    setBase({ colour, category, decision, link });
    setBaseSig(sent);
    setBlurNumber(false);
    const unchanged = bodySignature(h.getState().doc) === sent;
    setMessage(unchanged ? (IS_STATIC_BUILD ? "savedVisit" : "saved") : null);
    return unchanged;
  }, [saving, inside, link, colour, category, decision, note, gone, initial.from, w.noteId, w.seed, w.id, load, update, create, bindNote, takeAndSay, windowChanged, isOwn, startFrom]);

  /** A card was asked to close, to make room, or to open another note: its note goes once stored. */
  const asked = useCallback(() => usePivotStore.getState().windows.some((x) => x.id === w.id && x.kind === "note" && x.closeAsked), [w.id]);
  /** The note goes, by its own doing. In a card the editor goes with it, so the frame takes the focus first. */
  const finish = useCallback(() => {
    const frame = inside ? frameOf() : null;
    const here = frame?.contains(document.activeElement);
    if (here) frame?.focus({ preventScroll: true });
    discardNote(w.id);
    if (!inside) return returnNoteFocus(w.id);
    // He went elsewhere meanwhile: the note that waited opens, but must not pull the cursor out of what
    // he does there, or his next letters would go into it.
    if (!here) for (const x of usePivotStore.getState().windows) if (x.kind === "note" && x.inside === w.inside) takeInitialFocus(x.id);
  }, [inside, frameOf, discardNote, w.id, w.inside]);

  // The Save button and Ctrl+Enter. Whether this press closes the window is read when it is pressed,
  // before the store answers; a refused Save closes nothing and moves no focus.
  const saveFromButton = useCallback(async (): Promise<void> => {
    const closes = closesOnSave;
    if ((await save()) && (closes || (inside && asked()))) finish();
  }, [save, closesOnSave, inside, asked, finish]);

  // Ctrl+Enter in a card: store, and hand the focus to the card. The field stays as it is.
  async function saveFromKeys() {
    const h = handle.current;
    if (!h) return;
    if (hasNoWords(h) && !w.noteId) return finish();
    if (dirty && !(await save())) return;
    frameOf()?.focus({ preventScroll: true });
    if (asked()) finish();
  }

  // The card was left, or only the browser's window lost the focus. A leave during a save is done
  // again after it, with what is then in the field.
  const busy = useRef(false);
  const again = useRef<"left" | "window" | null>(null);
  const [round, setRound] = useState(0);
  async function settle(how: "left" | "window") {
    const h = handle.current;
    if (!h) return;
    if (saving || busy.current) {
      again.current = how;
      return;
    }
    if (hasNoWords(h) && (!w.noteId || how === "window")) {
      // A new note without words stores nothing and its field closes; nobody is asked while away.
      if (how === "left" && !w.noteId) finish();
      return;
    }
    if (dirty) {
      busy.current = true;
      const stored = await save();
      busy.current = false;
      if (again.current) setRound((n) => n + 1);
      if (!stored) return;
    }
    if (how === "left" && asked()) finish();
  }
  const settleRef = useRef(settle);
  useEffect(() => {
    settleRef.current = settle;
  });
  useEffect(() => {
    const how = again.current;
    if (saving || how === null) return;
    again.current = null;
    // A refused save stops it: the sentence and the Save button stand.
    if (!failed) void settleRef.current(how);
  }, [saving, round, failed]);

  // closeWindow and openNote move the note's z, so a second press asks again.
  useEffect(() => {
    if (inside && w.closeAsked) void settleRef.current("left");
  }, [inside, w.closeAsked, w.z]);

  // The editor takes the cursor when it is sent for, after the frame and a rehearsed second mount.
  useEffect(() => {
    if (inside && takeInitialFocus(w.id)) queueMicrotask(() => handle.current?.focus());
  }, [inside, w.id, w.z]);

  /** The control of the card that had the focus last. */
  const held = useRef<Element | null>(null);
  // A control that leaves the page with the focus on it hands the focus to the card: it did not leave.
  useEffect(() => {
    if (held.current && !held.current.isConnected && document.activeElement === document.body) frameOf()?.focus({ preventScroll: true });
  });
  useEffect(() => {
    const frame = inside ? frameOf() : null;
    if (!frame) return;
    let later: ReturnType<typeof setTimeout> | undefined;
    const into = (e: FocusEvent) => {
      held.current = e.target as Element;
    };
    const out = (e: FocusEvent) => {
      const from = e.target as Element;
      // A button that is disabled while its press is answered drops the focus: that is not leaving.
      const dropped = (from as HTMLButtonElement).disabled;
      clearTimeout(later);
      later = setTimeout(() => {
        if (!document.hasFocus()) return void settleRef.current("window");
        const at = document.activeElement;
        if (frame.contains(at)) return;
        if ((dropped || !from.isConnected) && at === document.body) return frame.focus({ preventScroll: true });
        held.current = null;
        setNoteEditing(w.id, false);
        void settleRef.current("left");
      });
    };
    // A press in the card outside the question means that the card stays: the question goes, and the
    // note is not asked to go at the next leave. At the click, not when the pointer goes down: without
    // the question the card's foot moves, and a press on it would miss.
    const pressed = (e: MouseEvent) => {
      const own = usePivotStore.getState().windows.find((x) => x.id === w.id);
      if (own?.kind === "note" && own.closeAsked && !(e.target as Element).closest("[data-close-ask]")) cancelNoteClose(w.id);
    };
    frame.addEventListener("click", pressed);
    frame.addEventListener("focusin", into);
    frame.addEventListener("focusout", out);
    return () => {
      frame.removeEventListener("click", pressed);
      frame.removeEventListener("focusin", into);
      frame.removeEventListener("focusout", out);
      clearTimeout(later);
    };
  }, [inside, w.id, frameOf, setNoteEditing, cancelNoteClose]);

  /** The newer copy a Delete has told of: the next Delete removes it. */
  const told = useRef<string | null>(null);

  /** Keep was pressed: a Delete that has not been sent yet is not sent. */
  const kept = useRef(false);

  // Delete loads and compares as Save does, so words written elsewhere are not removed unseen. A note
  // that is gone already closes the window as a Delete does.
  async function onDelete() {
    if (saving) return;
    // An earlier load took the note out of the list: the person has confirmed that it may go.
    if (!note) {
      finish();
      return;
    }
    kept.current = false; // after the guard: a confirm that does nothing does not undo a Keep
    setSaving(true);
    const listed = await load(note.scenario);
    if (kept.current) {
      setSaving(false);
      return;
    }
    const now = useNotesStore.getState().notes.find((n) => n.id === note.id);
    if (listed.ok && now && !isOwn(now) && stored(now) !== told.current) {
      told.current = stored(now);
      setSaving(false);
      setConfirmingDelete(false);
      // A window with words of its own keeps its starting point, so its Save still warns.
      if (windowChanged()) setMessage("changedDelete");
      else takeAndSay(now, "changedDelete");
      return;
    }
    const r = !listed.ok ? listed : now ? await remove(now.id) : ok(note.id);
    if (r.ok) {
      finish();
    } else {
      setSaving(false);
      setConfirmingDelete(false);
      setMessage(r.code === "backing_failed" ? "notDeleted" : messageFor(r.code));
    }
  }

  const normalizedName = normalizeCategoryName(catName);
  const catLiveError =
    normalizedName === ""
      ? null
      : charCount(normalizedName) > LIMITS.categoryChars
        ? CATEGORY_ADD.tooLong
        : refusesText(normalizedName)
          ? CATEGORY_ADD.card
          : categoryExists(categories, normalizedName)
            ? CATEGORY_ADD.exists
            : null;

  async function onAddCategory() {
    if (normalizedName === "" || catLiveError) return;
    const r = await addCategory(catName);
    if (r.ok) {
      setCategory(r.value);
      setAdding(false);
      setCatName("");
      setCatError(null);
    } else {
      setCatError(r.code === "category_exists" ? CATEGORY_ADD.exists : r.code === "card_number" ? CATEGORY_ADD.card : r.code === "too_long" ? CATEGORY_ADD.tooLong : STATUS[messageFor(r.code)]);
    }
  }

  const statusText = message
    ? STATUS[message]
    : snap?.holdsNumber || blurNumber
      ? STATUS.card
      : dirty && !inside && !asking
        ? STATUS.unsaved
        : "";

  const swatches = (
    <ColourSwatches
      value={colour}
      onChange={(c: ColourSlot) => {
        setColour(c);
        setMessage(null);
      }}
    />
  );
  const categoryPick = (
    <>
        <select
          id={`note-category-${w.id}`}
          // The card's row has no room for the label's word.
          aria-label={inside ? CATEGORY.name : undefined}
          value={category}
          {...tip(CATEGORY.tip)}
          onChange={(e) => {
            setCategory(e.target.value);
            setMessage(null);
          }}
          className={`h-6 min-w-0 flex-1 rounded-sm border border-panel-border-strong bg-[rgb(var(--panel-floor)/0.6)] px-1 font-mono text-[10px] text-text ${FOCUS}`}
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={CATEGORY_ADD.name}
          onClick={() => setAdding(true)}
          className={`flex h-6 w-6 items-center justify-center rounded-sm border border-panel-border-strong text-text hover:bg-text/10 ${FOCUS}`}
        >
          <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3">
            <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
    </>
  );
  const categoryAdd = (
    <>
      {adding ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            {/* Outside any form. No form history, no spell check: a typed name goes nowhere else. */}
            <input
              type="text"
              aria-label={CATEGORY_ADD.field}
              value={catName}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setCatName(e.target.value);
                setCatError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void onAddCategory();
                }
              }}
              className={`h-6 min-w-0 flex-1 rounded-sm border border-panel-border-strong bg-[rgb(var(--panel-floor)/0.6)] px-1 font-mono text-[10px] text-text ${FOCUS}`}
            />
            <button type="button" onClick={() => void onAddCategory()} className={BUTTON}>
              {CATEGORY_FIELD_BUTTONS.add}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setCatName("");
                setCatError(null);
              }}
              className={BUTTON}
            >
              {CATEGORY_FIELD_BUTTONS.cancel}
            </button>
          </div>
          {catLiveError || catError ? (
            <div role="status" aria-live="polite" className="text-[9px] text-[color:var(--alarm-on-panel)]">
              {catLiveError ?? catError}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
  const decisionRow = (
    <>
      {/* D6: a note linked to a record shares that record's mark, so it has no PASS or FAIL of its own.
          The row follows the window's live link (Remove the link brings it back), and a linked note's
          stored decision is sent unchanged when it is saved. */}
      {link === null ? (
        <DecisionGroup
          value={decision}
          colour={accent}
          onChange={(d) => {
            setDecision(d);
            setMessage(null);
          }}
        />
      ) : null}
    </>
  );
  const formatBar = <FormatBar oneStop={inside} active={snap?.active ?? null} enabled={snap?.enabled ?? null} onRun={(k) => handle.current?.run(k)} />;
  const editor = (
    <NoteEditor key={initial.copy} initialBody={initial.body} autoFocus={initial.focus} grows={inside} handleRef={handle} onChange={onChange} onRefuse={onRefuse} onSave={() => void (inside ? saveFromKeys() : saveFromButton())} onBlur={onBlur} />
  );
  const saveButton = (
    <button type="button" onClick={() => void saveFromButton()} {...tip([closesOnSave ? SAVE_TIP.draft : SAVE_TIP.saved])} className={BUTTON}>
      {BUTTONS.save}
    </button>
  );
  const deleteButton = note ? (
    <button type="button" onClick={() => setConfirmingDelete(true)} className={BUTTON}>
      {BUTTONS.delete}
    </button>
  ) : null;
  const deleteAsk = (
      <div role="group" aria-label={DELETE.ask} className="flex flex-col gap-1">
        <span className="text-[9px]">{DELETE.ask}</span>
        <div className="flex gap-1">
          <button type="button" onClick={() => void onDelete()} className={BUTTON}>
            {DELETE.confirm}
          </button>
          <button
            type="button"
            onClick={() => {
              kept.current = true;
              setConfirmingDelete(false);
              // A card asks this about a note whose words were taken out: Keep puts them back.
              if (inside && note && handle.current && hasNoWords(handle.current)) {
                take(note);
                if (asked()) finish();
              }
            }}
            className={BUTTON}
          >
            {DELETE.keep}
          </button>
        </div>
      </div>
  );
  const closeQuestion = (
    <>
      {asking ? (
        <div
          role="group"
          aria-label={CLOSE.ask}
          data-close-ask
          // In a card, a press on the question must not count as a press on the card, which keeps it.
          onPointerDown={inside ? (e) => e.stopPropagation() : undefined}
          className="flex flex-col gap-1 border-t border-panel-border pt-1.5"
        >
          <span className="text-[9px]">{CLOSE.ask}</span>
          <div className="flex gap-1">
            <button
              ref={promptSave}
              type="button"
              onClick={async () => {
                if (await save()) finish();
              }}
              className={BUTTON}
            >
              {CLOSE.save}
            </button>
            <button
              type="button"
              onClick={finish}
              className={BUTTON}
            >
              {CLOSE.discard}
            </button>
            <button
              type="button"
              onClick={() => {
                cancelNoteClose(w.id);
                handle.current?.focus();
              }}
              className={BUTTON}
            >
              {CLOSE.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
  const statusLine = (
    <div role="status" aria-live="polite" data-note-status className="min-h-[13px] text-[9px] leading-[13px] text-muted">
      {statusText}
    </div>
  );

  if (inside) {
    // The words first; the tools while they are edited; the hint lines are the field's tooltip.
    return (
      <div ref={root} data-card-note data-editing={w.editing || undefined} className="flex flex-col gap-1.5 font-mono text-[10px] text-text">
        {/* Beside the card: the tooltip stays while the field has the focus, and would lie over the buttons.
            Only the field's focus brings the tools: brought by a question's button, they would move it from
            under the pointer before the press ends. */}
        <div data-card-field data-tip-beside="right" data-tip={HINT.lines.join("\n")} onFocus={() => setNoteEditing(w.id, true)}>
          {editor}
        </div>
        {w.editing ? (
          <>
            {swatches}
            <div className="flex items-center gap-1">
              {categoryPick}
              {formatBar}
            </div>
            {categoryAdd}
            {decisionRow}
          </>
        ) : null}
        {confirmingDelete ? (
          deleteAsk
        ) : (
          <div className="flex gap-1 empty:hidden">
            {failed && !asking ? saveButton : null}
            {w.editing ? deleteButton : null}
          </div>
        )}
        {closeQuestion}
        {statusLine}
      </div>
    );
  }

  return (
    <WindowFrame
      id={w.id}
      title={noteWindowName(time)}
      anchorScreen={pos}
      z={w.z}
      accent={accent}
      pinned={w.pinned}
      collapsed={w.collapsed}
      flagged={false}
      canFlag={false}
      dimmed={dimmed}
      onDragTo={onDragTo}
      wide
    >
      <div ref={root} className="flex w-[274px] max-w-full flex-col gap-2 pt-1.5 font-mono text-[10px] text-text">
        {swatches}

        <div className="flex items-center gap-1.5">
          <label htmlFor={`note-category-${w.id}`} className="text-[9px] uppercase tracking-[0.14em] text-muted">
            {CATEGORY.name}
          </label>
          {categoryPick}
        </div>

        {categoryAdd}

        {decisionRow}

        {formatBar}
        {/* Beside the window, as in a card: the tooltip stays while the field has the focus. */}
        <div data-tip-beside="right" data-tip={HINT.field.join("\n")}>
          {editor}
        </div>

        {link ? (
          <div className="flex items-center gap-1 text-[9px]">
            <span className="min-w-0 flex-1 break-words">{info ? LINK.line(kindLabelOf(canonicalKind(info.kind), nodes), info.headline) : LINK.missing}</span>
            <button
              type="button"
              aria-label={LINK.remove.name}
              {...tip(LINK.remove.tip)}
              onClick={() => {
                setLink(null);
                setMessage(null);
              }}
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-muted hover:text-text ${FOCUS}`}
            >
              <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3">
                <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
          </div>
        ) : null}

        {/* While the close is asked about, the question holds the one Save. */}
        {confirmingDelete ? (
          deleteAsk
        ) : asking ? null : (
          <div className="flex gap-1">
            {saveButton}
            {deleteButton}
          </div>
        )}

        {closeQuestion}

        {statusLine}
      </div>
    </WindowFrame>
  );
}
