/** A press on a tag of the globe. One queued event opens the rule that queued it, and one decision is shown in the
 *  Inspector. Several are listed in the left list, where a press shows one. */
import { queuedEventId } from "./badge-sources";
import { useDecisionData } from "../../store/decision-data";
import { useMatches } from "../../store/matches";
import { echoSelection } from "../../lib/selection-echo";
import type { Pile } from "../../lib/verdict-piles";

export function openBadge({ family, members }: Pile): void {
  const { toggleRule, toggleTag } = useMatches.getState();
  if (members.length > 1) return toggleTag(members.map((m) => m.entity.id));
  const { entity } = members[0];
  if (family === "queue") {
    const rule = useDecisionData.getState().reached.find((r) => queuedEventId(r) === entity.id);
    return rule && toggleRule(rule.id);
  }
  // The clock stays: back at the decision's own time the tags of the later ones would be gone.
  echoSelection({ kind: "entity", entity });
}
