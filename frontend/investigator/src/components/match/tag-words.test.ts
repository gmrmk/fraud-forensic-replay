/** The words of a tag's list: what all its rows share stands in the head, and each row says what tells it from the others. */
import { describe, expect, it } from "vitest";
import { tagWords } from "./tag-words";
import { manifestRowToEntity } from "../../lib/adapters/manifest-row";
import type { BootFocusRows } from "../../lib/boot-focus";
import type { Decision } from "../../lib/decisions";
import { tagMatchSet } from "../../lib/match-set";
import { recordNode, verdictNode } from "../../lib/verdict-fixtures";
import type { Transaction } from "../../types";

const NODES = [recordNode, verdictNode];
const swipe = (id: string, amount: number, merchant_name: string) =>
  ({ id, amount, merchant_name, timestamp: "2026-05-27T07:45:00-05:00", is_fraud: 0, auth_response_code: "00" }) as Transaction;
const decided = (id: string, over: Record<string, unknown>) =>
  manifestRowToEntity(verdictNode, { id, state: "FAIL", finding: "KEY TAKEOVER", subject: "Host a1", acct: "a1", when: "2026-05-27T08:21:00-05:00", y: 1, x: 2, ...over });
const event = (id: string) => manifestRowToEntity(recordNode, { id, acct: "a1", when: "2026-05-27T08:00:00-05:00", y: 1, x: 2 });
const queues = (label: string, id: string) => ({ id: `q-${id}`, rule: { id: "r", label, kind: "k" }, triggerEntityIds: ["s0", id] }) as unknown as Decision;

function words(ids: string[], { transactions = [], entities = [] }: Partial<BootFocusRows>, rules: Decision[] = []) {
  const data = { transactions, logins: [], accountEvents: [], transfers: [], entities };
  const { shared, rows } = tagWords(tagMatchSet(ids, { ...data, places: [] }, NODES), NODES, rules, data);
  return { shared, rows: Object.fromEntries(rows) };
}

describe("tagWords", () => {
  it("decisions about one target name it once, and each says what it was made on and its answer as words", () => {
    const { shared, rows } = words(["d1", "d2"], {
      transactions: [swipe("t1", 65.01, "Merrinfield Petro"), swipe("t2", 9.99, "The Tallow Ledger")],
      entities: [decided("d1", { worked: "t1" }), decided("d2", { worked: "t2", state: "PASS", finding: "PASSED" })],
    });
    expect(shared).toBe("Host a1");
    expect(rows).toEqual({
      "verdict_export:d1": { place: "$65.01 at Merrinfield Petro", state: "Key takeover" },
      "verdict_export:d2": { place: "$9.99 at The Tallow Ledger", state: "Passed" },
    });
  });

  it("decisions about several targets say whom each is about, and the head shares nothing", () => {
    const { shared, rows } = words(["d1", "d2"], {
      transactions: [swipe("t1", 65.01, "Merrinfield Petro")],
      entities: [decided("d1", { worked: "t1" }), decided("d2", { subject: "Host a2" })],
    });
    expect(shared).toBe("");
    expect(Object.values(rows).map((r) => r.place)).toEqual(["Host a1", "Host a2"]);
  });

  it("a decision that names no event, or one that has not loaded, says whom it is about", () => {
    const { rows } = words(["d1", "d2"], { entities: [decided("d1", {}), decided("d2", { worked: "gone" })] });
    expect(Object.values(rows).map((r) => r.place)).toEqual(["Host a1", "Host a1"]);
  });

  it("events that one rule queued share its name; events of two rules share none", () => {
    const entities = [event("e1"), event("e2")];
    expect(words(["e1", "e2"], { entities }, [queues("Shared device", "e1"), queues("Shared device", "e2")])).toEqual({ shared: "Shared device", rows: {} });
    expect(words(["e1", "e2"], { entities }, [queues("Shared device", "e1"), queues("New network", "e2")]).shared).toBe("");
  });
});
