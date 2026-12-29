/**
 * The words of the left panel's two lists, the story's latest events and the investigator's own work. A tooltip says
 * what a thing is and what a press does; no word here states a conclusion about a case.
 *
 * The words of a stop (its tooltip and its name) come from `plate-words`, which the globe and the bar use too.
 */
export const YOURS_WORDS = {
  history: "Activity History",
  yours: "Yours",
  write: "Write a note",
  /** What the block's button shows. The whole action is its name: on the line of the time there is no room for it. */
  writeShort: "Write",
  /** The chevron. */
  open: "Open the list",
  fold: "Fold the list",
  historyTip: ["Activity History", "The latest events up to the time shown. Press to show them."],
  yoursTip: ["Yours", "The stops of your path, your other marked records and your notes. Press to show them."],
  pathTip: ["The path that is shown. Press to choose another."],
  otherTip: ["A path you made. Press to show it."],
  writeTip: ["Write a note about this record."],
  freeTip: ["A note without a record.", "Press to open it."],
} as const;

export const freeName = (time: string): string => `Note without a record, ${time}`;
