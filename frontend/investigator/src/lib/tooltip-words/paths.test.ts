/**
 * The words of the investigator's paths: every string of PLAN-path part 7 is pinned, labels are at most
 * three words, a fixed tooltip is one sentence of at most twenty words, a builder's first line is a name
 * with no full stop, no string holds a dash character or a conclusion word, and the numbers a sentence
 * names agree with the limits the store enforces.
 */
import { describe, it, expect } from "vitest";
import { MARK_LIMITS } from "../marks/types";
import {
  PATH_WORDS,
  chipTip,
  drawingName,
  fromStop,
  hiddenChips,
  hiddenLabel,
  lineName,
  lineSwitchTip,
  lineTip,
  linesName,
  markedLine,
  morePaths,
  moreStops,
  moreStopsAt,
  plateLabel,
  recordWords,
  removeStopName,
  rowLabel,
  rowName,
  rowTip,
  stopLine,
  stopTitle,
  stopsCount,
  timeLine,
} from "./paths";

// The dash characters are built from code points so this file holds none of them.
const EN = String.fromCodePoint(0x2013);
const EM = String.fromCodePoint(0x2014);
const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;
const FORBIDDEN = ["fraud", "suspicious", "cause", "risk", "guilty", "attack", "chance"];

const fixed = (): string[] => [...Object.values(PATH_WORDS.labels), ...Object.values(PATH_WORDS.tips)];

/** Every string the builders can print, for a spread of inputs. */
const built = (): string[] => [
  drawingName("Path 1"),
  removeStopName(2),
  rowName("Path 1"),
  stopsCount(1),
  stopsCount(4),
  ...rowTip("Path 1", 4, ["US", "NG"], false),
  ...rowTip("Path 1", 4, [], true),
  ...rowTip("seat-7259", 7, ["US"], false, false),
  ...lineSwitchTip("Line of Path 1", true),
  ...lineSwitchTip("Line of Path 1", false),
  ...rowTip("Transfer", 12, [], false, false, "the Timeline"),
  ...lineSwitchTip("Line of Transfer", true, "the Timeline"),
  linesName("Console login"),
  morePaths(77),
  moreStopsAt(50, "earlier"),
  stopTitle([2], 4, "Path 1"),
  stopTitle([1, 3], 4, "Path 1"),
  stopTitle([1, 3, 5], 6, "Path 1"),
  plateLabel([1, 3]),
  recordWords("Sign-in", "192.0.2.7"),
  timeLine("May 3, 10:20"),
  markedLine("FAIL, Card testing"),
  fromStop(1, "9h 41m, 6,534 mi"),
  ...lineTip("Path 1", 1, 3, "9h 41m, 6,534 mi"),
  ...chipTip(2, "Sign-in: 192.0.2.7"),
  stopLine(2, "Sign-in: 192.0.2.7"),
  moreStops(3),
  rowLabel(4),
  rowLabel(0),
  hiddenLabel(3),
  ...hiddenChips(["a: 1", "b: 2", "c: 3"]),
];

describe("the words of the investigator's paths", () => {
  it("pins every label of part 7", () => {
    expect(PATH_WORDS.labels).toEqual({
      newPath: "New path",
      joinPinned: "Join pinned",
      noPaths: "No paths",
      recordNotFound: "Record not found",
      rename: "Rename",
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
    });
  });

  it("pins every tooltip sentence of part 7", () => {
    expect(PATH_WORDS.tips).toEqual({
      newPath: "Join records into a path of your own.",
      joinPinned: "Join the pinned records into a path, in time order.",
      drawingBusy: "Finish or cancel the path you are drawing.",
      limit: "This scenario holds 20 paths, the limit.",
      morePaths: "Press to show the rest of these paths.",
      moreStops: "Press to show more stops of this path.",
      rename: "Rename this path.",
      pathName: "The new name of this path.",
      save: "Save the name.",
      renameCancel: "Keep the old name.",
      nameEmpty: "A path needs a name.",
      nameTaken: "Another path has this name.",
      cardNumber: "The name has a number that looks like a card number.",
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
      fullPath: "This path has 50 stops.",
      done: "Finish this path.",
      needsTwo: "A path needs two stops.",
      notSavedPath: "The path is not saved.",
      cancel: "Stop drawing this path.",
      discard: "Drop this path and its stops.",
      keepDrawing: "Go back to drawing this path.",
      removeStop: "Remove this stop.",
      goTo: "Press to go there.",
      goToFirst: "Press to go to the first of these stops.",
      unfold: "Press to show these stops.",
      fold: "Press to show fewer of these stops.",
    });
  });

  it("every label is at most three words", () => {
    for (const label of Object.values(PATH_WORDS.labels)) expect(words(label), label).toBeLessThanOrEqual(3);
  });

  it("every fixed tooltip is one sentence of at most twenty words, ending with a full stop", () => {
    for (const tip of Object.values(PATH_WORDS.tips)) {
      expect(tip.endsWith("."), tip).toBe(true);
      expect(tip.slice(0, -1).includes("."), tip).toBe(false);
      expect(tip.includes("\n"), tip).toBe(false);
      expect(words(tip), tip).toBeLessThanOrEqual(20);
    }
  });

  it("the sentences that name a number agree with the limits", () => {
    expect(PATH_WORDS.tips.limit).toBe(`This scenario holds ${MARK_LIMITS.pathsPerScenario} paths, the limit.`);
    expect(PATH_WORDS.tips.nameTooLong).toBe(`The name is longer than ${MARK_LIMITS.nameChars} characters.`);
    expect(PATH_WORDS.tips.fullPath).toBe(`This path has ${MARK_LIMITS.stopsMax} stops.`);
    expect(MARK_LIMITS.stopsMin).toBe(2);
  });

  it("holds no dash character and no conclusion word in any string, fixed or built", () => {
    for (const s of [...fixed(), ...built()]) {
      expect(s.includes(EN), s).toBe(false);
      expect(s.includes(EM), s).toBe(false);
    }
    for (const s of fixed()) for (const w of FORBIDDEN) expect(s.toLowerCase().includes(w), `${w} in ${s}`).toBe(false);
  });

  it("the stop title names the stop or the stops, the number of stops and the path", () => {
    expect(stopTitle([2], 4, "Path 1")).toBe("Stop 2 of 4, Path 1");
    expect(stopTitle([1, 3], 4, "Path 1")).toBe("Stops 1 and 3 of 4, Path 1");
    expect(stopTitle([1, 3, 5], 6, "Path 1")).toBe("Stops 1, 3 and 5 of 6, Path 1");
  });

  it("the plate label shortens three or more numbers that follow each other, and lists the others", () => {
    expect(plateLabel([2])).toBe("2");
    expect(plateLabel([1, 3])).toBe("1, 3");
    expect(plateLabel([3, 4])).toBe("3, 4");
    expect(plateLabel([3, 4, 5, 6])).toBe("3 to 6");
    expect(plateLabel([1, 3, 4, 5, 9])).toBe("1, 3 to 5, 9");
  });

  it("the row's tooltip holds the whole name and every country, whose path it is, and what a press does", () => {
    expect(rowTip("Path 1", 4, ["US", "NG"], false)).toEqual(["Path 1", "Your path, 4 stops.", "US, NG", "Press to show its stops here and on the map."]);
    expect(rowTip("seat-7259", 7, [], true, false)).toEqual(["seat-7259", "7 stops.", "Press to close it."]);
  });

  it("a square is named for the line or the lines it switches, and says what a press does", () => {
    expect(lineSwitchTip(lineName("seat-7259"), true)).toEqual(["Line of seat-7259", "Press to hide from the map."]);
    expect(lineSwitchTip(linesName("Console login"), false)).toEqual(["Lines of Console login", "Press to show on the map."]);
  });

  it("a path without a place is on the Timeline and not on the map", () => {
    expect(rowTip("Transfer", 12, [], false, false, "the Timeline").at(-1)).toBe("Press to show its stops here and on the Timeline.");
    expect(lineSwitchTip("Line of Transfer", true, "the Timeline")).toEqual(["Line of Transfer", "Press to hide from the Timeline."]);
  });

  it("the buttons of a long list say how many they bring", () => {
    expect(morePaths(1177)).toBe("Show 1,177 more");
    expect(moreStopsAt(37, "later")).toBe("Show 37 later");
  });

  it("calls the map the map on either shape: no string, fixed or built, holds the word globe", () => {
    for (const s of [...fixed(), ...built()]) expect(s, s).not.toMatch(/globe/i);
  });

  it("the line's tooltip reads the path, the two stops, and how long and how far when that is known", () => {
    expect(lineTip("Path 1", 1, 3, "9h 41m, 6,534 mi")).toEqual(["Your path, Path 1", "Stop 1 to stop 3", "9h 41m, 6,534 mi"]);
    expect(lineTip("Path 1", 1, 3, "")).toEqual(["Your path, Path 1", "Stop 1 to stop 3"]);
  });

  it("calls only a path the investigator made theirs: a path of the data goes by its name", () => {
    expect(lineTip("seat-7259", 1, 2, "", false)).toEqual(["seat-7259", "Stop 1 to stop 2"]);
    expect(rowName("seat-7259", false)).toBe("seat-7259");
  });

  it("the small builders", () => {
    expect(drawingName("Path 1")).toBe("Drawing Path 1");
    expect(removeStopName(2)).toBe("Remove stop 2");
    expect(rowName("Path 1")).toBe("Path 1, your path");
    expect(stopsCount(1)).toBe("1 stop");
    expect(stopsCount(4)).toBe("4 stops");
    expect(recordWords("Sign-in", "192.0.2.7")).toBe("Sign-in: 192.0.2.7");
    expect(timeLine("May 3, 10:20")).toBe("Time: May 3, 10:20");
    expect(chipTip(2, "Sign-in: 192.0.2.7")).toEqual(["Stop 2", "Sign-in: 192.0.2.7"]);
    expect(stopLine(2, "Sign-in: 192.0.2.7")).toBe("2 Sign-in: 192.0.2.7");
    expect(moreStops(3)).toBe("+3 more");
    expect(hiddenLabel(3)).toBe("+3");
    expect(rowLabel(4)).toBe("4 more");
    expect(rowLabel(0)).toBe("Fewer");
  });

  it("the chips hidden past four stops: one heading line, then one numbered line each, eight at most", () => {
    expect(hiddenChips(["a: 1", "b: 2"])).toEqual(["Stops 1 to 2", "1 a: 1", "2 b: 2"]);
    const many = Array.from({ length: 11 }, (_, i) => `k: ${i + 1}`);
    const lines = hiddenChips(many);
    expect(lines[0]).toBe("Stops 1 to 11");
    expect(lines).toHaveLength(1 + 8 + 1);
    expect(lines[8]).toBe("8 k: 8");
    expect(lines[9]).toBe("+3 more");
  });

  it("a builder's first line is a name: no full stop", () => {
    for (const first of [
      stopTitle([2], 4, "Path 1"),
      stopTitle([1, 3], 4, "Path 1"),
      lineTip("Path 1", 1, 3, "9h 41m, 6,534 mi")[0],
      chipTip(2, "Sign-in: 192.0.2.7")[0],
    ]) {
      expect(first.includes("."), first).toBe(false);
    }
  });
});
