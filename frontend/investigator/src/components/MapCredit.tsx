import type { ReactNode } from "react";

/** The map's attribution, as real clickable links. The basemap is OpenFreeMap (hosted OSM
 *  vector). OSM data is ODbL, so the OpenStreetMap + OpenMapTiles credit is
 *  REQUIRED (not optional): those two names stay on the map. The whole canonical line per
 *  openfreemap.org, "OpenFreeMap © OpenMapTiles Data from OpenStreetMap", stands in the
 *  settings menu under About. The map's own attribution control is off.
 *
 *  The case renders the map's line as the top row of its bottom
 *  stack (the case), so its bottom edge touches the panel below it
 *  and it never sits on that panel. It is as wide as its text and has a flat
 *  backing in the surface colour: with none, street labels ran through it at
 *  city zoom (FIX-2026-11-14-map-credit-unreadable-over-street-tiles). The
 *  strip stays pointer-events-none; only the <a> captures the pointer. */
export function MapCredit() {
  return (
    <div
      data-map-credit
      className="font-mono text-[9px] tracking-widest text-muted pointer-events-none flex w-fit items-center gap-2.5 h-[18px] px-1.5 bg-panel-bg"
    >
      <span className="flex gap-1">
        <span className="text-[color:var(--text)]">©</span>
        <Source href="https://www.openmaptiles.org/">OpenMapTiles</Source>
      </span>
      <span className="flex gap-1">
        <span className="text-[color:var(--text)]">©</span>
        <Source href="https://www.openstreetmap.org/copyright">OpenStreetMap</Source>
      </span>
    </div>
  );
}

/** The whole credit, one maker a line, for the settings menu. */
export function AboutCredits() {
  return (
    <div className="font-mono text-[9px] text-muted flex flex-col items-start gap-1.5 [&_a]:underline [&_a]:underline-offset-2">
      <Source href="https://openfreemap.org">OpenFreeMap</Source>
      <span>
        © <Source href="https://www.openmaptiles.org/">OpenMapTiles</Source>
      </span>
      <span>
        Data from <Source href="https://www.openstreetmap.org/copyright">OpenStreetMap</Source>
      </span>
      {/* The offset bands of the Time zones layer (public/data/timezones.LICENSE.txt). */}
      <Source href="https://github.com/treyerl/timezones">
        treyerl/timezones, MIT<span className="sr-only">, opens in a new tab</span>
      </Source>
    </div>
  );
}

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="pointer-events-auto hover:text-accent transition">
      {children}
    </a>
  );
}
