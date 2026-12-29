// frontend/investigator/src/lib/arc-cascade.ts
/**
 * Pure playhead → draw-fraction map for a Path's cascade. The share is that of
 * the last event the playhead has reached, so the line never runs toward a place
 * before the event there has happened. Nodes must be in time order.
 */
import type { PathNode } from "./paths";

export function cascadeDrawFrac(playheadMs: number, nodes: PathNode[]): number {
  return nodes.findLast((n) => n.ts <= playheadMs)?.frac ?? 0;
}
