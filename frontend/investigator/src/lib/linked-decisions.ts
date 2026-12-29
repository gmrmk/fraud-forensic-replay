/**
 * Linked-attribute risk: the decisions carried by the records that share a value with the
 * selected record. A record carries decision d when its d.keyField equals d.key. Only decisions
 * the playhead has reached.
 */
import type { Entity } from "./entity";
import type { DecisionView } from "./verdicts";

export interface LinkedBadge { decision: DecisionView; record: Entity }

const keyOf = (field: string, value: string) => `${field}\u0000${value}`;
const sameValue = (v: unknown, value: string) => v != null && v !== "" && String(v) === value;

function index(decisions: readonly DecisionView[], playhead: number): Map<string, DecisionView[]> {
  const by = new Map<string, DecisionView[]>();
  for (const d of decisions) {
    if (d.at > playhead || d.key === "") continue;
    const k = keyOf(d.keyField, d.key);
    by.set(k, [...(by.get(k) ?? []), d]);
  }
  return by;
}

function carried(record: Entity, by: Map<string, DecisionView[]>, keyFields: ReadonlySet<string>): DecisionView[] {
  const out: DecisionView[] = [];
  for (const f of keyFields) {
    const v = record.fields[f];
    if (v != null && v !== "") out.push(...(by.get(keyOf(f, String(v))) ?? []));
  }
  return out;
}

/** Every (decision, record) pair where a placed record the playhead has reached shares one of the
 *  selected record's pivotable values and carries a reached decision. */
export function linkedBadges(
  selected: Entity, pivotable: readonly string[], entities: readonly Entity[], decisions: readonly DecisionView[], playhead: number,
): LinkedBadge[] {
  const by = index(decisions, playhead);
  const keyFields = new Set(decisions.map((d) => d.keyField));
  const seen = new Set<string>();
  const out: LinkedBadge[] = [];
  for (const field of pivotable) {
    const value = selected.fields[field];
    if (value == null || value === "") continue;
    for (const record of entities) {
      if (!sameValue(record.fields[field], String(value)) || !record.coords || record.timestamp > playhead) continue;
      for (const decision of carried(record, by, keyFields)) {
        const pair = `${decision.id}@${record.id}`;
        if (seen.has(pair)) continue;
        seen.add(pair);
        out.push({ decision, record });
      }
    }
  }
  return out;
}
