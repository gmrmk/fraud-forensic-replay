/**
 * The places of a story where a record stands that its own decisions or rules hold against it:
 * which records, from when, and how the globe's layers draw such a place (one small red dot with
 * a soft halo in place of every disc there, and one ring source with one point a place).
 */
import { describe, it, expect, vi } from "vitest";
import type maplibregl from "maplibre-gl";
import { createPropertyExpression, featureFilter, latest } from "@maplibre/maplibre-gl-style-spec";
import { alarmedRecords, overlaysOf } from "../verdicts";
import { alarmPlaces, genericFC, recolourGenericFC, redPlaces, visibleGeneric } from "./generic-markers";
import globeSource from "../../components/GlobeMap.tsx?raw";
import appSource from "../../App.tsx?raw";
import type { ScenarioNode } from "../scenarios";
import { repopulateGlobeSources, setupLayers, type GlobeSourceData } from "./setupLayers";
import { repaintGlobeColors } from "./repaint";
import { resolvePalette } from "../../theme/resolve";
import { COLOR_MODES, THEMES } from "../../theme/axes";
import { manifestRowToEntity } from "../adapters/manifest-row";
import { verdictNode } from "../verdict-fixtures";
import { ML_DOT_RADIUS, ML_HALO_OPACITY, ML_HALO_RADIUS, ML_MAGNITUDE_MAX_RADIUS } from "./constants";
import type { Entity } from "../entity";

vi.mock("./worldBase", () => ({ attachWorldBase: vi.fn(() => vi.fn()) }));

const clock = (h: number): string => `2026-06-09T${String(h).padStart(2, "0")}:00:00Z`;
const at = (h: number): number => Date.parse(clock(h));
const decision = (id: string, state: string, worked: string[], h: number) =>
  manifestRowToEntity(verdictNode, { id, state, finding: state, acct: "a1", worked, when: clock(h), y: 1, x: 2 });
const decisions = (...rows: Entity[]) => overlaysOf(rows, [verdictNode]);
const sorted = (ids: readonly string[]) => [...ids].sort();

describe("which records are held against", () => {
  it("takes what a decision that is not a pass names, before the decision's own time too, and what a rule fired on", () => {
    const list = decisions(decision("d1", "FAIL", ["a"], 9), decision("d2", "WAITING", ["b"], 10));
    expect(sorted(alarmedRecords(list, ["c", "a"], at(1)))).toEqual(["a", "b", "c"]);
  });

  it("gives a record that only a pass names none", () => {
    const list = decisions(decision("d1", "PASS", ["a"], 9));
    expect(alarmedRecords(list, [], at(1))).toEqual([]);
    expect(alarmedRecords(list, [], at(12))).toEqual([]);
  });

  it("takes a rule's record off from the time a pass on it is reached, and back on before it", () => {
    const list = decisions(decision("d1", "PASS", ["a"], 9));
    expect(alarmedRecords(list, ["a"], at(8))).toEqual(["a"]);
    expect(alarmedRecords(list, ["a"], at(9))).toEqual([]);
  });

  it("follows the latest reached decision on a record", () => {
    const list = decisions(decision("d1", "FAIL", ["a", "b"], 9), decision("d2", "PASS", ["a"], 10), decision("d3", "FAIL", ["a"], 11));
    expect(sorted(alarmedRecords(list, [], at(9)))).toEqual(["a", "b"]);
    expect(alarmedRecords(list, [], at(10))).toEqual(["b"]);
    expect(sorted(alarmedRecords(list, [], at(11)))).toEqual(["a", "b"]);
  });

  it("has none for a story with no decisions and no rule that fired", () => {
    expect(alarmedRecords([], [], at(12))).toEqual([]);
  });
});

const spot = { lat: 51, lng: 0 };
const york = { lat: 40, lng: -74 };
const free = { lat: 1, lng: 2 };
const ent = (id: string, h: number, coords: Entity["coords"] = spot): Entity => ({
  id, kind: "hop", timestamp: at(h), coords, fields: {},
  displayMetadata: { primaryLabel: id, secondaryLabel: "", paletteKind: "hop", pivotableFields: [] },
});
// "a" and "c" are held. "b" and "d" stand where "a" does and are not; "e" stands where nothing is held.
const records = [ent("b", 1), ent("a", 2), ent("d", 4), ent("c", 4, york), ent("e", 4, free), ent("nowhere", 4, null)];
const alarmed = new Set(["a", "c", "nowhere", "tx-1"]);
const fcAt = (h: number) => genericFC(visibleGeneric(records, at(h), true), [], {}, new Map(), alarmed);
const flagged = (fc: GeoJSON.FeatureCollection) => fc.features.filter((f) => f.properties?.alarm === 1).map((f) => f.properties?.id);

describe("the globe's features", () => {
  it("flags every record at a place where a held one stands, from the held one's time on, and none elsewhere", () => {
    expect(flagged(fcAt(1))).toEqual([]);
    expect(flagged(fcAt(2))).toEqual(["b", "a"]);
    expect(flagged(fcAt(4))).toEqual(["b", "a", "d", "c"]);
  });

  it("keeps every record in the source, and the flag when the colours are swapped", () => {
    const fc = recolourGenericFC(fcAt(4), new Map([["hop", { mark: "#123456", text: "#123456" }]]));
    expect(fc.features.map((f) => f.properties?.id)).toEqual(["b", "a", "d", "c", "e"]);
    expect(flagged(fc)).toEqual(["b", "a", "d", "c"]);
  });

  it("names each red place once", () => {
    expect([...redPlaces(records, alarmed)]).toEqual(["0,51", "-74,40"]);
  });

  it("gives the ring one point for each place, with the place as its id", () => {
    const places = alarmPlaces(fcAt(4)).features;
    expect(places.map((f) => [(f.geometry as GeoJSON.Point).coordinates, f.properties?.id])).toEqual([
      [[0, 51], "0,51"],
      [[-74, 40], "-74,40"],
    ]);
    expect(alarmPlaces(fcAt(1)).features).toEqual([]);
  });

  // While Matches or a path is open, a place keeps its red only for a lit record that stands there.
  it("keeps a place red while one record there is lit, and gives a place without one no halo and no ring", () => {
    const lit = (...keys: string[]) => genericFC(visibleGeneric(records, at(4), true), [], {}, new Map(), alarmed, new Set(keys));
    const places = (fc: GeoJSON.FeatureCollection) => alarmPlaces(fc).features.map((f) => f.properties?.id);
    expect(places(lit("hop:a"))).toEqual(["0,51"]);
    expect(places(lit("hop:b", "hop:e"))).toEqual(["0,51"]);
    expect(places(lit("hop:e"))).toEqual([]);
    expect(places(lit("hop:a", "hop:c"))).toEqual(["0,51", "-74,40"]);
  });

  it("flags nothing in the card story and the account story: they draw no kind through this source", () => {
    const manifests = import.meta.glob<string>("../../../../../backend/scenarios/*.scenario.json", { query: "?raw", import: "default", eager: true });
    const nodes = Object.values(manifests).map((raw) => JSON.parse(raw) as { id: string; nodes: ScenarioNode[] });
    for (const id of ["card-fraud", "priya-ato"]) {
      const story = nodes.find((m) => m.id === id);
      expect(story, id).toBeDefined();
      // A kind read from a file with no decision mapping is the only one drawn by the generic source.
      expect(story!.nodes.filter((n) => n.source === "json" && !n.decision), id).toEqual([]);
    }
    const worked = decision("d1", "FAIL", ["tx-1"], 9);
    expect(genericFC([worked], [verdictNode], {}, new Map(), new Set(["tx-1", worked.id])).features).toEqual([]);
  });
});

type Layer = { id: string; type: string; source?: string; filter?: unknown; paint: Record<string, unknown> };
function build(theme: (typeof THEMES)[number], color: (typeof COLOR_MODES)[number]) {
  const layers: Layer[] = [];
  const map = {
    addSource: vi.fn(),
    addLayer: vi.fn((l: Layer) => void layers.push(l)),
    getLayer: vi.fn(() => undefined),
    getSource: vi.fn(() => undefined),
    getStyle: vi.fn(() => ({ layers: [] })),
    setSky: vi.fn(),
    getCanvas: vi.fn(() => ({ style: {} })),
    on: vi.fn(() => ({ unsubscribe: () => {} })),
  };
  setupLayers(
    map as unknown as maplibregl.Map,
    { linesRef: { current: { coloured: [], grey: [] } } } as unknown as Parameters<typeof setupLayers>[1],
    resolvePalette(theme, color),
  );
  const layer = (id: string) => layers.find((l) => l.id === id)!;
  const source = (id: string) => map.addSource.mock.calls.find((c: unknown[]) => c[0] === id)?.[1];
  return { layers, layer, source };
}

type Key = "circle-radius" | "circle-opacity" | "circle-stroke-width" | "circle-stroke-opacity";
function value(layer: Layer, key: Key, properties: Record<string, unknown> = {}, state: Record<string, number> = {}): number {
  const expr = layer.paint[key];
  if (typeof expr === "number") return expr;
  const compiled = createPropertyExpression(expr, latest.paint_circle[key] as never);
  if (compiled.result !== "success") throw new Error(JSON.stringify(compiled.value));
  return compiled.value.evaluate({ zoom: 2 }, { type: 1, properties } as never, state) as number;
}
const passes = (layer: Layer, properties: Record<string, unknown>): boolean =>
  layer.filter === undefined || featureFilter(layer.filter as never).filter({ zoom: 2 }, { type: 1, properties } as never);

describe("the layers", () => {
  const { layers, layer, source } = build("dark", "quiet");
  const held = { alarm: 1, scale: 1 };
  const other = { scale: 1 };

  it("draw no disc and no dot in its own colour at a red place, and every other record as before", () => {
    expect(passes(layer("ml-generic-dot"), held)).toBe(false);
    expect(passes(layer("ml-generic-dot"), other)).toBe(true);
    expect(value(layer("ml-generic-halo"), "circle-opacity", held)).toBe(0);
    expect(value(layer("ml-generic-halo"), "circle-opacity", other)).toBe(ML_HALO_OPACITY);
  });

  it("keep the record pressable there, 12 px round, whatever size the amount gives its disc", () => {
    const halo = layer("ml-generic-halo");
    expect(passes(halo, held)).toBe(true);
    expect(value(halo, "circle-radius", held)).toBe(12);
    expect(value(halo, "circle-radius", { alarm: 1 })).toBe(12);
    expect(value(halo, "circle-radius", other)).toBe(ML_HALO_RADIUS - ML_DOT_RADIUS + ML_MAGNITUDE_MAX_RADIUS);
    expect(value(halo, "circle-radius")).toBe(ML_HALO_RADIUS);
  });

  it("draw the red dot at 4.5 px, larger while the record there is the selected one", () => {
    const dot = layer("ml-alarm-dot");
    expect(dot.source).toBe("ml-generic");
    expect([passes(dot, held), passes(dot, other)]).toEqual([true, false]);
    expect(value(dot, "circle-radius", held)).toBe(4.5);
    expect(value(dot, "circle-radius", held, { sel: 1.5 })).toBe(6.75);
    expect(value(dot, "circle-radius", held, { land: 1.6 })).toBeCloseTo(7.2, 9);
    expect(value(dot, "circle-opacity", held)).toBe(1);
    expect(dot.paint["circle-stroke-width"]).toBeUndefined();
  });

  it("draw a red record that is not lit as every other grey dot, 9 px of target around it", () => {
    const grey = { ...held, dim: 1 };
    expect(passes(layer("ml-alarm-dot"), grey)).toBe(false);
    expect(passes(layer("ml-generic-dot"), grey)).toBe(false);
    expect(passes(layer("ml-generic-unlit"), grey)).toBe(true);
    expect(value(layer("ml-generic-halo"), "circle-opacity", grey)).toBe(0);
    expect(value(layer("ml-generic-halo"), "circle-radius", grey)).toBe(ML_HALO_RADIUS);
  });

  it("draw one soft halo a place, 9 px at 30 percent", () => {
    const halo = layer("ml-alarm-halo");
    expect(halo.source).toBe("ml-alarm");
    expect([value(halo, "circle-radius"), value(halo, "circle-opacity")]).toEqual([9, 0.3]);
    expect(source("ml-alarm")).toMatchObject({ promoteId: "id" });
  });

  it("draw the ring from the place's progress, and nothing without one", () => {
    const ring = layer("ml-alarm-ring");
    expect(ring.source).toBe("ml-alarm");
    expect(value(ring, "circle-stroke-opacity")).toBe(0);
    expect([value(ring, "circle-radius", {}, { ring: 0 }), value(ring, "circle-stroke-opacity", {}, { ring: 0 })]).toEqual([6, 0.55]);
    expect([value(ring, "circle-radius", {}, { ring: 0.5 }), value(ring, "circle-stroke-opacity", {}, { ring: 0.5 })]).toEqual([11.5, 0.275]);
    expect([value(ring, "circle-radius", {}, { ring: 1 }), value(ring, "circle-stroke-opacity", {}, { ring: 1 })]).toEqual([17, 0]);
    expect(value(ring, "circle-stroke-width")).toBe(1);
    expect(ring.paint["circle-color"]).toBe("rgba(0,0,0,0)");
  });

  it("lie over every other generic dot: the ring, the halo, then the dot", () => {
    const ids = layers.map((l) => l.id);
    const order = ["ml-generic-dot", "ml-alarm-ring", "ml-alarm-halo", "ml-alarm-dot"].map((id) => ids.indexOf(id));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  const reds = [["ml-alarm-dot", "circle-color"], ["ml-alarm-halo", "circle-color"], ["ml-alarm-ring", "circle-stroke-color"]] as const;
  const cells = THEMES.flatMap((theme) => COLOR_MODES.map((color) => [theme, color] as const));
  it.each(cells)("%s %s: dot, halo and ring take the scheme's alarm colour, at the start and on a repaint", (theme, color) => {
    const { alarm } = resolvePalette(theme, color);
    const built = build(theme, color);
    const writes: unknown[][] = [];
    repaintGlobeColors(
      { getLayer: () => ({}), setPaintProperty: (...a: unknown[]) => void writes.push(a), setSky: () => {} } as unknown as maplibregl.Map,
      resolvePalette(theme, color),
    );
    for (const [id, key] of reds) {
      expect(built.layer(id).paint[key], id).toBe(alarm);
      expect(writes, id).toContainEqual([id, key, alarm]);
    }
  });

  it("send the features and the ring's places again after a basemap swap", () => {
    const sent: Record<string, unknown> = {};
    const map = {
      getSource: (id: string) => ({ setData: (d: unknown) => void (sent[id] = d) }),
      getLayer: () => undefined,
      setFilter: () => {},
    } as unknown as maplibregl.Map;
    const genericData = fcAt(4);
    repopulateGlobeSources(map, {
      transactions: [], logins: [], places: [], fraudTransactions: [], genericData,
      showPlaces: true, showTimezone: false, tzBands: null, playhead: at(4),
    } as GlobeSourceData);
    expect(sent["ml-generic"]).toBe(genericData);
    expect(sent["ml-alarm"]).toEqual(alarmPlaces(genericData));
  });
});

// GlobeMap needs a WebGL map and is mounted by no test, so its wiring is read from source.
describe("GlobeMap wires the red places", () => {
  it("is handed the story's rule decisions and sends the ring's source its places", () => {
    expect(appSource).toMatch(/ruleDecisions=\{decisions\}/);
    expect(globeSource).toMatch(/src\("ml-alarm"\)\?\.setData\(alarmData\)/);
  });

  it("reads what is held against at the playhead, and builds the features again when that changes", () => {
    expect(globeSource).toMatch(/alarmedRecords\(overlays, fired, playhead\), \[overlays, fired, playhead\]/);
    expect(globeSource).toMatch(/genericFC\(genericEntities, schemaNodes, magnitudeMax, ink, new Set\(alarmed\), lit\),\s*\[genericEntities, schemaNodes, magnitudeMax, ink, alarmed, lit\]/);
  });

  it("gives the ring's hook the whole pack, so a layer or a row switched on starts no ring", () => {
    expect(globeSource).toMatch(/useAlarmRing\(\{\s*mapRef,\s*entities:\s*packEntities,\s*alarmed,\s*playhead\s*\}\)/);
  });
});
