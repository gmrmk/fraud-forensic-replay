// frontend/investigator/src/lib/tooltip-words/lane.test.ts
// The sentences a lane says about itself. A tooltip says what a thing is and its
// values, never what to conclude. Every sentence follows the writing rules the Wikipedia article on
// Simplified Technical English states: the checks below are the part
// of those rules that a script can see (R4 to R9 and R11). The dictionary (R1) is not checked.
// The fixtures are generic: no word of one pack lives here.
import { describe, expect, it } from "vitest";
import type { LaneModel } from "../timeline-lanes";
import { LANE_PART, laneBarWords, laneFoldWords } from "./lane";

/** A title line (a name) and a value line (one that begins with its hour) are labels, not sentences.
 *  The rest of a tooltip is sentences, one to a line or several to a line. */
const sentencesOf = (lines: readonly string[]): string[] =>
  lines
    .slice(1)
    .filter((line) => !line.startsWith(HOURS))
    .flatMap((line) => line.split(/(?<=\.)\s+/))
    .filter((s) => s.trim() !== "");

const wordCount = (s: string): number => s.trim().split(/\s+/).length;

/** The script's part of the rules. Returns the problems of one sentence. */
function problems(sentence: string): string[] {
  const out: string[] = [];
  const instruction = /^Press\b/.test(sentence);
  if (wordCount(sentence) > (instruction ? 20 : 25)) out.push("R8 length");
  if (!/[.]$/.test(sentence)) out.push("R9 no full stop");
  if (/\b\w+ing\b/i.test(sentence)) out.push("R6 -ing form");
  if (/\b(is|are|was|were|be|been|being)\s+\w+(ed|en)\b/i.test(sentence)) out.push("R7 passive");
  if (/\b(would|could|should|might|shall|can|must|may|has|have|had|do|does|did)\b/i.test(sentence)) out.push("R4 R5 verb form");
  if (instruction && /\b(and|then)\b/i.test(sentence)) out.push("R11 two instructions");
  return out;
}

const NAME = "Parcel, Weight";
const HOURS = "Mon, Jun 8 at 5:00 PM to 6:00 PM";
const HOUR = 3_600_000;

/** A lane of hourly bars in kg, none of them over the plot's top. */
const lane = (over: Partial<LaneModel> = {}): LaneModel => ({
  id: "parcel",
  kind: "parcel",
  nodeLabel: "Parcel",
  label: "Weight",
  unit: "kg",
  palette: "",
  bars: [],
  step: HOUR,
  scale: { top: 540, max: 540, above: 0 },
  decimals: 0,
  peak: { t: 0, value: 0, height: 0, cut: false },
  ...over,
});
const cut = (above: number): LaneModel => lane({ scale: { top: 540, max: 3600, above } });

describe("laneFoldWords", () => {
  it("gives the name, the unit, what a bar adds, the plot's range and one instruction, chosen by state", () => {
    expect(laneFoldWords(lane(), undefined, true)).toEqual([
      NAME,
      "The unit is kg.",
      "Each bar adds the values of all rows in one hour.",
      "The plot runs from 0 to 540.",
      "Press to fold the lane.",
    ]);
    expect(laneFoldWords(lane(), undefined, false)).toEqual([...laneFoldWords(lane(), undefined, true).slice(0, -1), "Press to open the lane."]);
  });

  it("names the soloed row and does not say that all rows are added", () => {
    const text = laneFoldWords(lane(), "Acme Co", true).join(" ");
    expect(text).toContain("Each bar shows the values of Acme Co alone in one hour.");
    expect(text).not.toMatch(/all rows/i);
  });

  it("does not say that a lane of highest values adds them", () => {
    const most = lane({ aggregate: "max" });
    expect(laneFoldWords(most, undefined, true)).toContain("Each bar shows the highest value of all rows in one hour.");
    expect(laneFoldWords(most, "Acme Co", true)).toContain("Each bar shows the highest value of Acme Co alone in one hour.");
  });

  it("says the step in words, and drops the unit line for a lane whose unit adds no word", () => {
    expect(laneFoldWords(lane({ step: 6 * HOUR }), undefined, true).join(" ")).toContain("in 6 hours");
    expect(laneFoldWords(lane({ step: 24 * HOUR }), undefined, true).join(" ")).toContain("in one day");
    expect(laneFoldWords(lane({ unit: "" }), undefined, true).some((l) => l.startsWith("The unit"))).toBe(false);
    expect(laneFoldWords(lane({ unit: "weight" }), undefined, true).some((l) => l.startsWith("The unit"))).toBe(false);
  });

  it("says how many bars are over the top and the largest, only when there are some", () => {
    expect(laneFoldWords(lane(), undefined, true).join(" ")).not.toMatch(/over that/);
    expect(laneFoldWords(cut(6), undefined, true)).toContain("6 bars are over that. The plot cuts them. The largest bar is 3,600.");
    expect(laneFoldWords(cut(1), undefined, false)).toContain("1 bar is over that. The plot cuts it. The largest bar is 3,600.");
  });

  it("names its part for the accessible name's tail, and the key word of a dismissal is not in it", () => {
    expect(LANE_PART).toBe("the lane");
    // The key's name is built from two halves, so that no file holds the word.
    expect(laneFoldWords(cut(6), undefined, false).join(" ")).not.toMatch(new RegExp(["Esc", "ape"].join(""), "i"));
  });
});

describe("laneBarWords", () => {
  it("gives the lane's name, the row, the hour and the amount", () => {
    expect(laneBarWords(NAME, undefined, HOURS, "1,200 kg", null)).toEqual([NAME, "All rows", `${HOURS}, 1,200 kg`]);
    expect(laneBarWords(NAME, "Acme Co", HOURS, "1 kg", null)[1]).toBe("Acme Co");
  });

  it("says in a sentence that a cut bar is cut, with the top", () => {
    expect(laneBarWords(NAME, undefined, HOURS, "3,600 kg", "540 kg").at(-1)).toBe("The plot cuts this bar at 540 kg.");
  });
});

describe("the writing rules a script can check", () => {
  const cutLine = laneBarWords(NAME, undefined, HOURS, "3,600 kg", "540 kg").at(-1) ?? "";
  // Each call's title line is its first line, so a call's lines are checked one call at a time.
  const calls = [
    laneFoldWords(lane(), undefined, true),
    laneFoldWords(cut(6), undefined, false),
    laneFoldWords(cut(1), "Acme Co", true),
    laneFoldWords(lane({ unit: "", step: 24 * HOUR, aggregate: "max" }), "Acme Co", false),
    laneFoldWords(lane({ aggregate: "max" }), undefined, true),
    ["", cutLine],
  ];

  it("finds sentences to check", () => {
    expect(sentencesOf(laneFoldWords(lane(), undefined, true))).toHaveLength(4);
    expect(sentencesOf(laneFoldWords(cut(6), undefined, true))).toHaveLength(7);
  });

  it("holds every sentence to R4 to R9 and R11, and the check sees a fault", () => {
    const found = calls.flatMap((c) => sentencesOf(c)).flatMap((s) => problems(s).map((p) => `${p}: ${s}`));
    expect(found).toEqual([]);
    expect(problems("The playhead is moved by the user and moving.")).toEqual(["R6 -ing form", "R7 passive"]);
  });

  it("uses no dash and holds no word of one pack", () => {
    const dashes = [String.fromCharCode(0x2013), String.fromCharCode(0x2014)];
    for (const line of calls.flat()) {
      for (const dash of dashes) expect(line).not.toContain(dash);
      expect(line.toLowerCase()).not.toMatch(/usage|spend|usd/);
    }
  });
});
