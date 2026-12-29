import { useDecisionData } from "../../store/decision-data";
import { useSelection } from "../../store/selection";
import { useMatches } from "../../store/matches";
import { usePivotData } from "../../store/pivot-data";
import { actionTextColor } from "../../lib/decisions";
import { DecisionPill } from "../DecisionPill";
import { rowTint } from "../row-tint";
import { InspectorSection } from "./InspectorSection";
import type { Decision } from "../../lib/decisions";
import type { SelectedEntity } from "../../types";

/** The selected entity's raw id, for trigger-relevance ordering. */
function selectedEntityId(selected: SelectedEntity | null): string | null {
  if (!selected) return null;
  switch (selected.kind) {
    case "login": return selected.login.id;
    case "place": return selected.place.id;
    case "account_event": return selected.event.id;
    case "transfer": return selected.transfer.id;
    case "entity": return selected.entity.id;
    default: return selected.tx.id;
  }
}

/** The selected entity's session thread, if its kind carries one. */
function selectedSessionId(selected: SelectedEntity | null): string | null {
  if (!selected) return null;
  switch (selected.kind) {
    case "login": return selected.login.session_id;
    case "account_event": return selected.event.session_id;
    case "transfer": return selected.transfer.session_id;
    default: return null;
  }
}

/**
 * Risk Indicators - what the rules say about the case, never what an investigator decided. One row per
 * playhead-reached rule, with ×N after its name for repeat triggers; click opens the
 * Matches window in rule mode on the group's lead decision.
 *
 * Relevance gate (2026-06-11 triage fix): the section renders only when at
 * least one decision is RELEVANT to the inspected entity - the entity is a
 * trigger, or shares a session thread with one. An ordinary baseline auth no
 * longer leads with the case verdict, so the entity's own detail (the
 * change's story) stays first. Relevant rows render full strength;
 * the case's other reached decisions ride along dimmed for context.
 */
export function DecisionsSection() {
  const reached = useDecisionData((s) => s.reached);
  const selected = useSelection((s) => s.selected);
  const toggleRule = useMatches((s) => s.toggleRule);
  const logins = usePivotData((s) => s.logins);
  const accountEvents = usePivotData((s) => s.accountEvents);
  const transfers = usePivotData((s) => s.transfers);

  if (reached.length === 0) return null;

  const selectedId = selectedEntityId(selected);
  const sessionId = selectedSessionId(selected);

  const triggerSession = (triggerId: string): string | null =>
    logins.find((l) => l.id === triggerId)?.session_id ??
    accountEvents.find((e) => e.id === triggerId)?.session_id ??
    transfers.find((t) => t.id === triggerId)?.session_id ??
    null;

  const isRelevant = (d: Decision): boolean => {
    if (selectedId && d.triggerEntityIds.includes(selectedId)) return true;
    if (sessionId) return d.triggerEntityIds.some((id) => triggerSession(id) === sessionId);
    return false;
  };

  // No selection (not reachable via Inspector, but safe): show the case's
  // reached decisions. With a selection, gate on relevance.
  if (selectedId && !reached.some(isRelevant)) return null;

  const relevance = (d: Decision) => (isRelevant(d) || !selectedId ? 0 : 1);
  const ordered = [...reached].sort(
    (a, b) => relevance(a) - relevance(b) || b.severity - a.severity,
  );
  const groups = new Map<string, Decision[]>();
  for (const d of ordered) {
    const g = groups.get(d.rule.id);
    if (g) g.push(d);
    else groups.set(d.rule.id, [d]);
  }
  const maxSeverity = (g: Decision[]) => Math.max(...g.map((d) => d.severity));
  const rows = [...groups.values()].sort(
    (a, b) => relevance(a[0]) - relevance(b[0]) || maxSeverity(b) - maxSeverity(a),
  );

  return (
    <InspectorSection title="Risk Indicators" data-eyes="INS-03">
      <div className="flex flex-col gap-2 py-0.5">
        {rows.map(([head, ...rest]) => (
          // A decline alone has a colour.
          <span key={head.rule.id} className="flex" {...rowTint(head.decision === "DECLINE" ? actionTextColor(head.decision) : null)}>
            <DecisionPill
              decision={head}
              emphasized={relevance(head) === 0}
              times={rest.length + 1}
              onClick={() => toggleRule(head.id)}
            />
          </span>
        ))}
      </div>
    </InspectorSection>
  );
}
