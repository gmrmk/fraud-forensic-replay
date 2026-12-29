/** The words of the left panel's two lists: pinned, plain, without a dash or a dot between words. */
import { describe, expect, it } from "vitest";
import { YOURS_WORDS, freeName } from "./yours";

const all = [...Object.values(YOURS_WORDS).flat(), freeName("8:00 AM")];
// Built from code points, so this file holds none of them.
const BANNED = new RegExp(`[${String.fromCharCode(0x2013, 0x2014, 0x00b7, 0x2022)}]`);

describe("Yours words", () => {
  it("pins the labels", () => {
    expect([YOURS_WORDS.history, YOURS_WORDS.yours, YOURS_WORDS.write, YOURS_WORDS.open, YOURS_WORDS.fold]).toEqual(["Activity History", "Yours", "Write a note", "Open the list", "Fold the list"]);
    expect(freeName("8:00 AM")).toBe("Note without a record, 8:00 AM");
  });

  it("speaks of the time shown, not of the playhead", () => {
    expect(YOURS_WORDS.historyTip[1]).toBe("The latest events up to the time shown. Press to show them.");
    for (const s of all) expect(s).not.toMatch(/playhead/i);
  });

  it("no string holds a dash or a dot that joins", () => {
    for (const s of all) expect(s).not.toMatch(BANNED);
  });
});
