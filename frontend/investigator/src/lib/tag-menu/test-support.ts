// frontend/investigator/src/lib/tag-menu/test-support.ts
// Test fixtures shared by the tests of the right-click doors: one record of each kind the Timeline draws
// (an auth transaction, a fraud one, a login, an account event, a transfer and a manifest entity), the
// lists that hold it, and the record the door opens for it (the kind made canonical). Used by tests only.
//
// What this file does not do: it holds no logic and no store; nothing in the app imports it.
import { manifestRowToEntity } from "../adapters/manifest-row";
import type { Entity } from "../entity";
import type { ScenarioNode } from "../scenarios";
import type { AccountEvent, LoginEvent, Transaction, Transfer } from "../../types";

/** The time every fixture record sits at. */
export const AT = "2026-05-20T10:00:00-05:00";

const tx = (id: string, fraud: number) =>
  ({ id, timestamp: AT, amount: 12.5, merchant_name: "Corner Store", merchant_lat: 29.7, merchant_lng: -95.4, merchant_country: "US", mcc: "5411", is_fraud: fraud }) as unknown as Transaction;

const LOGIN = {
  id: "lg-1", timestamp: AT, ip: "192.0.2.7", ip_lat: 29.7, ip_lng: -95.4, device_fp: "fp-1", outcome: "success", ip_type: "isp", session_id: "s-1", device_trust: "known",
} as unknown as LoginEvent;
const EVENT = { id: "ev-1", timestamp: AT, kind: "profile_change", field: "email", old_value: "a", new_value: "b", payee_id: null, session_id: "s-1", is_fraud: 0 } as unknown as AccountEvent;
const TRANSFER = { id: "tr-1", timestamp: AT, amount: 40, payee_id: "p-1", rail: "wire", status: "sent", decline_reason: null, session_id: "s-1", is_fraud: 0 } as unknown as Transfer;

/** A manifest kind with a label of its own, for the entity case. */
export const STOP_NODE: ScenarioNode = { kind: "stop", label: "Stop", palette: "#ffb347", source: "sql", coords: null, timestamp: "at", primary: "${id}" };
const STOP_ENTITY = manifestRowToEntity(STOP_NODE, { id: "st-1", at: AT });

export interface Lists {
  transactions: Transaction[];
  logins: LoginEvent[];
  accountEvents: AccountEvent[];
  transfers: Transfer[];
  genericEntities: Entity[];
}

export interface DoorCase {
  name: string;
  lists: Partial<Lists>;
  id: string;
  /** The kind the track's node or row dot carries (a fraud transaction is "fraud"). */
  tickKind: string;
  /** The kind the door opens the record as (canonical). */
  kind: string;
}

export const DOOR_CASES: DoorCase[] = [
  { name: "an auth transaction", lists: { transactions: [tx("t-1", 0)] }, id: "t-1", tickKind: "auth", kind: "auth" },
  { name: "a fraud transaction (opens as auth)", lists: { transactions: [tx("t-2", 1)] }, id: "t-2", tickKind: "fraud", kind: "auth" },
  { name: "a login", lists: { logins: [LOGIN] }, id: "lg-1", tickKind: "login", kind: "login" },
  { name: "an account event", lists: { accountEvents: [EVENT] }, id: "ev-1", tickKind: "account_event", kind: "account_event" },
  { name: "a transfer", lists: { transfers: [TRANSFER] }, id: "tr-1", tickKind: "transfer", kind: "transfer" },
  { name: "a manifest entity", lists: { genericEntities: [STOP_ENTITY] }, id: "st-1", tickKind: "stop", kind: "stop" },
];

/** The five lists of a case, the missing ones empty. */
export const listsOf = (c: DoorCase): Lists => ({ transactions: [], logins: [], accountEvents: [], transfers: [], genericEntities: [], ...c.lists });
