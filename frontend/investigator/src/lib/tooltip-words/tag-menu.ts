// Every sentence the right-click menu on a record adds. Names are plain words; each tooltip is one sentence that
// says what a thing is or what a press does; none states a conclusion about a record or a person. The strings the
// menu reuses are not repeated here: the group of three buttons (`GROUP`), each button's press and held tooltips
// (`pressTip`, `heldTip`), the reason rows (`FAIL_CATEGORY` and its neighbours), the refusal lines (`STATUS`,
// through `statusWord`) and the sentences the drawing strip has for the same refusals (`PATH_WORDS`).
//
// What this file does not do: it holds no component and no logic beyond joining a value into a line.

/** The menu's accessible name: the fixed name, then the head's own text. */
export const MENU_NAME = (head: string): string => `Your mark: ${head}`;

/** The head's tooltip (its first line); the kind's label and a value line follow it. */
export const HEAD_TIP = "The record this menu marks.";

/** A value line: a time already written in the clock's form. */
export const timeLine = (t: string): string => `Time: ${t}`;

/** A value line: how many notes link the record (shown only above zero). */
export const notesLine = (n: number): string => `Notes: ${n}`;

/** The row under the head when several records stand together, and its tooltip. */
export const moreRow = (n: number): string => `${n} more at this place`;
export const MORE_TIP = "List the other records at this place.";

/** The row at the top of a second view, and of a menu that was picked from the list; its tooltip by where it leads. */
export const BACK_ROW = "Back";
export const BACK_TIP = { menu: "Go back to the menu of the record.", list: "Go back to the list of records." } as const;

export const WRITE_ROW = { first: "Write a note", another: "Write another note" } as const;
/** Its second line is `timeLine` of the note's time. */
export const WRITE_TIP = "Write a note about this record.";

/** The rows that are about the investigator's own paths. */
export const PATH_ROW = {
  addToNew: "Add to the new path",
  outOfNew: "Take out of the new path",
  start: "Start a path here",
  choose: "Add to a path",
  addTo: (name: string): string => `Add to ${name}`,
  outOf: (name: string): string => `Take out of ${name}`,
} as const;

export const PATH_ROW_TIP = {
  add: "Add this record to the path.",
  out: "Take this record out of the path.",
  start: "Draw a new path with this record as its first stop.",
  choose: "Choose the paths this record is in.",
} as const;

export const PATH_WHY = { two: "A path needs two records.", full: "A path holds 50 records." } as const;

/** The pin row's name, and its two tooltips by the record's state; a check says that it is pinned. */
export const PIN_ROW = "Pin";
export const PIN_TIP = {
  pin: "Pin the record so it stays drawn and leads your marks.",
  unpin: "Unpin the record.",
} as const;

export const FIELDS_ROW = "All fields";
export const FIELDS_TIP = "Show every field of this record in the Inspector.";

/** The list of the records under a press or at one place: its name and a row's tooltip. */
export const LIST_NAME = "Records here";
export const LIST_ROW_TIP = "A record here; a press opens its menu.";
