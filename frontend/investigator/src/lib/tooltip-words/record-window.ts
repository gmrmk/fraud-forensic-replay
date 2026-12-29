// frontend/investigator/src/lib/tooltip-words/record-window.ts
// Every sentence the record's own window and its opener in the Inspector's header print.
// Labels are plain names of at most three words; each
// tooltip and state line is one sentence that says what a thing is or what a press does. None states a
// conclusion about a case. "Add a note at the playhead." is not here: the window reuses `ADD_ROW` of
// `notes.ts`. The words of the list of reasons come last.
import { CATEGORY_ADD } from "./notes";

/** The Inspector's lens button: its name and its tooltip. */
export const OPENER = {
  name: "Open your mark",
  tip: "Open your window for this record, with its pin, your mark and your notes.",
} as const;

/** The window's title and its dialog name: the record's own id, then "Your mark". */
export const WINDOW_TITLE = (id: string): string => `${id}, Your mark`;

/**
 * The frame's pin button is the record's pin. Keyed by the record's CURRENT state: `unpinned` is the
 * wording while the record is not pinned (a press pins it), `pinned` while it is (a press unpins it).
 */
export const PIN = {
  unpinned: {
    name: "Pin the record",
    tip: "Pin the record so it stays drawn, leads your marks and keeps this window open.",
  },
  pinned: {
    name: "Unpin the record",
    tip: "Unpin the record; the next window opened then replaces this one.",
  },
} as const;

/** The group of the three buttons PASS, FAIL and WAITING. */
export const GROUP = {
  name: "Your mark",
  tip: "Your own mark on this record, which the app never sets.",
} as const;

/** An unheld button's tooltip; `word` is one of `DISPOSITION_WORD`. */
export const pressTip = (word: string): string => `Mark this record ${word}.`;

/** The held button's tooltip. */
export const heldTip = (word: string): string => `Your mark is ${word}; press again to clear it.`;

/** The window's first line when the lookup finds no record. */
export const MISSING = "This record is not in the data.";

/** The card's foot: the record's place in a path, and the arrows to the stops beside it. */
export const STOP = {
  position: (n: number, total: number): string => `Stop ${n} of ${total}`,
  /** Only a path the investigator made is theirs; one of the data goes by its name. */
  path: (name: string, own = true): string => (own ? `Your path, ${name}` : name),
  previous: { name: "Previous stop", tip: "Go to the stop before this one.", none: "This is the first stop." },
  next: { name: "Next stop", tip: "Go to the stop after this one.", none: "This is the last stop." },
} as const;

/** The card's foot: the way to the whole record. */
export const ALL_FIELDS = { name: "All fields", tip: "Show every field of this record in the Inspector." } as const;

/** The window's status line after a refused press. */
export const STATUS = {
  backingFailed: "Not saved.",
  limitReached: "Not saved: this scenario is at its limit of marked records.",
  refused: "Not saved: refused.",
  /** The typing field's own limit line (the typed list holds 100 names in all). */
  categoryLimit: "Not saved: the list is at its limit of reasons.",
} as const;

// ---- The reason of a FAIL ----
// The store calls it a category and the person reads a reason. A typed one belongs to every story, so no
// word below names one scenario. The field's two buttons are those of `notes.ts` (`CATEGORY_FIELD_BUTTONS`).

/** The row's label, and the trigger's name. */
export const FAIL_CATEGORY = { name: "Reason", tip: "The reason of your FAIL mark." } as const;

/** The list's last row. */
export const TYPE_ROW = { name: "Add a reason", tip: "Type a reason of your own." } as const;

/** The field for a reason of one's own: its name and the lines of a refusal. */
export const REASON_ADD = {
  field: "New reason",
  exists: "This reason exists already.",
  card: CATEGORY_ADD.card,
  tooLong: CATEGORY_ADD.tooLong,
} as const;

/** A row of the story's own failing words (the outcome of a FAIL decision in the data). */
export const STORY_WORD_TIP = "An outcome word of a FAIL decision in the data.";

/** A row of a reason the investigator typed. */
export const TYPED_TIP = "A reason you typed.";

/** The chosen row, in place of its origin line. */
export const CHOSEN_TIP = "Your chosen reason; press again to clear it.";

/** The trigger's value while no reason is chosen: what a press on it does. */
export const NONE_CHOSEN = "Choose a reason";

/** The typing field's and its two buttons' tooltips. */
export const FIELD_TIP = "A new reason in your own words.";
export const ADD_TIP = "Add this name to the list and choose it.";
export const CANCEL_TIP = "Close the field and keep the list as it is.";
