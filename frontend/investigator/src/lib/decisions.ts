/**
 * Frontend Decision contract. The backend (/api/decisions) returns snake_case;
 * this maps to the camelCase Decision the badge + console render - the same
 * API↔frontend adapter pattern as Entity over /api/entities.
 */
/** A rule's standing description, the same for every instance. The rule's window prints it
 *  VERBATIM: authored in the scenario manifest, zero interpolation, no LLM inference anywhere
 *  in the path. */
export interface RuleSop { what: string; }
export interface DecisionRule { id: string; label: string; kind: string; sop?: RuleSop; }
/** `field` names the attribute the value is of, where all its matches can be opened. */
export interface DecisionInput { label: string; value: string; field?: string; }
export interface DecisionThreshold { label: string; actual: string; bound: string; }

// REVIEW: the ml-anomaly layer's soft action - surface for a human look, never
// auto-decline. STEP-UP (hyphen) is the backend's account-takeover spelling.
export type DecisionAction =
  | "DECLINE"
  | "FLAG"
  | "STEP_UP"
  | "STEP-UP"
  | "ALLOW"
  | "REVIEW";

export interface Decision {
  id: string;
  rule: DecisionRule;
  subjectPathKind: string;
  triggerEntityIds: string[];
  inputs: DecisionInput[];
  thresholds: DecisionThreshold[];
  verdict: string;
  decision: DecisionAction;
  severity: number;
}

export interface RawDecision {
  id: string;
  rule: DecisionRule;
  subject_path_kind: string;
  trigger_entity_ids: string[];
  inputs: DecisionInput[];
  thresholds: DecisionThreshold[];
  verdict: string;
  decision: string;
  severity: number;
}

/** The risk-ramp / alarm slot a decision action maps to (the bare CSS var name,
 *  no var() wrapping, so a caller can add a suffix). The verdict color
 *  RIDES the risk ramp: DECLINE = the alarm channel (highest), the
 *  flag/step-up/review family = elevated (r3), ALLOW = low risk (r1). There is no
 *  "success" color in the system by design - the tool models risk severity, not
 *  approval, so an allowed verdict reads as the LOW end of the ramp, never a green
 *  badge. Mode-aware: each slot recolors per (theme×color) cell. The three slots
 *  are luminance-distinct in the dedicated CVD modes (deuteranopia / protanopia /
 *  tritanopia / monochrome); in neon and rainbow they separate primarily by HUE.
 *  (Neon's --r3 is decoupled from its --alarm red - they used to be the same
 *  hex, so a DECLINE pill and a REVIEW pill rendered identical in neon, the
 *  default mode; --r3 is now a vivid orange.) The verdict TEXT, always rendered on
 *  the pill + console, reinforces the color as a redundant non-color cue. */
export function actionRampVar(action: DecisionAction): string {
  switch (action) {
    case "DECLINE":
      return "--alarm";
    case "FLAG":
    case "STEP_UP":
    case "STEP-UP":
    case "REVIEW":
      return "--r3";
    case "ALLOW":
      return "--r1";
  }
}

/** The on-panel text colour of the action's slot (`var(--alarm-on-panel)` and
 *  its siblings): the legible form of the slot on the Inspector's surface and
 *  the matches window, where the raw slot falls short in the colour-blind and
 *  light cells. */
export function actionTextColor(action: DecisionAction): string {
  return `var(${actionRampVar(action)}-on-panel)`;
}

/** A rule's name, for every place that prints it. A rule with no words of its own carries its id as its
 *  label, which is then written as words: "impossible-travel" is "Impossible travel". */
function ruleName({ id, label }: DecisionRule): string {
  const words = label === id ? label.replaceAll("-", " ") : label;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function mapDecision(raw: RawDecision): Decision {
  return {
    id: raw.id,
    rule: { ...raw.rule, label: ruleName(raw.rule) },
    subjectPathKind: raw.subject_path_kind,
    triggerEntityIds: raw.trigger_entity_ids,
    inputs: raw.inputs,
    thresholds: raw.thresholds,
    verdict: raw.verdict,
    decision: raw.decision as DecisionAction,
    severity: raw.severity,
  };
}
