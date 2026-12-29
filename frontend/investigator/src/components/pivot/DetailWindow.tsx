import { WindowFrame } from "./WindowFrame";
import { echoSelection } from "../../lib/selection-echo";
import { useSchema } from "../../store/schema";
import { SectionRows } from "../inspector/ManifestFieldsSection";
import type { DetailWindowState } from "../../store/pivot";
import type { Entity } from "../../lib/entity";

interface Props {
  window: DetailWindowState;
  /** Layer-computed screen position (projection-aware for a tied window). */
  screenPos?: { x: number; y: number };
  /** Entity ahead of the playhead (layer-computed). */
  dimmed?: boolean;
  onTogglePin?: () => void;
  onDragTo?: (x: number, y: number) => void;
}

/** The record's own words, without the id they may lead with (a primary of "${id}, ${reason}"). */
function recordWords({ id, displayMetadata: { primaryLabel, secondaryLabel } }: Entity): string {
  if (primaryLabel === id) return secondaryLabel;
  const lead = `${id}, `;
  return primaryLabel.startsWith(lead) ? primaryLabel.slice(lead.length) : primaryLabel;
}

/** The window's pin ties it to its record's place on the map. */
const TIED = { name: "Unpin the window", tip: "Unpin the window, so it stays here when the map moves." };
const LOOSE = { name: "Pin the window to its place", tip: "Pin the window to its place, so it moves with the map." };

const HINT_ROW =
  "font-mono text-[9px] text-[color:var(--text-faint)] tracking-[0.18em] uppercase mt-2 pt-1.5 border-t border-panel-border hover:text-[color:var(--text-muted)] cursor-pointer text-left w-full";

/** One section of a record, in a window at the record's place on the map. */
export function DetailWindow({ window: w, screenPos, dimmed, onTogglePin, onDragTo }: Props) {
  const { entity, view, anchor } = w;
  const node = useSchema((s) => s.nodeFor(entity.kind));
  const section = node?.sections?.find((s) => s.id === view.sectionId);
  const words = recordWords(entity);
  const tied = anchor.type === "node";
  return (
    <WindowFrame
      id={w.id}
      title={[entity.id, view.label, words].filter(Boolean).join(", ")}
      heading={view.label}
      sub={words}
      anchorScreen={screenPos ?? (tied ? { x: 0, y: 0 } : { x: anchor.x, y: anchor.y })}
      z={w.z}
      pin={onTogglePin && { on: tied, ...(tied ? TIED : LOOSE), onPress: onTogglePin }}
      collapsed={w.collapsed}
      dimmed={dimmed}
      onDragTo={onDragTo}
    >
      {node && section ? (
        <SectionRows entity={entity} node={node} fields={section.fields} />
      ) : (
        // The active pack no longer declares this section (scenario switched): say so, invent nothing.
        <div className="font-mono text-[10px] text-[color:var(--text-faint)]">This scenario has no such section.</div>
      )}
      <button type="button" className={HINT_ROW} onClick={() => echoSelection({ kind: "entity", entity })}>
        Open in Inspector
      </button>
    </WindowFrame>
  );
}
