/**
 * The globe's door of the right-click menu (PLAN-tag-menu D.1): which records a right press lands on, and the
 * one listener that finds them. A fake map stands in for maplibre: it holds the layers, answers the box query
 * and keeps the listeners it was given.
 */
import { describe, expect, it, vi } from "vitest";
import { HALO_KINDS, bindTagDoor, recordsAt, recordsNear } from "./tag-door";

const f = (layer: string, properties: Record<string, unknown> | null) => ({ layer: { id: layer }, properties });

describe("recordsAt", () => {
  it("keeps the query order and names each record's kind from its layer", () => {
    const got = recordsAt([
      f("ml-places-halo", { id: "pl-1" }),
      f("ml-auths-halo", { id: "t-1" }),
      f("ml-logins-halo", { id: "lg-1" }),
    ]);
    expect(got).toEqual([
      { kind: HALO_KINDS["ml-places-halo"], id: "pl-1" },
      { kind: HALO_KINDS["ml-auths-halo"], id: "t-1" },
      { kind: HALO_KINDS["ml-logins-halo"], id: "lg-1" },
    ]);
  });

  it("takes the kind of a manifest layer from the feature itself", () => {
    expect(recordsAt([f("ml-generic-halo", { id: "st-1", kind: "stop" })])).toEqual([{ kind: "stop", id: "st-1" }]);
  });

  it("drops a feature with no string id, a manifest feature with no string kind, and a layer it does not know", () => {
    expect(
      recordsAt([
        f("ml-auths-halo", {}),
        f("ml-auths-halo", null),
        f("ml-auths-halo", { id: 7 }),
        f("ml-auths-halo", { id: "" }),
        f("ml-generic-halo", { id: "st-1" }),
        f("ml-generic-halo", { id: "st-2", kind: 3 }),
        f("ml-cluster-layer", { id: "c-1", kind: "stop" }),
        f("toString", { id: "x-1", kind: "stop" }),
        f("ml-logins-halo", { id: "lg-1" }),
      ]),
    ).toEqual([{ kind: HALO_KINDS["ml-logins-halo"], id: "lg-1" }]);
  });

  it("keeps the first of a record that comes back twice (a feature in two tiles)", () => {
    const got = recordsAt([f("ml-auths-halo", { id: "t-1" }), f("ml-logins-halo", { id: "lg-1" }), f("ml-auths-halo", { id: "t-1" })]);
    expect(got.map((r) => r.id)).toEqual(["t-1", "lg-1"]);
  });

  it("holds every record it is given: no cap", () => {
    const many = Array.from({ length: 500 }, (_, i) => f("ml-generic-halo", { id: `r-${i}`, kind: "stop" }));
    expect(recordsAt(many)).toHaveLength(500);
  });
});

/** The map surface the door touches. */
function fakeMap(layers: string[], hits: ReturnType<typeof f>[] = []) {
  const canvas = document.createElement("canvas");
  const listeners: Record<string, (e: unknown) => void> = {};
  const map = {
    on: vi.fn((name: string, fn: (e: unknown) => void) => void (listeners[name] = fn)),
    off: vi.fn(),
    getLayer: vi.fn((id: string) => (layers.includes(id) ? { id } : undefined)),
    queryRenderedFeatures: vi.fn((..._args: unknown[]) => hits),
    getCanvas: () => canvas,
  };
  const fire = (target: EventTarget | null = canvas): void => {
    const originalEvent = { target, clientX: 410, clientY: 220 } as unknown as MouseEvent;
    listeners.contextmenu({ point: { x: 40, y: 60 }, originalEvent });
  };
  return { map, canvas, listeners, fire };
}

describe("bindTagDoor", () => {
  it("binds one contextmenu listener with no layer", () => {
    const { map } = fakeMap(["ml-auths-halo"]);
    bindTagDoor(map as never, vi.fn());
    expect(map.on).toHaveBeenCalledTimes(1);
    expect(map.on).toHaveBeenCalledWith("contextmenu", expect.any(Function));
  });

  it("queries the 3 px box round the point over the halo layers the style holds now, and hands on the records and the event", () => {
    const { map, fire } = fakeMap(["ml-auths-halo", "ml-generic-halo"], [f("ml-generic-halo", { id: "st-1", kind: "stop" }), f("ml-auths-halo", { id: "t-1" })]);
    const onPick = vi.fn();
    bindTagDoor(map as never, onPick);
    fire();
    expect(map.queryRenderedFeatures).toHaveBeenCalledWith(
      [
        [37, 57],
        [43, 63],
      ],
      { layers: ["ml-auths-halo", "ml-generic-halo"] },
    );
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0]).toEqual([
      { kind: "stop", id: "st-1" },
      { kind: HALO_KINDS["ml-auths-halo"], id: "t-1" },
    ]);
    expect(onPick.mock.calls[0][1]).toMatchObject({ clientX: 410, clientY: 220 });
  });

  it("reads the layer list at each event, so a style swap is followed", () => {
    const { map, fire } = fakeMap(["ml-auths-halo"], [f("ml-auths-halo", { id: "t-1" })]);
    bindTagDoor(map as never, vi.fn());
    fire();
    map.getLayer.mockImplementation((id: string) => (id === "ml-places-halo" ? { id } : undefined));
    fire();
    expect(map.queryRenderedFeatures.mock.calls[1][1]).toEqual({ layers: ["ml-places-halo"] });
  });

  it("calls nothing with no hit, and does not query at all when the style holds no halo layer", () => {
    const none = fakeMap(["ml-auths-halo"], []);
    const onPick = vi.fn();
    bindTagDoor(none.map as never, onPick);
    none.fire();
    expect(onPick).not.toHaveBeenCalled();
    const bare = fakeMap([], [f("ml-auths-halo", { id: "t-1" })]);
    bindTagDoor(bare.map as never, onPick);
    bare.fire();
    expect(bare.map.queryRenderedFeatures).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("does nothing for a press that landed on a drawn element over the globe (a plate, a pile, a capsule), not on the canvas", () => {
    const { map, fire } = fakeMap(["ml-auths-halo"], [f("ml-auths-halo", { id: "t-1" })]);
    const onPick = vi.fn();
    bindTagDoor(map as never, onPick);
    fire(document.createElement("button"));
    expect(map.queryRenderedFeatures).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("returns a function that takes the same handler off", () => {
    const { map, listeners } = fakeMap(["ml-auths-halo"]);
    const unbind = bindTagDoor(map as never, vi.fn());
    unbind();
    expect(map.off).toHaveBeenCalledTimes(1);
    expect(map.off).toHaveBeenCalledWith("contextmenu", listeners.contextmenu);
  });
});

describe("recordsNear", () => {
  const at = (layer: string, id: string, x: number, y: number) => ({ layer: { id: layer }, properties: { id }, geometry: { type: "Point", coordinates: [x, y] } });
  const near = (hits: ReturnType<typeof at>[]) => {
    const { map } = fakeMap(["ml-auths-halo"], hits as never);
    return { map: { ...map, project: ([x, y]: [number, number]) => ({ x, y }) }, query: map.queryRenderedFeatures };
  };

  it("asks the halo layers 3 px round the point", () => {
    const { map, query } = near([]);
    expect(recordsNear(map as never, { x: 40, y: 60 })).toEqual([]);
    expect(query).toHaveBeenCalledWith([[37, 57], [43, 63]], { layers: ["ml-auths-halo"] });
  });

  it("gives the nearest place first by the distance on the screen, and the query's order at one place", () => {
    const { map } = near([at("ml-auths-halo", "far", 43, 60), at("ml-auths-halo", "one", 41, 60), at("ml-auths-halo", "two", 41, 60)]);
    expect(recordsNear(map as never, { x: 40, y: 60 }).map((r) => r.id)).toEqual(["one", "two", "far"]);
  });

  it("is empty while the style holds no halo layer", () => {
    const { map } = fakeMap([]);
    expect(recordsNear(map as never, { x: 0, y: 0 })).toEqual([]);
    expect(map.queryRenderedFeatures).not.toHaveBeenCalled();
  });
});
