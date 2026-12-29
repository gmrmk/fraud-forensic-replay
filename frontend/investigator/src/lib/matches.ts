/**
 * Spec 1 foundation - entity-pivot types and the pivotable-field
 * registry. Companion runtime function `relatedEntities()` lands in
 * the same file via Task 2 (kept in one file so the registry and
 * the matching logic stay co-located).
 */
import type { AccountEvent, LoginEvent, Place, Transaction, Transfer } from "../types";
import type { Entity } from "./entity";

/** The seed schema's pivotable fields - see the spec for the yes/no rationale. */
export type KnownMatchableField =
  | "acquirer"
  | "pos_entry_mode"
  | "merchant_country"
  | "mcc"
  | "merchant_name"
  | "card_id"
  | "ip_asn"
  | "device_fp"
  | "auth_source"
  | "session_id"
  | "terminal_id"
  | "category"
  | "ip_type"
  | "payee_id"
  | "rail"
  | "account_id";

/** A field on an entity that supports the "find related" pivot reflex: one of
 *  the seed fields above, or any field a manifest node declares `pivotable`
 *  (unsealed, spec section 6; the `& {}` keeps the known names autocompleting). */
export type MatchableField = KnownMatchableField | (string & {});

/** Discriminated union - every "thing the user is looking at" in the
 *  app collapses to one of these. Selection store uses the same
 *  shape. */
export type EntityMatch =
  | { kind: "auth"; tx: Transaction }
  | { kind: "fraud"; tx: Transaction }
  | { kind: "login"; login: LoginEvent }
  | { kind: "place"; place: Place }
  | { kind: "account_event"; event: AccountEvent }
  | { kind: "transfer"; transfer: Transfer }
  | { kind: "entity"; entity: Entity };

/** What the pure functions need to walk the dataset. Provided by
 *  whoever is calling - Inspector / NarrativeLog / pivot store. */
export interface PivotContext {
  transactions: Transaction[];
  logins: LoginEvent[];
  /** Present for downstream consumers (PivotPopover / DetailWindow
   *  rendering); not used by relatedEntities matching - no pivotable
   *  field maps to the place side per FIELD_SOURCES. */
  places: Place[];
  /** Behavioral kinds - optional so lean single-kind contexts (inspector
   *  badge counts, tests) stay literal. The walker treats absent as []. */
  accountEvents?: AccountEvent[];
  transfers?: Transfer[];
  /** Manifest-declared kinds (sign-ins / key events / usage ...), flattened. */
  entities?: Entity[];
}

/** Which entity kinds carry each pivotable field. Drives
 *  relatedEntities() - without this map we'd walk the whole dataset
 *  for every pivot. */
export const FIELD_SOURCES: Record<
  KnownMatchableField,
  ("transaction" | "login" | "account_event" | "transfer")[]
> = {
  acquirer: ["transaction"],
  pos_entry_mode: ["transaction"],
  merchant_country: ["transaction"],
  mcc: ["transaction"],
  merchant_name: ["transaction"],
  card_id: ["transaction"],
  auth_source: ["transaction"],
  ip_asn: ["login"],
  device_fp: ["login"],
  session_id: ["login", "account_event", "transfer"],
  terminal_id: ["transaction"],
  category: ["transaction"],
  ip_type: ["login"],
  payee_id: ["account_event", "transfer"],
  rail: ["transfer"],
  account_id: ["transaction", "login", "account_event", "transfer"],
};

/** The seed row kinds that carry `field`, or undefined for a field that is not
 *  a seed field. Own-key test, so inherited names don't pass. */
export function fieldSources(field: string): (typeof FIELD_SOURCES)[KnownMatchableField] | undefined {
  return Object.hasOwn(FIELD_SOURCES, field) ? FIELD_SOURCES[field as KnownMatchableField] : undefined;
}

/** The loaded manifest-declared entities that treat `field` as pivotable. */
function genericWith(field: string, context: PivotContext): Entity[] {
  return (context.entities ?? []).filter((e) => e.displayMetadata.pivotableFields.includes(field));
}

/** Narrow an untrusted string (e.g. a backend-supplied `field` tag) to a
 *  matchable field: a seed field, or one a loaded entity declares pivotable. */
export function isMatchableField(field: unknown, context?: PivotContext): field is MatchableField {
  if (typeof field !== "string") return false;
  return fieldSources(field) !== undefined || (context !== undefined && genericWith(field, context).length > 0);
}

/** `context` plus `extra` transactions not already in it (by id; the base row
 *  wins). Lets a cross-card read - rows outside the focal case - feed the same
 *  relatedEntities() walk without being loaded into the case. */
export function withExtraTransactions(context: PivotContext, extra: Transaction[]): PivotContext {
  const have = new Set(context.transactions.map((t) => t.id));
  return { ...context, transactions: [...context.transactions, ...extra.filter((t) => !have.has(t.id))] };
}

/** Walk the dataset; return all entities whose value at `field`
 *  exactly equals `value`, in chronological order. Pure function -
 *  no side effects, no state. Used by MatchBadge (count) and
 *  the open Matches (list).
 *
 *  Match rule is **strict equality** (===). No semantic similarity,
 *  no range queries - those would have surprising results given how
 *  fraud-investigation workflows rely on exactness.
 */
export function relatedEntities(
  field: MatchableField,
  value: string,
  context: PivotContext
): EntityMatch[] {
  // A field cast from an unknown string might not be registered: no seed
  // sources, but a manifest-declared entity can still carry it.
  const sources = fieldSources(field) ?? [];
  const out: EntityMatch[] = [];

  if (sources.includes("transaction")) {
    for (const t of context.transactions) {
      // Access by key; MatchableField values are all valid Transaction keys
      // for the fields registered as 'transaction' in FIELD_SOURCES.
      if ((t as unknown as Record<string, unknown>)[field] === value) {
        out.push(t.is_fraud ? { kind: "fraud", tx: t } : { kind: "auth", tx: t });
      }
    }
  }

  if (sources.includes("login")) {
    for (const l of context.logins) {
      if ((l as unknown as Record<string, unknown>)[field] === value) {
        out.push({ kind: "login", login: l });
      }
    }
  }

  if (sources.includes("account_event")) {
    for (const e of context.accountEvents ?? []) {
      if ((e as unknown as Record<string, unknown>)[field] === value) {
        out.push({ kind: "account_event", event: e });
      }
    }
  }

  if (sources.includes("transfer")) {
    for (const t of context.transfers ?? []) {
      if ((t as unknown as Record<string, unknown>)[field] === value) {
        out.push({ kind: "transfer", transfer: t });
      }
    }
  }

  for (const e of genericWith(field, context)) {
    // Strict equality; an absent/null field is not a group (value "" matches nothing).
    if (e.fields[field] === value && value !== "") out.push({ kind: "entity", entity: e });
  }

  // Chronological - every returnable kind carries a timestamp (places are
  // never returned per FIELD_SOURCES). For session threads this order IS
  // the kill-chain narrative.
  return out.sort((a, b) => matchTimestamp(a).localeCompare(matchTimestamp(b)));
}

function matchTimestamp(m: EntityMatch): string {
  switch (m.kind) {
    case "login": return m.login.timestamp;
    case "account_event": return m.event.timestamp;
    case "transfer": return m.transfer.timestamp;
    case "place": return "";
    case "entity": return m.entity.timestamp > 0 ? new Date(m.entity.timestamp).toISOString() : "";
    default: return m.tx.timestamp;
  }
}

/** How often each OTHER value of `field` comes up in `context`. Empty and
 *  missing values are not values (a card-not-present row has no terminal). */
export function otherCounts(field: MatchableField, ownValue: string, context: PivotContext): number[] {
  const sources = fieldSources(field) ?? [];
  const pools: (readonly object[])[] = [];
  if (sources.includes("transaction")) pools.push(context.transactions);
  if (sources.includes("login")) pools.push(context.logins);
  if (sources.includes("account_event")) pools.push(context.accountEvents ?? []);
  if (sources.includes("transfer")) pools.push(context.transfers ?? []);
  pools.push(genericWith(field, context).map((e) => e.fields));
  const counts = new Map<string, number>();
  for (const row of pools.flat()) {
    const v = (row as Record<string, unknown>)[field];
    if (typeof v === "string" && v !== "") counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  counts.delete(ownValue);
  return [...counts.values()];
}

/** Whether a count is red: its value comes up `n` times and the other values of its field `others`
 *  times. It must run ahead of every other value, or be rare beside all of them. What a third of all
 *  events share is ordinary however the rest is spread. */
export function standsApart(n: number, others: readonly number[]): boolean {
  const whole = others.reduce((sum, m) => sum + m, n);
  if (others.length === 0 || 3 * n >= whole) return false;
  return n >= 2 * Math.max(...others) || (4 * n <= Math.min(...others) && 20 * n <= whole);
}
