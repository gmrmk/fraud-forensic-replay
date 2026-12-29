/**
 * The tag menu's words, pinned as literals. Every name is at most six words (a name that carries a value counts
 * its fixed part), every tooltip is one sentence, no string holds a long dash (built from code points here), and
 * none holds a stem of the conclusion list. The strings the menu reuses (GROUP, pressTip, heldTip, the reason
 * rows, the STATUS lines, the drawing strip's refusals) are not repeated in this module.
 */
import { describe, expect, it } from "vitest";
import * as W from "./tag-menu";

const DASHES = [String.fromCharCode(0x2013), String.fromCharCode(0x2014)];
/** A word on screen never states a conclusion about a record. */
const STEMS = ["fraud", "suspicious", "takeover", "compromised", "stolen", "attack", "abuse", "malicious", "anomal", "unusual", "risk", "threat", "bot"];

const words = (s: string): number => s.trim().split(/\s+/).length;
/** One sentence: one terminal period, no newline, and any clause inside it joined by a semicolon. */
const oneSentence = (s: string): boolean => /^[^.\n]+\.$/.test(s);

const NAMES = [
  W.PIN_ROW,
  W.BACK_ROW,
  W.WRITE_ROW.first,
  W.WRITE_ROW.another,
  W.FIELDS_ROW,
  W.PATH_ROW.addToNew,
  W.PATH_ROW.outOfNew,
  W.PATH_ROW.start,
  W.PATH_ROW.choose,
  W.LIST_NAME,
];
const TIPS = [
  W.HEAD_TIP,
  W.MORE_TIP,
  ...Object.values(W.BACK_TIP),
  W.WRITE_TIP,
  W.FIELDS_TIP,
  W.PIN_TIP.pin,
  W.PIN_TIP.unpin,
  ...Object.values(W.PATH_ROW_TIP),
  ...Object.values(W.PATH_WHY),
  W.LIST_ROW_TIP,
];

const everyString = (): string[] => [
  W.MENU_NAME("Key event: key viewed"),
  W.timeLine("10:04:11"),
  W.notesLine(2),
  W.moreRow(30),
  W.PATH_ROW.addTo("Pump to Lekki"),
  W.PATH_ROW.outOf("Pump to Lekki"),
  ...NAMES,
  ...TIPS,
];

describe("tag menu words", () => {
  it("the menu's accessible name and the head", () => {
    expect(W.MENU_NAME("Key event: key viewed")).toBe("Your mark: Key event: key viewed");
    expect(W.HEAD_TIP).toBe("The record this menu marks.");
    expect(W.timeLine("10:04:11")).toBe("Time: 10:04:11");
    expect(W.notesLine(2)).toBe("Notes: 2");
  });

  it("the pin row", () => {
    expect(W.PIN_ROW).toBe("Pin");
    expect(W.PIN_TIP).toEqual({
      pin: "Pin the record so it stays drawn and leads your marks.",
      unpin: "Unpin the record.",
    });
  });

  it("the rows of the menu", () => {
    expect([W.WRITE_ROW.first, W.WRITE_ROW.another, W.FIELDS_ROW, W.BACK_ROW]).toEqual(["Write a note", "Write another note", "All fields", "Back"]);
    expect(W.moreRow(30)).toBe("30 more at this place");
    expect([W.PATH_ROW.addToNew, W.PATH_ROW.outOfNew, W.PATH_ROW.start, W.PATH_ROW.choose]).toEqual([
      "Add to the new path",
      "Take out of the new path",
      "Start a path here",
      "Add to a path",
    ]);
    expect([W.PATH_ROW.addTo("Pump to Lekki"), W.PATH_ROW.outOf("Pump to Lekki")]).toEqual(["Add to Pump to Lekki", "Take out of Pump to Lekki"]);
    expect(W.PATH_WHY).toEqual({ two: "A path needs two records.", full: "A path holds 50 records." });
  });

  it("the second view's words", () => {
    expect(W.LIST_NAME).toBe("Records here");
    expect(W.LIST_ROW_TIP).toBe("A record here; a press opens its menu.");
  });

  it("holds exactly these exports, so a word added later is added to this test too", () => {
    expect(Object.keys(W).sort()).toEqual(
      [
        "BACK_ROW",
        "BACK_TIP",
        "FIELDS_ROW",
        "FIELDS_TIP",
        "HEAD_TIP",
        "LIST_NAME",
        "LIST_ROW_TIP",
        "MENU_NAME",
        "MORE_TIP",
        "PATH_ROW",
        "PATH_ROW_TIP",
        "PATH_WHY",
        "PIN_ROW",
        "PIN_TIP",
        "WRITE_ROW",
        "WRITE_TIP",
        "moreRow",
        "notesLine",
        "timeLine",
      ].sort(),
    );
  });
});

describe("tag menu words, checked by rule", () => {
  it("every name is at most six words (the menu's name counts its fixed part)", () => {
    expect(words(W.MENU_NAME("").replace(/:\s*$/, ""))).toBeLessThanOrEqual(3);
    for (const n of NAMES) expect(words(n), n).toBeLessThanOrEqual(6);
  });

  it("every tooltip is one sentence", () => {
    for (const s of TIPS) expect(oneSentence(s), s).toBe(true);
  });

  it("a value line is a label, a colon and its value: no sentence, no period", () => {
    for (const s of [W.timeLine("10:04:11"), W.notesLine(2)]) {
      expect(s.includes("."), s).toBe(false);
      expect(s.includes("\n"), s).toBe(false);
    }
  });

  it("no string holds a long dash", () => {
    for (const s of everyString()) for (const d of DASHES) expect(s.includes(d), s).toBe(false);
  });

  it("every string is plain ASCII", () => {
    for (const s of everyString()) expect(/^[\x20-\x7e]*$/.test(s), s).toBe(true);
  });

  it("none holds a stem of a conclusion word", () => {
    for (const s of everyString()) for (const stem of STEMS) expect(s.toLowerCase().includes(stem), `${s} / ${stem}`).toBe(false);
  });
});
