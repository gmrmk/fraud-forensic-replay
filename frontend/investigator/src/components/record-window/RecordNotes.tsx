// frontend/investigator/src/components/record-window/RecordNotes.tsx
// The notes of one record as rows, for the record's own window, and the field a note is written in. A
// row is two lines: the note's colour, time and category (no time when it is the record's own, which the
// window's first line prints and the tooltip still gives), then the first line of its text. A
// press on a row opens the note whole in place: line one stays as the row's head and the note's body follows it,
// with "Edit note" under it. A second press folds the row back to its two lines. Each row keeps its
// own open state, open from the start, so rows fold and open one by one. The tooltip
// of a row never states the note's own PASS or FAIL and never repeats the link: every row here is a note
// of this record, and the record's own mark sits above the rows.
//
// A press on the open words, or "Edit note", writes the note in place: the note window without its
// frame takes the row's place. A new note stands last, under the key of its window, and keeps that one
// element when it is stored, so nothing is mounted again and the cursor is not lost. At the foot stands
// "Write a note", gone while a new note is open. A note has one editor: one that is open in its own
// window is raised there.
//
// What this file does not do: it stores no note, writes nothing to the marks store, and reads the
// playhead only to time a new note of a record that has no time of its own (the playhead is the one
// clock). Opening a row moves no playhead and selects nothing.
import { useId, useState } from "react";
import { NoteBody } from "../notes/NoteBody";
import { NoteWindow } from "../notes/NoteWindow";
import { noteTimeFor } from "../notes/open-note";
import type { RecordLookup } from "../notes/record-lookup";
import { tip } from "../ui/Tip";
import { noteLabel } from "../../lib/notes/body";
import { colourCss } from "../../lib/notes/colours";
import type { Note } from "../../lib/notes/types";
import type { RecordRef } from "../../lib/marks/types";
import { ADD_ON_RECORD, BUTTONS, markTip } from "../../lib/tooltip-words/notes";
import { useMoment } from "../../hooks/useMoment";
import { useRecordNotes } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePivotStore, type NoteWindowState } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";

const FOCUS = "outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";
const ROW = `flex h-[30px] w-full flex-col justify-center border border-panel-border-strong px-1.5 text-left hover:bg-text/10 ${FOCUS}`;
// It looks like the empty field it opens.
const WRITE = `flex min-h-[28px] w-full cursor-text items-center rounded-sm border border-panel-border-strong bg-[rgb(var(--panel-floor)/0.6)] px-1.5 text-left font-mono text-[10px] text-muted hover:bg-text/10 disabled:opacity-40 ${FOCUS}`;
// The same button as the Add and Cancel of the Fail category's typing row (CategoryList.tsx).
const EDIT = `h-[22px] self-start border border-panel-border-strong px-2 font-mono text-[9px] uppercase tracking-[0.12em] text-text hover:bg-text/10 ${FOCUS}`;
// The list and quote looks of the note body, as the Inspector's note rows draw them (components/notes/
// noteInspector.tsx, the body's wrapper): the body element draws no class of its own, so the parent sets
// them. A twin, not an import: that file is another piece's and exports a component only.
const BODY_LOOK =
  "[&_p]:my-0 [&_ul]:my-0.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_blockquote]:my-0.5 [&_blockquote]:pl-4 [&_blockquote]:text-muted";
const REGION = `flex flex-col gap-1 break-words border border-t-0 border-panel-border-strong px-1.5 py-1 font-mono text-[10px] leading-[13px] text-text ${BODY_LOOK}`;
/** A note whose colour is not a slot name draws the neutral grey, as the note window does. */
const FALLBACK = "var(--text-faint-on-panel)";

interface Props {
  record: RecordRef;
  lookup: RecordLookup;
  /** The id of the record's window that shows these rows. */
  card: string;
}

interface RowProps {
  note: Note;
  clock: (t: number) => string;
  /** The record's own time as the clock writes it, when the window already prints it; else null. */
  own: string | null;
  onEdit: () => void;
}

/** One note of the record: the row, and, while it is open, the body and "Edit note" under it. */
function NoteRow({ note, clock, own, onEdit }: RowProps) {
  const [open, setOpen] = useState(true);
  const regionId = useId();
  const label = noteLabel(note);
  const time = clock(note.time);
  return (
    <li>
      <button
        type="button"
        data-note-head
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen(!open)}
        {...tip(markTip({ category: note.category, label, time, decision: "none", link: null }))}
        className={ROW}
      >
        <span className="flex items-center gap-1 font-mono text-[9px] leading-[11px] text-muted">
          <span data-swatch className="h-[7px] w-[7px] shrink-0" style={{ background: colourCss(note.colour) ?? FALLBACK }} />
          <span className="truncate">{[time === own ? null : time, note.category].filter(Boolean).join(", ")}</span>
        </span>
        {open ? null : <span className="truncate font-mono text-[10px] leading-[13px] text-text">{label}</span>}
      </button>
      {open ? (
        <div id={regionId} data-note-words className={REGION}>
          {/* The words take a press as a field does; a drag that selects some of them does not. */}
          <div className="cursor-text" onClick={() => void (window.getSelection()?.toString() || onEdit())}>
            <NoteBody body={note.body} />
          </div>
          <button type="button" data-note-edit onClick={onEdit} {...tip([BUTTONS.edit])} className={EDIT}>
            {BUTTONS.edit}
          </button>
        </div>
      ) : null}
    </li>
  );
}

export function RecordNotes({ record, lookup, card }: Props) {
  const notes = useRecordNotes(record);
  const scenario = useNotesStore((s) => s.scenario);
  const clock = useMoment();
  // The window prints the record's time in its first line, so a row leaves that time out.
  const at = lookup(record)?.time ?? null;
  const own = at === null ? null : clock(at);
  const written = usePivotStore((s) => s.windows.find((w): w is NoteWindowState => w.kind === "note" && w.inside === card));
  // A note that began here keeps its place at the foot; a stored one takes the place of its row.
  const last = written !== undefined && (written.seed !== null || !notes.some((n) => n.id === written.noteId));
  const edit = (noteId: string) => usePivotStore.getState().openNote({ noteId }, undefined, card);

  // A new note takes the record's own time (the playhead when the record has none).
  function write(): void {
    if (scenario === null) return;
    const time = noteTimeFor(lookup(record), usePlayhead.getState().playhead);
    usePivotStore.getState().openNote({ seed: { scenario, time, link: record } }, undefined, card);
  }

  const editor = written ? (
    <li key={written.id}>
      <NoteWindow window={written} />
    </li>
  ) : null;
  // One list for rows and editor: an element keeps its state only while it stays in one list, and the
  // editor holds words that are nowhere else (also when its note has been taken out of the store).
  const rows = notes.flatMap((n) => {
    if (written && n.id === written.noteId) return last ? [] : [editor];
    return [<NoteRow key={n.id} note={n} clock={clock} own={own} onEdit={() => edit(n.id)} />];
  });
  if (last) rows.push(editor);

  return (
    <div className="flex flex-col gap-1">
      {rows.length > 0 ? <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{rows}</ul> : null}
      {written && written.noteId === null ? null : (
        <button type="button" data-write aria-label={ADD_ON_RECORD.name} disabled={scenario === null} onClick={write} {...tip([ADD_ON_RECORD.name])} className={WRITE}>
          {ADD_ON_RECORD.visible}
        </button>
      )}
    </div>
  );
}
