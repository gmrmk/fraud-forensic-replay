// The words of the strip's two counts: what each one is, what its first number is, what a press does.
import { describe, expect, it } from "vitest";
import { stepsWords } from "./steps";

describe("the two counts' sentences", () => {
  it("name each count, then say what its first number is and what a press does", () => {
    expect(stepsWords("events")).toEqual([
      "Events",
      "The first number is the last event the playhead passed. Press to make the arrows step through the events.",
    ]);
    expect(stepsWords("decisions")).toEqual([
      "Decisions",
      "The first number is the last decision the playhead passed. Press to make the arrows step through the decisions of the investigators.",
    ]);
    expect(stepsWords("stops")).toEqual([
      "Stops",
      "The first number is the last stop the playhead passed. Press to make the arrows step through the stops of the path.",
    ]);
    expect(stepsWords("matches")).toEqual([
      "Matches",
      "The first number is the last match the playhead passed. Press to make the arrows step through the matches.",
    ]);
  });

  it("keep every sentence at 20 words or fewer, with no dash and no word that says what to conclude", () => {
    for (const part of ["events", "decisions", "stops", "matches"] as const) {
      const [, line] = stepsWords(part);
      for (const sentence of line.split(/(?<=\.)\s+/)) expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(20);
      expect(line).not.toMatch(new RegExp("[" + String.fromCharCode(0x2013, 0x2014) + "]|\\b(should|would|could|may|might|can|will|must|fraud|suspect|risk)\\b"));
    }
  });
});
