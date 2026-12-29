/**
 * useAlarmRing - one ring opens at a place as it turns red while the case plays, then nothing moves.
 *
 * The red places are read from the whole pack at the playhead, not from what the globe draws, so a
 * layer or a row switched on is not a place turning red. The set is remembered at every change, ring
 * or not: a step, a drag or an opening story leaves no ring owed, and a place that lost its red rings
 * again when play gives it back. The playhead decides what is red; the tween's frame stamp only times
 * the ring, and its last value leaves the ring unseen.
 */
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import type maplibregl from "maplibre-gl";
import { linear, prefersReducedMotion, tween } from "../lib/tween";
import { redPlaces, visibleGeneric } from "../lib/globe/generic-markers";
import { useStableList } from "../hooks/useStableList";
import { usePlayhead } from "../store/playhead";
import { setFeatureStateGuarded } from "./useBloomPulse";
import type { Entity } from "../lib/entity";

export const ALARM_RING_MS = 1_100;

interface AlarmRingDeps {
  mapRef: MutableRefObject<maplibregl.Map | null>;
  /** The whole pack's records, whatever the globe's switches show. */
  entities: readonly Entity[];
  /** The ids held against at `playhead` (lib/verdicts alarmedRecords). */
  alarmed: readonly string[];
  playhead: number;
}

export function useAlarmRing({ mapRef, entities, alarmed, playhead }: AlarmRingDeps): void {
  const places = useStableList(
    useMemo(() => [...redPlaces(visibleGeneric(entities, playhead, true), new Set(alarmed))], [entities, alarmed, playhead]),
  );
  const seen = useRef<ReadonlySet<string> | null>(null);
  const open = useRef(new Map<string, () => void>());

  useEffect(() => {
    const before = seen.current;
    seen.current = new Set(places);
    const { isPlaying, isScrubbing } = usePlayhead.getState();
    if (!before || !isPlaying || isScrubbing || prefersReducedMotion()) return;
    for (const id of places) {
      if (before.has(id)) continue;
      open.current.get(id)?.();
      open.current.set(
        id,
        tween({
          values: [0, 1],
          duration: ALARM_RING_MS,
          ease: linear,
          onUpdate: (ring) => {
            const map = mapRef.current;
            if (map) setFeatureStateGuarded(map, "ml-alarm", id, { ring });
          },
        }),
      );
    }
  }, [places, mapRef]);

  useEffect(() => {
    const running = open.current;
    return () => running.forEach((stop) => stop());
  }, []);
}
