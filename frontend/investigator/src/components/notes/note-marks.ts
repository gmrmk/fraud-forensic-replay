/**
 * The notes' pure parts under the Timeline: the diamond's size, the words of a note's mark, and which
 * notes draw a diamond. No clock, no store, no element. (The investigator's mark of a record, on the
 * globe and under the track, is in `components/marks`.)
 *
 * WHERE THE SQUARE SITS. The square is centred on the track's bottom edge line, so it covers no
 * event lane's centre for any number of lanes.
 */
import { noteLabel } from "../../lib/notes/body";
import { markName, markTip } from "../../lib/tooltip-words/notes";
import type { Note } from "../../lib/notes/types";
import type { RecordInfo, RecordLookup } from "./record-lookup";

/** The hit button of a mark's square, in px. */
export const HIT_PX = 14;

/** The accessible name and the tooltip lines of a Timeline mark (T1). `time` is the clock's text. */
export function timelineMarkWords(note: Note, time: string, info: RecordInfo | null) {
  const label = noteLabel(note);
  return {
    name: markName(note.category, label, time),
    lines: markTip({
      category: note.category,
      label,
      time,
      decision: note.decision,
      link: note.link ? { kind: note.link.kind, headline: info?.headline ?? note.link.id } : null,
    }),
  };
}

/**
 * The notes with no record (`link` null): the Timeline draws each as today's diamond with its own
 * check or cross cut out, and the globe draws none. `_lookup` is in the signature the marks plan
 * fixed for both helpers and is not read: whether a link's record is found makes a note plain, not free.
 */
export function freeNotes(notes: readonly Note[], _lookup: RecordLookup | null): Note[] {
  return notes.filter((n) => n.link === null);
}

/**
 * The linked notes the Timeline draws as a plain diamond at the note's own time, with no check or
 * cross: those whose record the lookup does not find, whose record has no time, or that link a place
 * (a place has no time). A linked note whose record has a time is carried by that record's mark
 * and draws no diamond. With no lookup every linked note is plain.
 */
export function plainNotes(notes: readonly Note[], lookup: RecordLookup | null): Note[] {
  return notes.filter((n) => {
    if (n.link === null) return false;
    const info = lookup === null ? null : lookup(n.link);
    return info === null || info.time === null;
  });
}
