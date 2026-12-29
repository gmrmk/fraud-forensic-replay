/**
 * The open Matches as one set that the list, the strip, the Timeline and the globe all read: its
 * rows in time order, their record keys, who holds the matched value, which row is the current one
 * and which stretch of a long set is drawn. Pure: no store, no clock, and the only names of a
 * story's holder fields are the ones its manifest gives.
 */
import { resolveEntityRef } from "./decision-entities";
import type { Decision } from "./decisions";
import { drawRecordOf } from "./marks/draw";
import { canonicalKind, recordKey, type RecordRef } from "./marks/types";
import { relatedEntities, type EntityMatch, type MatchableField, type PivotContext } from "./matches";
import type { ScenarioNode } from "./scenarios";
import { decisionOf, type DecisionView } from "./verdicts";

export interface MatchNouns {
  /** Which field names who holds a value, the first one a record carries counting. */
  holders: readonly { field: string; one: string; many: string }[];
  /** Fields whose value belongs to one holder. */
  own: readonly string[];
}

/** `time` is in ms; 0 for a record without one, such as a place. */
export interface MatchRow { key: string; record: RecordRef; time: number; match: EntityMatch }
export interface HolderCount { n: number; noun: string }
/** What the rows are to a reader: the matches of a value, or the events or decisions a rule or a tag names. */
export type RowNoun = "matches" | "events" | "decisions";
export interface MatchSet {
  /** Oldest first, ties by record key. */
  rows: readonly MatchRow[];
  /** What stays lit: the rows, and what the decisions among a tag's rows were made on. */
  keys: ReadonlySet<string>;
  holders: readonly HolderCount[];
  noun: RowNoun;
}

/** "matches" as one of them. */
export const singular = (noun: RowNoun | "stops"): string => (noun === "matches" ? "match" : noun.slice(0, -1));

const isWord = (v: unknown): v is string => typeof v === "string" && v !== "";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The manifest's `matches` value, or null when any part of it is not the declared shape. */
export function matchNounsOf(raw: unknown): MatchNouns | null {
  if (!isObject(raw)) return null;
  const { holders, own } = raw;
  if (!Array.isArray(holders) || !Array.isArray(own) || !own.every(isWord)) return null;
  const isHolder = (h: unknown) => isObject(h) && isWord(h.field) && isWord(h.one) && isWord(h.many);
  return holders.every(isHolder) ? { holders: holders as MatchNouns["holders"], own } : null;
}

/** One row for each record, however often it was reached. */
function rowsOf(matches: readonly EntityMatch[]): MatchRow[] {
  const rows = new Map<string, MatchRow>();
  for (const match of matches) {
    const { kind, id, timestamp } = drawRecordOf(match);
    const record = { kind: canonicalKind(kind), id };
    const key = recordKey(record);
    // A time that does not parse is NaN, which would leave the order to chance.
    rows.set(key, { key, record, time: timestamp || 0, match });
  }
  return [...rows.values()].sort((a, b) => a.time - b.time || (a.key < b.key ? -1 : 1));
}

function setOf(rows: MatchRow[], holders: HolderCount[], noun: RowNoun): MatchSet {
  return { rows, keys: new Set(rows.map((r) => r.key)), holders, noun };
}

const resolved = (ids: readonly string[], context: PivotContext): EntityMatch[] =>
  ids.map((id) => resolveEntityRef(id, context)).filter((m): m is EntityMatch => m !== null);

function holdersOf(rows: readonly MatchRow[], nouns: MatchNouns): HolderCount[] {
  const seen = nouns.holders.map(() => new Set<string>());
  for (const row of rows) {
    const { fields } = drawRecordOf(row.match);
    const at = nouns.holders.findIndex((h) => isWord(fields[h.field]));
    if (at >= 0) seen[at].add(fields[nouns.holders[at].field] as string);
  }
  return nouns.holders
    .map((h, i) => ({ n: seen[i].size, noun: seen[i].size === 1 ? h.one : h.many }))
    .filter((h) => h.n > 0);
}

export function fieldMatchSet(
  field: MatchableField,
  value: string,
  context: PivotContext,
  nouns: MatchNouns | null,
  /** The one kind that is asked for; all of them when left out. */
  kind?: string,
): MatchSet {
  const rows = rowsOf(relatedEntities(field, value, context).filter((m) => kind === undefined || drawRecordOf(m).kind === kind));
  return setOf(rows, nouns && !nouns.own.includes(field) ? holdersOf(rows, nouns) : [], "matches");
}

/** A rule's matches: every trigger that resolves, and the whole session of a trigger that has one. */
export function ruleMatchSet(decision: Decision, context: PivotContext): MatchSet {
  const triggers = resolved(decision.triggerEntityIds, context);
  const sessions = new Set(triggers.map((m) => drawRecordOf(m).fields.session_id).filter(isWord));
  const threads = [...sessions].flatMap((sid) => relatedEntities("session_id", sid, context));
  return setOf(rowsOf([...triggers, ...threads]), [], "events");
}

/** The investigators' decisions among the rows, by record key. */
export function decisionsIn(rows: readonly MatchRow[], nodes: readonly ScenarioNode[]): Map<string, DecisionView> {
  const out = new Map<string, DecisionView>();
  for (const { key, match } of rows) {
    if (match.kind !== "entity") continue;
    const node = nodes.find((n) => n.kind === match.entity.kind);
    const d = node && decisionOf(match.entity, node);
    if (d) out.set(key, d);
  }
  return out;
}

/** What a tag on the globe stands for: its decisions, or the events that wait at its place. */
export function tagMatchSet(ids: readonly string[], context: PivotContext, nodes: readonly ScenarioNode[]): MatchSet {
  const rows = rowsOf(resolved(ids, context));
  const decisions = [...decisionsIn(rows, nodes).values()];
  const set = setOf(rows, [], decisions.length > 0 && decisions.length === rows.length ? "decisions" : "events");
  const madeOn = rowsOf(resolved(decisions.flatMap((d) => d.events), context));
  return { ...set, keys: new Set([...set.keys, ...madeOn.map((r) => r.key)]) };
}

/** The match the strip and the shaded row stand on; -1 before the first. While the clock stands where it stood when
 *  the set was opened (`openedAt`), that is the record it was opened from. */
export function currentIndex(set: MatchSet, selectedKey: string | null, playhead: number, openedAt: number | null = null): number {
  // Several records can share one time, so the selected one wins while the clock stands on it. A step
  // onto a record without a time leaves the clock where it was, so that one stays while it is selected,
  // and the clock alone never stands on it.
  const selected = set.rows.findIndex((r) => r.key === selectedKey && (r.time === playhead || r.time === 0 || playhead === openedAt));
  return selected >= 0 ? selected : set.rows.findLastIndex((r) => r.time > 0 && r.time <= playhead);
}

/** The next index in time order, or null at an end. */
export function stepIndex(set: MatchSet, at: number, turn: 1 | -1): number | null {
  const next = at + turn;
  return next >= 0 && next < set.rows.length ? next : null;
}

export const MATCH_PAGE = 50;
/** A stretch of the rows in time order; `to` is exclusive. */
export interface RowWindow { from: number; to: number }

/** One page with `at` in its middle, held inside the set. */
export function windowRound(count: number, at: number): RowWindow {
  const from = Math.max(0, Math.min(at - MATCH_PAGE / 2, count - MATCH_PAGE));
  return { from, to: Math.min(count, from + MATCH_PAGE) };
}

/** `w` itself while `at` is inside it, so a caller can keep it in state without drawing again. */
export function windowWith(w: RowWindow, count: number, at: number): RowWindow {
  const row = Math.max(0, Math.min(at, count - 1));
  if (w.to > count) return windowRound(count, row);
  if (count === 0 || (row >= w.from && row < w.to)) return w;
  if (row >= w.to && row < w.to + MATCH_PAGE) return widen(w, count, "later");
  if (row < w.from && row >= w.from - MATCH_PAGE) return widen(w, count, "earlier");
  return windowRound(count, row);
}

export function widen(w: RowWindow, count: number, side: "later" | "earlier"): RowWindow {
  return side === "later"
    ? { from: w.from, to: Math.min(count, w.to + MATCH_PAGE) }
    : { from: Math.max(0, w.from - MATCH_PAGE), to: w.to };
}
