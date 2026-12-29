import { beforeEach, describe, expect, it, vi } from "vitest";
import type maplibregl from "maplibre-gl";
import { bindGlobePress } from "./globe-press";
import type { MarkerHandlers } from "../../components/useBloomPulse";
import { useCrowdFan } from "../../store/crowd-fan";
import { useTagMenu } from "../../store/tag-menu";
import type { Entity } from "../entity";
import type { LoginEvent, Place, Transaction } from "../../types";

/** A record lying under the pointer: its halo layer, its id and, on the manifest layer, its kind. */
type Hit = [layer: string, id: string, kind?: string];

/** A map that records its plain listeners and answers the query round a press with the hits given to it. */
function mockMap() {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("tabindex", "0");
  const live: { type: string; fn: (e: unknown) => void }[] = [];
  let hits: Hit[] = [];
  const map = {
    on: (type: string, fn: (e: unknown) => void) => void live.push({ type, fn }),
    off: (type: string, fn: (e: unknown) => void) => {
      const i = live.findIndex((l) => l.type === type && l.fn === fn);
      if (i >= 0) live.splice(i, 1);
    },
    getLayer: (id: string) => ({ id }),
    queryRenderedFeatures: () => hits.map(([layer, id, kind]) => ({ layer: { id: layer }, properties: { id, kind } })),
    getCanvas: () => canvas,
  } as unknown as maplibregl.Map;
  const press = (under: Hit[], target: EventTarget = canvas) => {
    hits = under;
    live.filter((l) => l.type === "click").forEach((l) => l.fn({ point: { x: 40, y: 60 }, originalEvent: { target, clientX: 612, clientY: 340 } }));
  };
  return { map, canvas, live, press };
}

const fraud = { id: "t1", is_fraud: 1, merchant_lat: 6, merchant_lng: 3 } as Transaction;
const auth = { id: "t2", is_fraud: 0, merchant_lat: 7, merchant_lng: 4 } as Transaction;
const login = { id: "l1", ip_lat: 1, ip_lng: 2 } as LoginEvent;
const place = { id: "p1", lat: 5, lng: 8 } as Place;
const stop = (id: string) => ({ id, kind: "stop", coords: { lat: 29, lng: -95 } }) as unknown as Entity;
const MANY = Array.from({ length: 9 }, (_, i) => stop(`st-${i + 1}`));
const record = MANY[0];
const stops = (n: number): Hit[] => MANY.slice(0, n).map((e) => ["ml-generic-halo", e.id, "stop"]);
const refs = (n: number) => MANY.slice(0, n).map((e) => ({ kind: "stop", id: e.id }));

const handlers = (navigate = vi.fn()): { current: MarkerHandlers | null } => ({
  current: { transactions: [fraud, auth], logins: [login], places: [place], genericEntities: MANY, navigate },
});

beforeEach(() => {
  useCrowdFan.setState({ req: null });
  useTagMenu.setState({ req: null, seq: 0 });
});

describe("bindGlobePress", () => {
  it("a press of one dot of each of the four layers goes to its record", () => {
    const { map, press } = mockMap();
    const navigate = vi.fn();
    bindGlobePress(map, handlers(navigate));
    press([["ml-auths-halo", "t1"]]);
    press([["ml-auths-halo", "t2"]]);
    press([["ml-logins-halo", "l1"]]);
    press([["ml-places-halo", "p1"]]);
    press([["ml-generic-halo", "st-1", "stop"]]);
    expect(navigate.mock.calls).toEqual([
      [{ kind: "fraud", tx: fraud }],
      [{ kind: "auth", tx: auth }],
      [{ kind: "login", login }],
      [{ kind: "place", place }],
      [{ kind: "entity", entity: record }],
    ]);
    expect(useCrowdFan.getState().req).toBeNull();
  });

  it("a press on a record that is not in the data goes nowhere, and the data is read at the press", () => {
    const { map, press } = mockMap();
    const navigate = vi.fn();
    const ref: { current: MarkerHandlers | null } = { current: null };
    bindGlobePress(map, ref);
    press(stops(1));
    ref.current = handlers(navigate).current;
    press([["ml-auths-halo", "gone"]]);
    press([]);
    expect(navigate).not.toHaveBeenCalled();
    press([...stops(1), ["ml-auths-halo", "gone"]]);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(useCrowdFan.getState().req).toBeNull();
  });

  it("a press on two to eight records asks for the fan at the nearest one's place, and goes to none", () => {
    for (const n of [2, 8]) {
      const { map, press } = mockMap();
      const navigate = vi.fn();
      bindGlobePress(map, handlers(navigate));
      press(stops(n));
      expect(useCrowdFan.getState().req).toEqual({ records: refs(n), lngLat: { lng: -95, lat: 29 } });
      expect(useTagMenu.getState().req).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    }
  });

  it("a transaction on its place is two records, so both are offered", () => {
    const { map, press } = mockMap();
    bindGlobePress(map, handlers());
    press([
      ["ml-auths-halo", "t1"],
      ["ml-places-halo", "p1"],
    ]);
    expect(useCrowdFan.getState().req).toEqual({
      records: [
        { kind: "auth", id: "t1" },
        { kind: "place", id: "p1" },
      ],
      lngLat: { lng: 3, lat: 6 },
    });
  });

  it("a press on nine records opens the list of them, where a press goes to the record without turning the globe", () => {
    const { map, press, canvas } = mockMap();
    const navigate = vi.fn();
    bindGlobePress(map, handlers(navigate));
    press(stops(9));
    const req = useTagMenu.getState().req!;
    expect(req).toMatchObject({ records: refs(9), door: "globe", at: { x: 612, y: 340 }, rect: null, onMap: true });
    expect(req.opener).toBe(canvas);
    expect(useCrowdFan.getState().req).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    req.pick!({ kind: "stop", id: "st-3" });
    expect(navigate.mock.calls).toEqual([[{ kind: "entity", entity: MANY[2] }, { pan: false }]]);
  });

  it("every press on the globe itself closes the fan that stands, and a press on a drawn element is left alone", () => {
    const { map, press } = mockMap();
    const navigate = vi.fn();
    bindGlobePress(map, handlers(navigate));
    press(stops(2));
    press(stops(1), document.createElement("button"));
    expect(useCrowdFan.getState().req).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    press([]);
    expect(useCrowdFan.getState().req).toBeNull();
  });

  it("the teardown it returns takes its listener off", () => {
    const { map, live } = mockMap();
    const off = bindGlobePress(map, handlers());
    expect(live.map((l) => l.type)).toEqual(["click"]);
    off();
    expect(live).toEqual([]);
  });
});
