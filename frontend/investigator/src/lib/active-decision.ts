import type { Decision } from "./decisions";
import type { Entity } from "./entity";

/**
 * ALL decisions whose landing trigger the playhead has reached - the case's
 * findings so far, highest-severity first. It drives the decision rail: when more than one
 * detector fires on a case (e.g. the impossible-travel RULE and the ml-anomaly
 * MODEL both flag Marcus's Lagos cash-out), every finding is reachable, not just
 * one of them. Coordless behavioral triggers count - they
 * have no globe anchor but are real findings.
 */
export function reachedDecisions(
  decisions: Decision[],
  playheadMs: number,
  entitiesByKind: Record<string, Entity[]>,
): Decision[] {
  const byId = new Map<string, Entity>();
  for (const list of Object.values(entitiesByKind)) {
    for (const e of list) byId.set(e.id, e);
  }
  const reached = decisions.filter((d) => {
    const triggerId = d.triggerEntityIds[d.triggerEntityIds.length - 1];
    const entity = triggerId ? byId.get(triggerId) : undefined;
    return !!entity && playheadMs >= entity.timestamp;
  });
  return reached.sort((a, b) => b.severity - a.severity);
}
