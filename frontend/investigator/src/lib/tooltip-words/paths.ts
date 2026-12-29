/**
 * The words of the paths: every label, tooltip and accessible name of the side Paths of the left
 * list, the drawing strip, the circles and the plates, in one place for every builder of the piece (PLAN-path part 7).
 * A label is a plain name of at most three words; a fixed tooltip is one sentence. A builder returns a
 * first line that is a name (no full stop) and, where a second line is shown, a value.
 *
 * Words only: nothing here holds state, reads a store or a clock, or states a conclusion about a case.
 * A record's own words (a kind's manifest label, a headline) and a time already worded come in as
 * arguments, so no word of one story is written here.
 */

export const PATH_WORDS = {
  labels: {
    newPath: "New path",
    joinPinned: "Join pinned",
    /** In place of the rows, in a story whose data holds no path and with none of his own. */
    noPaths: "No paths",
    recordNotFound: "Record not found",
    rename: "Rename",
    /** The rename field's accessible name. */
    pathName: "Path name",
    save: "Save",
    renameCancel: "Cancel",
    notSaved: "Not saved",
    remove: "Remove",
    removeAsk: "Remove this path?",
    removeConfirm: "Remove",
    keep: "Keep",
    notRemoved: "Not removed",
    addStop: "Add stop",
    done: "Done",
    cancel: "Cancel",
    discard: "Discard",
    keepDrawing: "Keep drawing",
  },
  tips: {
    newPath: "Join records into a path of your own.",
    joinPinned: "Join the pinned records into a path, in time order.",
    drawingBusy: "Finish or cancel the path you are drawing.",
    /** Also the strip's "Not saved" reason for a full scenario. Names the store's limit of 20 paths. */
    limit: "This scenario holds 20 paths, the limit.",
    /** The button under the first rows of a long kind. */
    morePaths: "Press to show the rest of these paths.",
    /** The buttons at the ends of the stops of a long path. */
    moreStops: "Press to show more stops of this path.",
    rename: "Rename this path.",
    /** The rename field's tooltip. */
    pathName: "The new name of this path.",
    save: "Save the name.",
    renameCancel: "Keep the old name.",
    nameEmpty: "A path needs a name.",
    nameTaken: "Another path has this name.",
    cardNumber: "The name has a number that looks like a card number.",
    /** Names the name limit of 24 characters. */
    nameTooLong: "The name is longer than 24 characters.",
    nameOther: "The name is not saved.",
    nameGone: "Another window removed this path.",
    remove: "Remove this path.",
    removeConfirm: "Remove the path from this scenario.",
    keep: "Keep this path.",
    notRemoved: "The path is not removed.",
    addStop: "Add the selected record as the next stop.",
    noSelection: "Select a record first.",
    noTime: "This record has no time.",
    alreadyStop: "This record is a stop already.",
    /** Names the limit of 50 stops. */
    fullPath: "This path has 50 stops.",
    done: "Finish this path.",
    needsTwo: "A path needs two stops.",
    notSavedPath: "The path is not saved.",
    cancel: "Stop drawing this path.",
    discard: "Drop this path and its stops.",
    keepDrawing: "Go back to drawing this path.",
    removeStop: "Remove this stop.",
    /** What a press on a stop does, and on a plate that stands for several. */
    goTo: "Press to go there.",
    goToFirst: "Press to go to the first of these stops.",
    /** What a press on the button of a long row of circles does, folded and unfolded. */
    unfold: "Press to show these stops.",
    fold: "Press to show fewer of these stops.",
  },
} as const;

/** The strip's accessible name: "Drawing Path 1". */
export const drawingName = (name: string): string => `Drawing ${name}`;

/** A chip's remove button's accessible name: "Remove stop 2". */
export const removeStopName = (n: number): string => `Remove stop ${n}`;

/** The accessible name of a path's row of circles: "Path 1, your path", or the name alone of a path of the data. */
export const rowName = (name: string, own = true): string => (own ? `${name}, your path` : name);

/** A row's spoken count: "1 stop", "4 stops". */
export const stopsCount = (n: number): string => (n === 1 ? "1 stop" : `${n} stops`);

/** "+3 more": what is left after a list is cut. */
export const moreStops = (n: number): string => `+${n} more`;

/** A row's tooltip: the name and the countries whole, since the row can cut both, and what a press does. `place` is where the path is drawn. */
export const rowTip = (name: string, stops: number, countries: readonly string[], open: boolean, own = true, place = "the map"): string[] =>
  [name, `${own ? "Your path, " : ""}${stopsCount(stops)}.`, countries.join(", "), open ? "Press to close it." : `Press to show its stops here and on ${place}.`].filter(Boolean);

/** The accessible names of the squares: of one path, and of every path of a kind. */
export const lineName = (name: string): string => `Line of ${name}`;
export const linesName = (label: string): string => `Lines of ${label}`;

/** A square's tooltip: its name, then what a press does. */
export const lineSwitchTip = (name: string, on: boolean, place = "the map"): string[] => [name, `Press to ${on ? "hide from" : "show on"} ${place}.`];

const COUNT = new Intl.NumberFormat("en-US");
/** The button under the first rows of a long kind: "Show 77 more". */
export const morePaths = (n: number): string => `Show ${COUNT.format(n)} more`;

/** The buttons at the ends of a long path's stops: "Show 50 earlier", with the true number when fewer are left. */
export const moreStopsAt = (n: number, side: "earlier" | "later"): string => `Show ${COUNT.format(n)} ${side}`;

/**
 * A plate's first tooltip line: which stop or stops it stands for, of how many, in which path.
 * One number: "Stop 2 of 4, Path 1". Two: "Stops 1 and 3 of 4, Path 1". More: "Stops 1, 3 and 5 of 6, Path 1".
 */
export function stopTitle(nums: readonly number[], total: number, pathName: string): string {
  if (nums.length <= 1) return `Stop ${nums[0] ?? 0} of ${total}, ${pathName}`;
  const head = nums.slice(0, -1).join(", ");
  return `Stops ${head} and ${nums[nums.length - 1]} of ${total}, ${pathName}`;
}

/** The face of a plate that stands for several stops: "3 to 6" for three or more that follow each other, else "1, 3". */
export function plateLabel(nums: readonly number[]): string {
  const runs: number[][] = [];
  for (const n of nums) {
    const run = runs.at(-1);
    if (run && run[run.length - 1] === n - 1) run.push(n);
    else runs.push([n]);
  }
  return runs.map((run) => (run.length > 2 ? `${run[0]} to ${run[run.length - 1]}` : run.join(", "))).join(", ");
}

/** The face of the button in a long row of circles: "4 more", or "Fewer" once the row is unfolded. */
export const rowLabel = (more: number): string => (more > 0 ? `${more} more` : "Fewer");

/** A record in words: its kind's label, then its headline. */
export const recordWords = (kindLabel: string, headline: string): string => `${kindLabel}: ${headline}`;

/** A stop's time; `when` is already worded by the clock form in force. */
export const timeLine = (when: string): string => `Time: ${when}`;

/** The decision he gave a stop's record, in the words of its mark: "You marked this FAIL, Card testing." */
export const markedLine = (word: string): string => `You marked this ${word}.`;

/** The way to a stop from the one before it: "From stop 1: 9h 41m, 6,534 mi". */
export const fromStop = (n: number, way: string): string => `From stop ${n}: ${way}`;

/** The globe line's tooltip: the path (`own`: the investigator made it), the two stops the stretch joins, then how long and how far, when it can be said. */
export const lineTip = (pathName: string, from: number, to: number, way: string, own = true): string[] =>
  [own ? `Your path, ${pathName}` : pathName, `Stop ${from} to stop ${to}`, way].filter(Boolean);

/** A chip's tooltip: its stop, then its record in words. */
export const chipTip = (n: number, words: string): string[] => [`Stop ${n}`, words];

/** One numbered line of a list of stops: "2 Login: 192.0.2.7". */
export const stopLine = (n: number, words: string): string => `${n} ${words}`;

/** The strip's label for the stops it does not show as chips: "+3". */
export const hiddenLabel = (n: number): string => `+${n}`;

/** How many numbered lines a hidden-chips tooltip or a merged plate's tooltip lists. */
const LISTED = 8;

/**
 * The tooltip of the strip's "+N": `words[i]` is the record of stop i + 1, in order. A heading line,
 * then one numbered line for each of the first eight, then "+M more" for the rest.
 */
export function hiddenChips(words: readonly string[]): string[] {
  const lines = [`Stops 1 to ${words.length}`, ...words.slice(0, LISTED).map((w, i) => stopLine(i + 1, w))];
  if (words.length > LISTED) lines.push(moreStops(words.length - LISTED));
  return lines;
}
