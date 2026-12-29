/**
 * The investigator's own work in order: the stops of a path, the records marked outside it and the notes without a
 * record, each at its place in time, and between two stops how long and how far. The words of a stop that every
 * surface prints (its decision, the way from the stop before) are made here too.
 *
 * Pure: the caller passes the records, the marks and the notes. No store, no map and no clock is read here.
 */
import type { RecordInfo, RecordLookup } from "../components/notes/record-lookup";
import { formatTimeDelta, haversineMiles } from "./entities";
import type { YourMark } from "./marks/select";
import { recordKey, type CustomPath, type Disposition, type RecordNode, type RecordRef } from "./marks/types";
import { DISPOSITION_WORD } from "./marks/words";
import { sortNotes } from "./notes/order";
import type { Note } from "./notes/types";
import { plainCase } from "./plain-case";

/** What the investigator put on one record. */
export interface StopFacts {
  disposition: Disposition;
  /** The reason of a Fail, else null. */
  category: string | null;
  pinned: boolean;
  /** In time order. */
  notes: Note[];
}

/** From a record to its facts, for the records of one story; the nodes and the notes are walked once. */
export function stopFacts(scenario: string, nodes: readonly RecordNode[], notes: readonly Note[]): (r: RecordRef) => StopFacts {
  const held = new Map(nodes.filter((n) => n.scenario === scenario).map((n) => [recordKey(n.record), n]));
  const noted = new Map<string, Note[]>();
  for (const note of sortNotes(notes)) {
    if (note.scenario !== scenario || note.link === null) continue;
    const key = recordKey(note.link);
    noted.set(key, [...(noted.get(key) ?? []), note]);
  }
  return (r) => {
    const node = held.get(recordKey(r));
    return {
      disposition: node?.disposition ?? "none",
      category: node?.category ?? null,
      pinned: node?.pinned ?? false,
      notes: noted.get(recordKey(r)) ?? [],
    };
  };
}

/** The way from one stop to the next. A part that cannot be measured is null. */
export interface Leg {
  ms: number | null;
  miles: number | null;
}

type Spot = Pick<RecordInfo, "time" | "lngLat"> | null;

export function legOf(from: Spot, to: Spot): Leg {
  const a = from?.lngLat;
  const b = to?.lngLat;
  return {
    ms: from?.time == null || to?.time == null ? null : to.time - from.time,
    miles: a && b ? haversineMiles([a.lat, a.lng], [b.lat, b.lng]) : null,
  };
}

const UNITS: Readonly<Record<string, string>> = { h: "h", m: "min", s: "s" };
/** "9h 41m" as a sentence writes it: "9 h 41 min". A second unit of zero is left out. */
const inFull = (short: string): string =>
  short.replace(/ 0[hm]$/, "").replace(/(\d+)([dhms])/g, (_, n: string, unit: string) => `${n} ${unit === "d" ? (n === "1" ? "day" : "days") : UNITS[unit]}`);

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "9 h 41 min, 6,534 mi"; "" when nothing can be said. An online purchase carries the home address, so a distance
 *  of nothing is no news and is left out. */
export function legWords({ ms, miles }: Leg): string {
  const gap = ms === null ? "" : `${inFull(formatTimeDelta(ms))}${ms < 0 ? " earlier" : ""}`;
  const way = miles === null || miles < 0.05 ? "" : `${miles < 10 ? miles.toFixed(1) : WHOLE.format(miles)} mi`;
  return [gap, way].filter(Boolean).join(", ");
}

/** "Fail, Card testing"; "" while there is no decision. */
export function decisionWord({ disposition, category }: Pick<StopFacts, "disposition" | "category">): string {
  if (disposition === "none") return "";
  // A reason of up to four letters in capitals is an abbreviation somebody typed ("CNP"), and keeps them.
  const reason = category === null ? "" : `, ${category.length > 4 ? plainCase(category) : category}`;
  return `${plainCase(DISPOSITION_WORD[disposition])}${reason}`;
}

/** Whether a time has not come yet. The playhead is the only clock. */
export const isLater = (time: number | null, playhead: number): boolean => time !== null && time > playhead;

/** A path's stops with one more, put in before the first stop that is later; a record without a time goes last. */
export function stopsWith(stops: readonly RecordRef[], one: RecordRef, timeOf: (r: RecordRef) => number | null): RecordRef[] {
  const time = timeOf(one);
  const at = time === null ? -1 : stops.findIndex((s) => (timeOf(s) ?? -Infinity) > time);
  return at < 0 ? [...stops, one] : [...stops.slice(0, at), one, ...stops.slice(at)];
}

/** A record of the investigator's: a stop of the path, or one marked outside it. */
export interface Stop extends StopFacts {
  record: RecordRef;
  /** Its number in the path, from 1; null outside it. */
  n: number | null;
  /** Null when the record is not in the data. */
  info: RecordInfo | null;
}

/** One block of the list. */
export interface Block {
  key: string;
  time: number | null;
  /** Null for notes without a record. */
  stop: Stop | null;
  notes: Note[];
  /** The way to the next stop of the path; null for the last one and for everything outside the path. */
  leg: Leg | null;
}

/**
 * The list: a block for each stop in the path's own order, and each marked record outside the path and each time that
 * holds notes without a record, put in before the first block that is later. `marks` are the story's marked records
 * and `notes` its notes.
 */
export function blocksOf(
  path: CustomPath | null,
  marks: readonly YourMark[],
  notes: readonly Note[],
  lookup: RecordLookup,
  facts: (r: RecordRef) => StopFacts,
): Block[] {
  const stops = path?.stops ?? [];
  const block = (record: RecordRef, n: number | null, leg: Leg | null): Block => {
    const info = lookup(record);
    const stop: Stop = { record, n, info, ...facts(record) };
    return { key: recordKey(record), time: info?.time ?? null, stop, notes: stop.notes, leg };
  };
  const out = stops.map((r, i) => block(r, i + 1, i + 1 < stops.length ? legOf(lookup(r), lookup(stops[i + 1])) : null));
  const inPath = new Set(out.map((b) => b.key));

  const free = new Map<number, Block>();
  for (const note of sortNotes(notes)) {
    if (note.link !== null) continue;
    const held = free.get(note.time);
    if (held) held.notes.push(note);
    else free.set(note.time, { key: `time:${note.time}`, time: note.time, stop: null, notes: [note], leg: null });
  }
  const rest = [...marks.filter((m) => !inPath.has(recordKey(m.record))).map((m) => block(m.record, null, null)), ...free.values()];
  rest.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  for (const one of rest) {
    const at = one.time === null ? -1 : out.findIndex((b) => b.time !== null && b.time > (one.time as number));
    out.splice(at < 0 ? out.length : at, 0, one);
  }
  return out;
}
