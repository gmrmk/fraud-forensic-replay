import { describe, it, expect, beforeEach } from "vitest";
import { usePivotStore } from "./pivot";
import { chromeToWindowNow } from "./text-size";
import { RECORD_WINDOW_DIMS } from "../lib/window-dims";
import type { Entity } from "../lib/entity";

function gen(kind: string, id: string, coords: { lat: number; lng: number } | null, ts = 0): Entity {
  return {
    id, kind, timestamp: ts, coords, fields: { id },
    displayMetadata: { primaryLabel: id, secondaryLabel: "", paletteKind: kind, pivotableFields: [] },
  };
}
const AMS = { lat: 52.3676, lng: 4.9041 };
const signIn = gen("signin", "si-0628", AMS);
const change = gen("account_change", "ch-0002", AMS);
const SIGN_IN = { sectionId: "sign-in", label: "Sign-in" };
const CHANGE = { sectionId: "account-change", label: "Account change" };

beforeEach(() => {
  usePivotStore.setState({ windows: [], nextZ: 20 });
});

describe("a section's window: tied to its place, or let go on the screen", () => {
  const state = () => usePivotStore.getState();
  const open = () => state().openPopout(signIn, SIGN_IN)!;

  it("unflag lets it go at the caller's place on the screen, and flagToNode ties it again", () => {
    const id = open();
    state().unflag(id, { x: 320, y: 180 });
    expect(state().windows[0].anchor).toEqual({ type: "screen", x: 320, y: 180 });
    state().flagToNode(id, { lng: 3.42, lat: 6.43 }, { dx: 40, dy: -60 });
    expect(state().windows[0].anchor).toEqual({ type: "node", lngLat: { lng: 3.42, lat: 6.43 }, offset: { dx: 40, dy: -60 } });
  });

  it("updateOffset moves a tied one beside its place, and updatePosition leaves it there", () => {
    const id = open();
    state().updateOffset(id, 55, -20);
    state().updatePosition(id, 5, 5);
    const { anchor } = state().windows[0];
    expect(anchor.type === "node" && anchor.offset).toEqual({ dx: 55, dy: -20 });
  });

  it("updatePosition moves one that was let go", () => {
    const id = open();
    state().unflag(id, { x: 10, y: 10 });
    state().updatePosition(id, 200, 300);
    expect(state().windows[0].anchor).toEqual({ type: "screen", x: 200, y: 300 });
  });

  it("toggleCollapsed folds it where it is, and opens it again", () => {
    const id = open();
    const { anchor } = state().windows[0];
    state().toggleCollapsed(id);
    expect(state().windows[0]).toMatchObject({ collapsed: true, anchor });
    state().toggleCollapsed(id);
    expect(state().windows[0].collapsed).toBe(false);
  });

  it("bringToFront assigns a strictly increasing z", () => {
    const a = open();
    const b = state().openPopout(change, CHANGE);
    const z = (id: string | null) => state().windows.find((w) => w.id === id)!.z;
    expect(z(b)).toBeGreaterThan(z(a));
    state().bringToFront(a);
    expect(z(a)).toBeGreaterThan(z(b));
  });

  it("closeWindow removes it", () => {
    state().closeWindow(open());
    expect(state().windows).toHaveLength(0);
  });
});

describe("popouts", () => {
  it("opens beside the entity's coords, carrying its view", () => {
    const id = usePivotStore.getState().openPopout(signIn, SIGN_IN);
    const [w] = usePivotStore.getState().windows;
    expect(w.id).toBe(id);
    expect(w).toMatchObject({ kind: "detail", view: SIGN_IN, entity: signIn });
    expect(w.anchor).toEqual({ type: "node", lngLat: { lng: 4.9041, lat: 52.3676 }, offset: { dx: 32, dy: -17 } });
  });

  it("a second popout at the same pin stacks below the first", () => {
    usePivotStore.getState().openPopout(signIn, SIGN_IN);
    usePivotStore.getState().openPopout(change, CHANGE);
    const [, b] = usePivotStore.getState().windows;
    expect(b.anchor.type === "node" && b.anchor.offset).toEqual({ dx: 32, dy: -17 + 190 + 8 });
  });

  it("a popout that would reach the bottom stack below its pin starts a second column", () => {
    const HOU = { lat: 29.7371, lng: -95.5262 };
    const a = gen("record", "rec-0112", HOU);
    const b = gen("record", "rec-0113", HOU);
    usePivotStore.getState().setPinRoom(() => ({ pinX: 600, pinY: 300, right: 1588, bottom: 908, seen: true }));
    try {
      // Each is 190 tall. The fourth would end at 300 + 577 + 190 = 1067, past 908.
      for (const [e, view] of [[a, SIGN_IN], [a, CHANGE], [b, SIGN_IN], [b, CHANGE]] as const) usePivotStore.getState().openPopout(e, view);
    } finally {
      usePivotStore.getState().setPinRoom(null);
    }
    const offsets = usePivotStore.getState().windows.map((w) => w.anchor.type === "node" && w.anchor.offset);
    expect(offsets).toEqual([{ dx: 32, dy: -17 }, { dx: 32, dy: -17 + 198 }, { dx: 32, dy: -17 + 396 }, { dx: 32 + 308, dy: -17 }]);
  });

  it("re-opening the same view raises and expands it instead of duplicating", () => {
    const id = usePivotStore.getState().openPopout(signIn, SIGN_IN)!;
    usePivotStore.getState().toggleCollapsed(id);
    const zBefore = usePivotStore.getState().windows[0].z;
    expect(usePivotStore.getState().openPopout(signIn, SIGN_IN)).toBe(id);
    const ws = usePivotStore.getState().windows;
    expect(ws).toHaveLength(1);
    expect(ws[0].collapsed).toBe(false);
    expect(ws[0].z).toBeGreaterThan(zBefore);
  });

  it("two sections of one record are separate windows", () => {
    usePivotStore.getState().openPopout(signIn, SIGN_IN);
    usePivotStore.getState().openPopout(signIn, CHANGE);
    expect(usePivotStore.getState().windows).toHaveLength(2);
  });

  it("an entity with no geography opens nothing", () => {
    expect(usePivotStore.getState().openPopout(gen("record", "r1", null), SIGN_IN)).toBeNull();
    expect(usePivotStore.getState().windows).toHaveLength(0);
  });

  it("no record's window takes the place of an open popout", () => {
    usePivotStore.getState().openPopout(signIn, SIGN_IN);
    for (const id of ["lg-1", "lg-2"]) usePivotStore.getState().openRecord({ kind: "login", id }, { lngLat: null, pinned: false });
    expect(usePivotStore.getState().windows.map((w) => w.kind)).toEqual(["detail", "record"]);
  });
});

describe("record windows (the record's own window: state only)", () => {
  const rec = { kind: "auth", id: "tx-0001" };
  const place = (pinned: boolean, at?: { x: number; y: number }) => ({ lngLat: AMS, pinned, at });
  const noPlace = (pinned: boolean, at?: { x: number; y: number }) => ({ lngLat: null, pinned, at });
  const recordWindows = () => usePivotStore.getState().windows.filter((w) => w.kind === "record");

  it("with a place the window is node anchored and pinned as asked", () => {
    const id = usePivotStore.getState().openRecord(rec, place(true));
    const w = usePivotStore.getState().windows[0];
    expect(w.id).toBe(id);
    expect(w).toMatchObject({ kind: "record", record: rec, pinned: true, collapsed: false });
    expect(w.anchor).toMatchObject({ type: "node", lngLat: AMS });
  });

  it("the record is stored canonical: a fraud record opens as auth", () => {
    usePivotStore.getState().openRecord({ kind: "fraud", id: "tx-0001" }, place(false));
    const w = usePivotStore.getState().windows[0];
    expect(w.kind === "record" && w.record).toEqual({ kind: "auth", id: "tx-0001" });
  });

  it("one window per record: a second call raises and unfolds it, takes the new pinned value and returns its id", () => {
    const a = usePivotStore.getState().openRecord(rec, place(false));
    usePivotStore.getState().toggleCollapsed(a);
    const z0 = usePivotStore.getState().windows[0].z;
    const b = usePivotStore.getState().openRecord({ kind: "fraud", id: "tx-0001" }, place(true));
    expect(b).toBe(a);
    const ws = usePivotStore.getState().windows;
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({ collapsed: false, pinned: true });
    expect(ws[0].z).toBeGreaterThan(z0);
  });

  it("without a place it is a screen window at `at`, else beside the Inspector, each one 24 px further", () => {
    usePivotStore.getState().openRecord(rec, noPlace(true, { x: 300, y: 200 }));
    expect(usePivotStore.getState().windows[0].anchor).toEqual({ type: "screen", x: 300, y: 200 });
    usePivotStore.setState({ windows: [], nextZ: 20 });
    usePivotStore.getState().openRecord({ kind: "x", id: "1" }, noPlace(true));
    usePivotStore.getState().openRecord({ kind: "x", id: "2" }, noPlace(true));
    expect(usePivotStore.getState().windows.map((w) => w.anchor)).toEqual([
      { type: "screen", x: window.innerWidth - 640, y: 80 },
      { type: "screen", x: window.innerWidth - 664, y: 104 },
    ]);
  });

  it("the next record's window takes the place of one that is not pinned, and a pinned one stays", () => {
    usePivotStore.getState().openRecord(rec, place(true));
    usePivotStore.getState().openRecord({ kind: "login", id: "lg-1" }, noPlace(false));
    expect(usePivotStore.getState().windows).toHaveLength(2);
    usePivotStore.getState().openRecord({ kind: "login", id: "lg-2" }, noPlace(false));
    expect(recordWindows().map((w) => w.kind === "record" && w.record.id)).toEqual(["tx-0001", "lg-2"]);
  });

  it("setRecordPinned changes every window of that record and no other", () => {
    usePivotStore.getState().openRecord(rec, place(true));
    usePivotStore.getState().openRecord({ kind: "login", id: "lg-1" }, noPlace(true));
    const pins = () => recordWindows().map((w) => w.kind === "record" && w.pinned);
    usePivotStore.getState().setRecordPinned({ kind: "fraud", id: "tx-0001" }, false);
    expect(pins()).toEqual([false, true]);
    usePivotStore.getState().setRecordPinned(rec, true);
    expect(pins()).toEqual([true, true]);
  });

  it("flagToNode and unflag leave a record window as it was", () => {
    const a = usePivotStore.getState().openRecord({ kind: "x", id: "1" }, noPlace(false, { x: 50, y: 60 }));
    const b = usePivotStore.getState().openRecord(rec, place(true));
    const before = JSON.stringify(usePivotStore.getState().windows);
    usePivotStore.getState().flagToNode(a, AMS, { dx: 1, dy: 2 });
    usePivotStore.getState().unflag(b, { x: 5, y: 5 });
    usePivotStore.getState().flagToNode(b, AMS, { dx: 1, dy: 2 });
    expect(JSON.stringify(usePivotStore.getState().windows)).toBe(before);
  });

  it("updatePosition and updateOffset keep their rules for a record window", () => {
    const a = usePivotStore.getState().openRecord({ kind: "x", id: "1" }, noPlace(true, { x: 50, y: 60 }));
    const b = usePivotStore.getState().openRecord(rec, place(true));
    usePivotStore.getState().updatePosition(a, 70, 80);
    usePivotStore.getState().updateOffset(b, 11, 12);
    const ws = usePivotStore.getState().windows;
    expect(ws[0].anchor).toEqual({ type: "screen", x: 70, y: 80 });
    expect(ws[1].anchor).toMatchObject({ type: "node", offset: { dx: 11, dy: 12 } });
  });

  it("estHeight reads RECORD_WINDOW_DIMS: a second popout at the same place stacks below it", () => {
    usePivotStore.getState().openRecord(rec, place(true));
    const first = usePivotStore.getState().windows[0].anchor;
    usePivotStore.getState().openPopout(gen("signin", "si-1", AMS), SIGN_IN);
    const second = usePivotStore.getState().windows[1].anchor;
    if (first.type !== "node" || second.type !== "node") throw new Error("node anchors expected");
    expect(second.offset.dy).toBe(first.offset.dy + chromeToWindowNow(RECORD_WINDOW_DIMS.height) + 8);
  });

  it("RECORD_WINDOW_DIMS is the plan's estimate: 300 wide, 260 high (measured 172 with no note, 302 with four)", () => {
    expect(RECORD_WINDOW_DIMS).toEqual({ width: 300, height: 260 });
  });
});

// The rules the record window's frame leans on (PLAN-window R1.3): its pin is the record's pin, so the
// window store's own pin, flag and slot rules must leave a record window to the marks store.
describe("record windows (the frame's pin and the one transient slot)", () => {
  const rec = { kind: "auth", id: "tx-0001" };
  const other = { kind: "login", id: "lg-1" };
  const state = () => usePivotStore.getState();

  it("a tethered record window keeps its anchor after unflag, and flagToNode leaves a screen-held one on the screen", () => {
    const t = state().openRecord(rec, { lngLat: AMS, pinned: true });
    const before = state().windows[0].anchor;
    state().unflag(t, { x: 5, y: 5 });
    expect(state().windows[0].anchor).toEqual(before);
    const s = state().openRecord(other, { lngLat: null, pinned: true, at: { x: 50, y: 60 } });
    state().flagToNode(s, AMS, { dx: 1, dy: 2 });
    expect(state().windows[1].anchor).toEqual({ type: "screen", x: 50, y: 60 });
  });

  it("a record window made pinned by setRecordPinned outlives the next record's, and goes once it is not pinned", () => {
    const ids = () => state().windows.map((w) => w.kind === "record" && w.record.id);
    state().openRecord(rec, { lngLat: AMS, pinned: false });
    state().setRecordPinned(rec, true);
    state().openRecord(other, { lngLat: null, pinned: false });
    expect(ids()).toEqual(["tx-0001", "lg-1"]);
    state().setRecordPinned(rec, false);
    state().openRecord({ kind: "login", id: "lg-2" }, { lngLat: null, pinned: false });
    expect(ids()).toEqual(["lg-2"]);
  });

  it("closeWindow removes a record window", () => {
    const id = state().openRecord(rec, { lngLat: AMS, pinned: true });
    state().closeWindow(id);
    expect(state().windows).toEqual([]);
  });
});
