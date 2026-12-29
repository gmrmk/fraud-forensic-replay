import { describe, it, expect } from "vitest";
import { reachedDecisions } from "./active-decision";
import type { Decision } from "./decisions";
import type { Entity } from "./entity";

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeEntity(overrides: Partial<Entity> & Pick<Entity, "id" | "timestamp">): Entity {
  return {
    kind: "auth",
    coords: { lat: 29.7604, lng: -95.3698 },
    fields: {},
    displayMetadata: {
      primaryLabel: "Test Entity",
      secondaryLabel: "auth",
      paletteKind: "auth",
      pivotableFields: [],
    },
    ...overrides,
  };
}

function makeDecision(overrides: Partial<Decision> & Pick<Decision, "id" | "triggerEntityIds">): Decision {
  return {
    rule: { id: "impossible-travel", label: "Impossible Travel", kind: "geo-velocity" },
    subjectPathKind: "fraud",
    inputs: [],
    thresholds: [],
    verdict: "IMPOSSIBLE TRAVEL",
    decision: "DECLINE",
    severity: 0.98,
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("reachedDecisions", () => {
  it("returns every reached decision, highest-severity first", () => {
    const e = makeEntity({ id: "x", timestamp: 100, coords: { lat: 6, lng: 3 } });
    const rule = makeDecision({ id: "rule", triggerEntityIds: ["x"], severity: 0.98 });
    const ml = makeDecision({
      id: "ml",
      triggerEntityIds: ["x"],
      verdict: "MODEL ANOMALY",
      decision: "REVIEW",
      severity: 1.0,
    });
    const out = reachedDecisions([rule, ml], 500, { fraud: [e] });
    expect(out.map((d) => d.id)).toEqual(["ml", "rule"]); // severity desc
  });

  it("excludes decisions whose trigger the playhead has not reached", () => {
    const e = makeEntity({ id: "x", timestamp: 2000, coords: { lat: 6, lng: 3 } });
    const d = makeDecision({ id: "d", triggerEntityIds: ["x"] });
    expect(reachedDecisions([d], 1000, { fraud: [e] })).toEqual([]);
  });

  it("includes a behavioral (coordless) trigger that has been reached", () => {
    const e = makeEntity({ id: "ev", timestamp: 100, coords: null });
    const d = makeDecision({ id: "ato", triggerEntityIds: ["ev"], verdict: "ACCOUNT TAKEOVER" });
    expect(reachedDecisions([d], 500, { account_event: [e] }).map((x) => x.id)).toEqual(["ato"]);
  });
});
