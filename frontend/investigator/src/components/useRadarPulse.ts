/**
 * useRadarPulse - the at-rest pulse driver, extracted from GlobeMap so a test can mount it
 * (the same pattern as useBloomPulse).
 *
 * A 2400ms looping 0→1 sawtooth that writes welded maplibre paint imperatively (no React
 * state). Two consumers: the three fraud radar-ping rings (each offset by a third of the
 * cycle) and the landing of the stops of every line that is on. Under reduced motion the rings
 * hold one still phase (ringPhase) and a stop has its size at once.
 */
import { useEffect, type MutableRefObject } from "react";
import type maplibregl from "maplibre-gl";
import { linear, prefersReducedMotion, tween } from "../lib/tween";
import { ringFrame, ringPhase, landingScale, landingFraction, LANDING_FRAC } from "../lib/globe-motion";
import { usePlayhead } from "../store/playhead";
import type { LandingStop } from "../lib/globe/setupLayers";
import { setFeatureStateGuarded } from "./useBloomPulse";

/** How much larger than at rest a stop is at its own time. */
const LANDING_GAIN = 0.6;

/** The size of a stop as the line reaches it, 1 being its size at rest: largest at its own time, and 1 once
 *  the playhead is `span` past it. A press and a step put the playhead exactly on that time, so a stop is
 *  never smaller than at rest. It is a function of the playhead alone, so a scrub back undoes it. */
export function stopScale(playhead: number, ts: number, span: number): number {
  if (playhead < ts) return 1;
  return Math.max(1, 1 + LANDING_GAIN * (1 - landingScale(landingFraction(playhead, ts, span))));
}

interface RadarPulseDeps {
  mapRef: MutableRefObject<maplibregl.Map | null>;
  mapLoadedRef: MutableRefObject<boolean>;
  /** The visible stops of the lines that are on, mirrored by GlobeMap. */
  stopsRef: MutableRefObject<readonly LandingStop[]>;
}

export function useRadarPulse({ mapRef, mapLoadedRef, stopsRef }: RadarPulseDeps): void {
  useEffect(() => {
    // The stops whose size is not the one at rest, as the map has them. A story holds hundreds of stops and
    // few of them land at a time, so only a change is written; a new style has dropped every state.
    let landing = new Map<string, LandingStop & { land: number }>();
    let style: maplibregl.Style | null = null;
    return tween({
      values: [0, 1],
      duration: 2400,
      ease: linear,
      loop: true,
      onUpdate: (v) => {
        const map = mapRef.current;
        // map.style is gone while a WebGL context is lost; a getLayer then throws, and a throw
        // in this frame would end the loop for the life of the page.
        if (map && mapLoadedRef.current && map.style) {
          const frames = ringFrame(ringPhase(v, prefersReducedMotion()));
          for (let i = 0; i < frames.length; i++) {
            const id = `ml-fraud-ping-${i}`;
            if (!map.getLayer(id)) continue;
            map.setPaintProperty(id, "circle-radius", frames[i].radiusPx);
            map.setPaintProperty(id, "circle-stroke-opacity", frames[i].strokeOpacity);
            map.setPaintProperty(id, "circle-stroke-width", frames[i].strokeWidthPx);
          }
          // The landing: each stop's dot is scaled by the `land` feature-state, keyed to the PLAYHEAD (not
          // wall-clock). The radar-ping above stays an ambient wall-clock loop (decoration, not state).
          if (style !== map.style) landing.clear();
          style = map.style;
          const { playhead, minTime, maxTime } = usePlayhead.getState();
          const span = (maxTime - minTime) * LANDING_FRAC;
          const next: typeof landing = new Map();
          for (const stop of prefersReducedMotion() ? [] : stopsRef.current) {
            const land = stopScale(playhead, stop.ts, span);
            if (land !== 1) next.set(`${stop.source}:${stop.id}`, { ...stop, land });
          }
          for (const [key, { source, id }] of landing) {
            if (!next.has(key)) setFeatureStateGuarded(map, source, id, { land: 1 });
          }
          for (const [key, { source, id, land }] of next) {
            if (landing.get(key)?.land !== land) setFeatureStateGuarded(map, source, id, { land });
          }
          landing = next;
        }
      },
    });
    // The refs are stable for the life of GlobeMap; the loop reads .current each tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
