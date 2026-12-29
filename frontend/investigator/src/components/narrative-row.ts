// What one row of the left list holds and says, for both of its layouts (NarrativeLog, NarrativeColumns).
import { refusedText } from "../lib/declined";
import { kindRgbVar } from "../lib/entity-palette";
import type { Entity } from "../lib/entity";
import type { EntityMatch } from "../lib/matches";
import type { ScenarioNode } from "../lib/scenarios";
import { usd } from "../lib/time-words";
import type { AccountEvent, LoginEvent, Transaction, Transfer } from "../types";
import { headlineOf } from "./notes/record-lookup";
import { tip } from "./ui/Tip";

export type NarrativeRow =
  | { kind: "auth" | "fraud"; t: Transaction; ts: number }
  | { kind: "login"; l: LoginEvent; ts: number }
  | { kind: "account_event"; event: AccountEvent; ts: number }
  | { kind: "transfer"; transfer: Transfer; ts: number };

/** Any record with a time: a story's own kinds too, which the left list does not hold. */
export type EventRow = NarrativeRow | { kind: "entity"; entity: Entity; ts: number };

export const recordOf = (e: NarrativeRow) =>
  e.kind === "login" ? e.l : e.kind === "account_event" ? e.event : e.kind === "transfer" ? e.transfer : e.t;

export const idOf = (e: EventRow): string => (e.kind === "entity" ? e.entity.id : recordOf(e).id);

/** The kind as the story's manifest names it. */
export const kindOf = (e: EventRow): string => (e.kind === "entity" ? e.entity.kind : e.kind);

export const entityOf = (e: EventRow): EntityMatch =>
  e.kind === "login" ? { kind: "login", login: e.l } : e.kind === "account_event" || e.kind === "transfer" || e.kind === "entity" ? e : { kind: e.kind, tx: e.t };

/** The row of a record; a place has no time, so it has none. */
export function rowsOf(m: EntityMatch): EventRow[] {
  switch (m.kind) {
    case "place":
      return [];
    case "login":
      return [{ kind: "login", l: m.login, ts: Date.parse(m.login.timestamp) }];
    case "account_event":
      return [{ ...m, ts: Date.parse(m.event.timestamp) }];
    case "transfer":
      return [{ ...m, ts: Date.parse(m.transfer.timestamp) }];
    case "entity":
      return [{ ...m, ts: m.entity.timestamp }];
    default:
      return [{ kind: m.kind, t: m.tx, ts: Date.parse(m.tx.timestamp) }];
  }
}

/** The row's money, or null for a record that moves none. */
export const moneyOf = (e: EventRow) => (e.kind === "transfer" ? e.transfer : e.kind === "auth" || e.kind === "fraud" ? e.t : null);

/** A row's hover text. Hover text cannot be struck through, so a refused amount has its word there. A
 *  sign-in has none. */
export function rowTip(e: EventRow, node: ScenarioNode | undefined) {
  if (e.kind === "login") return {};
  const lines =
    e.kind === "auth" || e.kind === "fraud"
      ? [e.t.merchant_name, refusedText(usd(e.t.amount), e.t)]
      : [node?.label ?? "", headlineOf(entityOf(e))];
  return tip(lines, `rgb(var(${kindRgbVar(kindOf(e))}))`);
}
