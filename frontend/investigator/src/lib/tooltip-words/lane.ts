// frontend/investigator/src/lib/tooltip-words/lane.ts
// The sentences a lane says about itself. Each function
// returns the lines for `tip()`: a title line first, then its values or sentences. A tooltip never
// says what to conclude. The lane, the soloed row and every figure are arguments, so no word of one
// pack is written here.
//
// Every sentence follows the Simplified Technical English writing
// rules as the Wikipedia article states them. A tag beside a sentence lists the rules it meets:
//   R3 no noun cluster of more than three words      R4 and R5 simple present only, no auxiliary
//   R6 no -ing form                                  R7 active voice
//   R8 at most 20 words in an instruction, 25 in a description
//   R9 a subject, a verb and its articles            R11 one instruction in a sentence
// R1 (the approved dictionary) and R2 are not checked: the dictionary is not at hand. The title
// line (a name) and the value line (an hour and an amount) are labels and not sentences.

import { amount } from "../time-words";
import { laneHeadParts, laneTitle, type LaneModel } from "../timeline-lanes";
import { stepWords } from "./rows-small";

/** What a press on the folded lane's button opens, in words for `foldTail`. R3 R9: a noun phrase
 *  of two words, with its article. */
export const LANE_PART = "the lane";

/** The lane's button, open or folded. The lane prints its name alone, so its unit, what a bar is and
 *  the plot's range are said here, and in the button's description, which a keyboard reaches by focus.
 *  `whose` is the name of the one row shown alone, if there is one: the words then do not say that all
 *  rows are added. `open` picks the one instruction. */
export function laneFoldWords(lane: LaneModel, whose: string | undefined, open: boolean): string[] {
  const { unit } = laneHeadParts(lane);
  const { top, above, max } = lane.scale;
  const step = stepWords(lane.step);
  const largest = lane.aggregate === "max";
  const one = above === 1;
  return [
    laneTitle(lane),
    // R4 R6 R7 R8 R9: simple present, 4 words.
    unit ? `The unit is ${unit}.` : "",
    // R3 R4 R6 R7 R8 R9: simple present, active, 12 words at most, plus the row's name.
    whose
      ? `Each bar shows the ${largest ? "highest value" : "values"} of ${whose} alone in ${step}.`
      : `Each bar ${largest ? "shows the highest value" : "adds the values"} of all rows in ${step}.`,
    // R4 R6 R7 R8 R9: simple present, active, 7 words with the figure.
    `The plot runs from 0 to ${amount(top, "")}.`,
    // R4 R6 R7 R8 R9 R11: three short sentences in simple present, none with an -ing form or a passive.
    above > 0 ? `${above} ${one ? "bar is" : "bars are"} over that. The plot cuts ${one ? "it" : "them"}. The largest bar is ${amount(max, "")}.` : "",
    // R2 R4 R8 R9 R11: one imperative, 5 words.
    open ? "Press to fold the lane." : "Press to open the lane.",
  ].filter((line) => line !== "");
}

/** One bar: the lane's name, the row (one row's name, or all rows), the hour and the amount, and a
 *  sentence when the plot cuts the bar at `cutTop`. `hour` is the hour as the clock's form writes
 *  it and `value` the amount with its unit. */
export function laneBarWords(name: string, whose: string | undefined, hour: string, value: string, cutTop: string | null): string[] {
  return [
    name,
    whose ?? "All rows",
    `${hour}, ${value}`,
    // R4 R6 R7 R8 R9: simple present, active, 9 words and the figure.
    cutTop ? `The plot cuts this bar at ${cutTop}.` : "",
  ].filter((line) => line !== "");
}
