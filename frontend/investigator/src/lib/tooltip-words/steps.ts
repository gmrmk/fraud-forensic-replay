// The words of the strip's counts. Each returns the lines for `tip()`: what the thing is, then
// what its first number is and what a press does. A tooltip never says what to conclude. The
// sentences follow the Simplified Technical English rules as the Wikipedia article states them, with
// the tags of text-size.ts.

export type StepsPart = "events" | "decisions" | "stops" | "matches";

export function stepsWords(part: StepsPart): string[] {
  if (part === "events") {
    // R3 R4 R6 R7 R8 R9 R11: a description of 10 words, then one imperative of 9.
    return ["Events", "The first number is the last event the playhead passed. Press to make the arrows step through the events."];
  }
  if (part === "stops") {
    // R3 R4 R6 R7 R8 R9 R11: a description of 10 words, then one imperative of 12.
    return ["Stops", "The first number is the last stop the playhead passed. Press to make the arrows step through the stops of the path."];
  }
  if (part === "matches") {
    // R3 R4 R6 R7 R8 R9 R11: a description of 10 words, then one imperative of 9.
    return ["Matches", "The first number is the last match the playhead passed. Press to make the arrows step through the matches."];
  }
  // R3 R4 R6 R7 R8 R9 R11: a description of 10 words, then one imperative of 12.
  return [
    "Decisions",
    "The first number is the last decision the playhead passed. Press to make the arrows step through the decisions of the investigators.",
  ];
}
