/**
 * Decision capsules and queued-event flags on the globe (owner request 2026-10-05). Decision
 * kinds (a manifest node with a decision mapping) draw here instead of as dots: each reached
 * decision at its place and, for the selected record, every decision carried by a record sharing
 * one of its values, lit at that record. Each event a reached rule decision queued flies a flag at
 * the event until a reached decision works it. Badges on one spot merge into a pile. Piles
 * recompute on moveend and on a change of the map's shape, not per frame. A switched-off kind or
 * value of the Layers menu draws no capsule and no flag, and a solo draws only the capsules of the
 * decisions it holds (hooks/useShownDecisions).
 *
 * A capsule hangs under its place. Where a circle of the investigator's path stands there it hangs
 * lower, clear of the circle and its sign, and it comes back up when the circle goes. A press opens
 * what the badge says; a right press opens the menu of the record it speaks of, or the list of them.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type maplibregl from "maplibre-gl";
import { BadgeMarker } from "./BadgeMarker";
import { VerdictCapsule } from "./VerdictCapsule";
import { QueueFlag } from "./QueueFlag";
import { useStamp } from "../../hooks/useMoment";
import { badgeName, badgeSources, lastCrossing } from "./badge-sources";
import { openBadge } from "./open-badge";
import { useRowsOnGlobe } from "../paths/custom-path-map";
import { TAG_GAP, dropUnder, type Project } from "../paths/disc-rows";
import { useShownDecisions } from "../../hooks/useShownDecisions";
import { landingOf } from "../../lib/boot-focus";
import { drawRecordOf } from "../../lib/marks/draw";
import { canonicalKind, recordKey, type RecordRef } from "../../lib/marks/types";
import type { ScenarioNode } from "../../lib/scenarios";
import type { DecisionView } from "../../lib/verdicts";
import { pileItems, type Pile } from "../../lib/verdict-piles";
import { isOccludedByGlobe } from "../../lib/node-anchor";
import { mapIsFlat } from "../../lib/globe/projection";
import { useDecisionData } from "../../store/decision-data";
import { useLitKeys } from "../../store/lit";
import { useSchema } from "../../store/schema";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSelection } from "../../store/selection";
import { openTagMenuFrom } from "../../store/tag-menu";

const REACH = { x: 44, y: 16 };
/** About half a capsule's width: its words at the widest scheme's size, and the padding of each. */
const halfWidth = (pile: Pile): number => pile.segments.reduce((w, s) => w + s.word.length * 8 + (s.count > 1 ? 34 : 18), 0) / 2;

/** The records a badge speaks of: the one each decision lands on, or the event that waits. None while they have not loaded. */
function recordsOf(pile: Pile, decisions: readonly DecisionView[], nodes: readonly ScenarioNode[]): RecordRef[] {
  const rows = usePivotData.getState();
  const refs = pile.members.flatMap((m): RecordRef[] => {
    if (pile.family === "queue") return [{ kind: canonicalKind(m.entity.kind), id: m.entity.id }];
    const decision = decisions.find((d) => d.id === m.countKey);
    const match = decision && landingOf(decision, nodes, rows);
    if (!match) return [];
    const { kind, id } = drawRecordOf(match);
    return [{ kind: canonicalKind(kind), id }];
  });
  return [...new Map(refs.map((r) => [recordKey(r), r])).values()];
}

export function GlobeBadgeLayer({ map }: { map: maplibregl.Map | null }) {
  const nodes = useSchema((s) => s.nodes);
  const stamp = useStamp();
  const { shownEntities, all, decisions } = useShownDecisions();
  const entities = usePivotData((s) => s.entities);
  const queued = useDecisionData((s) => s.reached);
  const playhead = usePlayhead((s) => s.playhead);
  const windowed = usePlayhead((s) => s.maxTime > s.minTime);
  const selected = useSelection((s) => (s.selected?.kind === "entity" ? s.selected.entity : null));
  // The camera centre after the last move: a new value re-projects the piles.
  const [center, setCenter] = useState<{ lng: number; lat: number } | null>(null);

  // A change of shape moves no camera, so the library's projectiontransition re-projects the piles too.
  useEffect(() => {
    if (!map) return;
    const onMoveEnd = () => {
      const c = map.getCenter();
      setCenter({ lng: c.lng, lat: c.lat });
    };
    map.on("moveend", onMoveEnd);
    map.on("projectiontransition", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      map.off("projectiontransition", onMoveEnd);
    };
  }, [map]);

  // Membership only changes when the playhead crosses a timestamp: key the sources on that. The
  // crossing reads the whole list, so a switch moves no step.
  const at = windowed ? lastCrossing(entities, playhead) : Infinity;
  // `decisions` leaves out what the Layers switches hide, so no flag flies at a hidden event and no capsule
  // draws for one, and what a solo leaves out. The flags and their clearing read `all`.
  const sources = useMemo(
    () => badgeSources(decisions, all, queued, selected, shownEntities, at),
    [decisions, all, queued, selected, shownEntities, at],
  );
  const anyLit = sources.some((s) => s.lit);

  const piles = useMemo(() => {
    if (!map) return [];
    const c = center ?? map.getCenter();
    // The flat map has no far side, so no capsule is hidden there.
    const flat = mapIsFlat(map);
    const items = sources
      .filter((s) => flat || !isOccludedByGlobe({ lng: c.lng, lat: c.lat }, s.lngLat))
      .map((s) => {
        const p = map.project([s.lngLat.lng, s.lngLat.lat]);
        return { ...s, x: p.x, y: p.y };
      });
    return pileItems(items, REACH);
  }, [map, sources, center]);

  // While Matches or a path is open, a badge with no record inside it is grey, whatever is selected. Kept
  // between ticks: the record of each decision is looked up in the whole story.
  const lit = useLitKeys();
  const outside = useMemo(() => {
    if (lit === null) return null;
    const holds = (p: Pile) => [...p.members.map((m) => m.entity), ...recordsOf(p, all, nodes)].some((r) => lit.has(recordKey(r)));
    return new Set(piles.filter((p) => !holds(p)).map((p) => p.key));
  }, [lit, piles, all, nodes]);

  // The circles are laid out again at rest too, so a new row re-hangs the capsules.
  const rows = useRowsOnGlobe((s) => s.rows);
  const drops = useMemo(() => {
    const project: Project = (p) => ({ ...map!.project(p), far: false });
    return new Map(rows.length === 0 ? [] : piles.map((p) => [p.key, p.family === "decision" ? dropUnder([p.anchor, ...p.members].map((m) => map!.project(m.lngLat)), halfWidth(p), rows, project) : 0]));
  }, [map, piles, rows]);

  const activate = useCallback((pile: Pile, trigger: HTMLElement) => openBadge(pile, trigger, nodes), [nodes]);

  if (!map) return null;
  return (
    <>
      {piles.map((pile) => {
        const decision = pile.family === "decision";
        return (
          <BadgeMarker
            key={pile.key}
            map={map}
            lng={pile.anchor.lngLat.lng}
            lat={pile.anchor.lngLat.lat}
            anchor={decision ? "top" : "bottom-left"}
            offsetY={decision ? TAG_GAP + (drops.get(pile.key) ?? 0) : -2}
            name={badgeName(pile, nodes, stamp)}
            onActivate={(trigger) => activate(pile, trigger)}
            onMenu={(e, trigger) => {
              const records = recordsOf(pile, all, nodes);
              if (records.length > 0) openTagMenuFrom(e, records, "plate", trigger);
            }}
          >
            {decision
              ? <VerdictCapsule segments={pile.segments} lit={pile.lit} dim={!outside && anyLit && !pile.lit} outside={outside?.has(pile.key)} />
              : <QueueFlag text={pile.anchor.word} count={pile.members.length} outside={outside?.has(pile.key)} />}
          </BadgeMarker>
        );
      })}
    </>
  );
}
