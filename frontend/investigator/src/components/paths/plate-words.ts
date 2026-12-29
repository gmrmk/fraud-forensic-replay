/**
 * The words of a stop, for its circle on the globe and in the bar and for its block in the list: the tooltip's lines
 * and the accessible name. For one stop: its place in the path, its record (the manifest's label for its kind, then
 * its headline), its time, his decision, how long and how far from the stop before, his notes, the pin. For a plate
 * that stands for several: which ones, then one numbered line each (eight at most, then how many more). The last line
 * says what a press does.
 *
 * What this file does not do: it reads no store (the printer of a moment and the facts come in), draws nothing and
 * words no conclusion; every word is built in `lib/tooltip-words/paths` or `lib/trail`, or is the record's or his own.
 */
import type { PathStopView } from "../../lib/marks/select";
import type { RecordRef } from "../../lib/marks/types";
import { noteLabel } from "../../lib/notes/body";
import type { ScenarioNode } from "../../lib/scenarios";
import { PATH_WORDS, fromStop, markedLine, moreStops, stopLine, stopTitle, timeLine } from "../../lib/tooltip-words/paths";
import { PINNED, noteCount } from "../../lib/tooltip-words/your-marks";
import { decisionWord, legOf, legWords, type StopFacts } from "../../lib/trail";
import { stopWords } from "./path-lookup";

export interface PlateWords {
  /** The tooltip, one line each: a name first, then values. */
  lines: string[];
  /** The accessible name. */
  name: string;
}

/** How the page speaks: the manifest's kinds, the clock's form, what he put on a record. */
export interface PlateSay {
  nodes: readonly ScenarioNode[];
  clock: (ms: number) => string;
  facts: (r: RecordRef) => StopFacts;
  /** What a press does, when it does not go to the stop. */
  press?: string;
}

/** How many stops of a merged plate its tooltip lists. */
const LISTED = 8;

/** `at` are the stops the plate stands for, the lowest number first; `path` holds every stop of the path in its order. */
export function plateWords(at: readonly PathStopView[], path: { name: string; stops: readonly PathStopView[] }, say: PlateSay): PlateWords {
  const { nodes, clock, facts } = say;
  const title = stopTitle(at.map((s) => s.n), path.stops.length, path.name);
  if (at.length > 1) {
    const lines = [title, ...at.slice(0, LISTED).map((s) => stopLine(s.n, [stopWords(s, nodes), decisionWord(facts(s.record))].filter(Boolean).join(", ")))];
    const name = lines.slice(0, 2).join(". ");
    if (at.length > LISTED) lines.push(moreStops(at.length - LISTED));
    return { lines: [...lines, say.press ?? PATH_WORDS.tips.goToFirst], name };
  }
  const [stop] = at;
  const { info, n } = stop;
  const held = facts(stop.record);
  const record = stopWords(stop, nodes);
  const word = decisionWord(held);
  const before = n > 1 ? path.stops[n - 2].info : null;
  const way = legWords(legOf(before, info));
  const lines = [
    title,
    record,
    info === null || info.time === null ? "" : timeLine(clock(info.time)),
    word && markedLine(word),
    way && fromStop(n - 1, way),
    held.notes.length === 0 ? "" : `${noteCount(held.notes.length)}: ${noteLabel(held.notes[0])}`,
    held.pinned ? `${PINNED}.` : "",
    info === null ? "" : (say.press ?? PATH_WORDS.tips.goTo),
  ];
  return { lines: lines.filter(Boolean), name: [title, record, word].filter(Boolean).join(". ") };
}
