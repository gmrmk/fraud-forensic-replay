import { describe, it, expect } from "vitest";
import {
  actionRampVar,
  actionTextColor,
  mapDecision,
  type RawDecision,
} from "./decisions";

const RAW: RawDecision = {
  id: "decision:impossible-travel:lag1",
  rule: { id: "impossible-travel", label: "impossible-travel", kind: "geo-velocity" },
  subject_path_kind: "fraud",
  trigger_entity_ids: ["grocery", "lag1"],
  inputs: [{ label: "Elapsed", value: "9h 46m" }],
  thresholds: [{ label: "Implied travel speed", actual: "674 mph", bound: "600 mph jet-cruise" }],
  verdict: "IMPOSSIBLE TRAVEL",
  decision: "DECLINE",
  severity: 0.98,
};

describe("mapDecision", () => {
  it("maps snake_case API shape to camelCase Decision", () => {
    const d = mapDecision(RAW);
    expect(d.subjectPathKind).toBe("fraud");
    expect(d.triggerEntityIds).toEqual(["grocery", "lag1"]);
    expect(d.verdict).toBe("IMPOSSIBLE TRAVEL");
    expect(d.decision).toBe("DECLINE");
    expect(d.severity).toBeCloseTo(0.98);
  });

  it("writes a rule's name as words: its id when it has no label of its own", () => {
    expect(mapDecision(RAW).rule.label).toBe("Impossible travel");
    expect(mapDecision({ ...RAW, rule: { ...RAW.rule, label: "model anomaly" } }).rule.label).toBe("Model anomaly");
    expect(mapDecision({ ...RAW, rule: { ...RAW.rule, label: "Two-step check" } }).rule.label).toBe("Two-step check");
  });

  it("passes inputs and thresholds through unchanged", () => {
    const d = mapDecision(RAW);
    expect(d.inputs[0]).toEqual({ label: "Elapsed", value: "9h 46m" });
    expect(d.thresholds).toEqual(RAW.thresholds);
  });

  it("passes the rule's description through verbatim (authored in the manifest, never generated)", () => {
    const what = "The card was used in person in two places too far apart to travel between in that time.";
    expect(mapDecision({ ...RAW, rule: { ...RAW.rule, sop: { what } } }).rule.sop?.what).toBe(what);
  });
});

describe("actionRampVar (bare CSS var name)", () => {
  it("returns the ramp/alarm var without var() wrapping", () => {
    expect(actionRampVar("DECLINE")).toBe("--alarm");
    expect(actionRampVar("REVIEW")).toBe("--r3");
    expect(actionRampVar("ALLOW")).toBe("--r1");
  });
});

describe("actionTextColor (the on-panel word colour of the slot)", () => {
  it("returns the alarm, r3 and r1 on-panel vars", () => {
    expect(actionTextColor("DECLINE")).toBe("var(--alarm-on-panel)");
    for (const a of ["FLAG", "STEP-UP", "STEP_UP", "REVIEW"] as const) {
      expect(actionTextColor(a), a).toBe("var(--r3-on-panel)");
    }
    expect(actionTextColor("ALLOW")).toBe("var(--r1-on-panel)");
  });
});

