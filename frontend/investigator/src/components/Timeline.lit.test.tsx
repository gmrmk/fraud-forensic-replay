/**
 * While a Matches is open or a path is picked, a dot outside that set is flat grey, has no ring and
 * lies under the lit ones: on the track, on the kind lines and on the grouped rows alike. happy-dom
 * drops a `var()` from an inline style, so the grey is read from the dot's mark and from the source.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { Timeline } from "./Timeline";
import { usePathSession } from "./paths/path-session";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import type { ScenarioNode } from "../lib/scenarios";
import { makePath } from "../lib/notes/test-fixtures";
import { useLayers } from "../store/layers";
import { useMarksStore } from "../store/marks";
import { useMatches } from "../store/matches";
import { usePivotData } from "../store/pivot-data";
import { usePlayhead } from "../store/playhead";
import { useSchema } from "../store/schema";
import { useSolo } from "../store/solo";
import { useTrackBy } from "../store/track-by";
import type { LoginEvent, Transaction } from "../types";

const at = (hm: string) => `2026-05-26T${hm}:00-05:00`;
const MS0 = Date.parse(at("08:00"));
const MS1 = Date.parse(at("12:00"));
const tx = (id: string, hm: string, mcc: string) =>
  ({
    id, timestamp: at(hm), is_fraud: 0, amount: 12.5, merchant_name: "Test Merchant", mcc,
    merchant_country: "US", merchant_lat: 29.76, merchant_lng: -95.37,
  }) as unknown as Transaction;
const TXS = [tx("a1", "08:00", "5411"), tx("a2", "09:00", "6011"), tx("a3", "10:00", "6011")];
// A sign-in from a device never seen: a dot with a ring of its own.
const LOGINS = [
  {
    id: "n1", timestamp: at("11:00"), device_fp: "fp", outcome: "challenge_failed", device_trust: "new",
    ip_type: "residential", ip_lat: 29.7, ip_lng: -95.3, session_id: "s",
  } as unknown as LoginEvent,
];

const open = () => act(() => useMatches.getState().open("mcc", "6011"));

beforeEach(() => {
  localStorage.clear();
  usePlayhead.setState({ playhead: MS1, minTime: MS0, maxTime: MS1, windowMin: MS0, windowMax: MS1, isPlaying: false });
  useSchema.setState({ nodes: [], rows: { by: "merchant_name" }, fields: { merchant_name: { label: "Merchant" } }, lanes: undefined, matchNouns: null });
  usePivotData.setState({ transactions: TXS, logins: LOGINS, accountEvents: [], transfers: [], entities: [] });
  // The lanes start folded in a low window, and the test window is one.
  useLayers.setState({ barSize: "open", hiddenKinds: [], hiddenValues: {}, collapsedLanes: [] });
  useSolo.setState({ solo: null });
  useTrackBy.setState({ by: null });
  useMatches.setState({ active: null });
  useMarksStore.setState({ paths: [] });
  usePathSession.setState({ draft: null, hidden: [], shown: null, picked: null });
});
afterEach(() => {
  useSchema.setState({ rows: undefined, fields: undefined });
  useLayers.setState({ barSize: "middle", collapsedLanes: null });
  useMatches.setState({ active: null });
  useMarksStore.setState({ paths: [] });
  usePathSession.setState({ picked: null });
  localStorage.clear();
});

const draw = () => {
  const out = render(<Timeline transactions={TXS} logins={LOGINS} />);
  fireEvent.click(out.container.querySelector("[data-kinds-fold]") as HTMLElement);
  return out;
};
const track = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[role="slider"] button[data-tag-key]')];
const onRows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-track-rows] [data-row-dot]")];
const onKindLines = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-kind-lines] [data-row-dot]")];
const unlit = (dots: HTMLElement[]) => dots.filter((d) => d.hasAttribute("data-unlit"));
const rings = (dot: HTMLElement) => dot.children.length - 1;

describe("the Timeline's dots outside the lit set", () => {
  it("are all lit while nothing is open", () => {
    const { container } = draw();
    for (const dots of [track(container), onRows(container), onKindLines(container)]) {
      expect(dots.length).toBeGreaterThan(0);
      expect(unlit(dots)).toHaveLength(0);
    }
    expect(track(container).some((d) => rings(d) > 0)).toBe(true);
  });

  it("are grey, ringless and under the lit ones, on the track, the kind lines and the rows", () => {
    const { container } = draw();
    open();
    expect(unlit(track(container)).map((d) => d.getAttribute("data-tag-key")).sort()).toEqual(["auth:a1", "login:n1"]);
    for (const d of track(container)) expect(d.style.zIndex, d.getAttribute("data-tag-key")!).toBe(d.hasAttribute("data-unlit") ? "2" : "3");
    for (const dots of [onRows(container), onKindLines(container)]) {
      const dim = unlit(dots);
      expect(dim.length).toBeGreaterThan(0);
      expect(dim.length).toBeLessThan(dots.length);
      for (const d of dim) expect(d).toHaveClass("z-[2]");
    }
    for (const d of [...unlit(track(container)), ...unlit(onRows(container)), ...unlit(onKindLines(container))]) expect(rings(d)).toBe(0);
    expect(unlit(onKindLines(container))).toHaveLength(2);
    act(() => useMatches.getState().close());
    expect(unlit(track(container))).toHaveLength(0);
  });

  // A new device's ring stands in the place of the challenge's, so this one needs a device that is known.
  it("lose the ring of a challenge too", () => {
    const { container } = render(<Timeline transactions={TXS} logins={[{ ...LOGINS[0], device_trust: "known" }]} />);
    const signIn = () => track(container).find((d) => d.getAttribute("data-tag-key") === "login:n1") as HTMLElement;
    expect(rings(signIn())).toBe(1);
    open();
    expect(rings(signIn())).toBe(0);
  });

  // Bars and curves are sums of many records, so no one record's state may change them.
  it("leave the bars and curves as they were", () => {
    const parcel: ScenarioNode = {
      kind: "parcel", label: "Parcel", palette: "#ffd166", source: "sql", coords: null, timestamp: "at", primary: "${id}",
      magnitude: "weight", magnitudeLabel: "Weight", magnitudeUnit: "kg",
    };
    useSchema.setState({ nodes: [parcel] });
    const parcels = ["09:00", "10:00"].map((hm, i) => manifestRowToEntity(parcel, { id: `p${i}`, at: at(hm), weight: 10 + i }));
    const { container } = render(<Timeline transactions={TXS} logins={LOGINS} genericEntities={parcels} />);
    const sums = () => [...container.querySelectorAll("[data-bar-piece], [data-bar-t], svg path[fill]")].map((e) => e.outerHTML);
    const before = sums();
    expect(container.querySelectorAll("[data-bar-piece]").length).toBeGreaterThan(0);
    open();
    expect(sums()).toEqual(before);
  });

  it("follow a picked path the same way", () => {
    useMarksStore.setState({ paths: [makePath({ stops: [{ kind: "auth", id: "a1" }, { kind: "auth", id: "a3" }] })] });
    const { container } = draw();
    act(() => usePathSession.getState().pick(makePath().id));
    expect(unlit(track(container)).map((d) => d.getAttribute("data-tag-key")).sort()).toEqual(["auth:a2", "login:n1"]);
  });

  it.each(["CaseTimelineLayer.tsx", "rows/RowDot.tsx"])("%s paints an unlit dot with the grey of the scheme", (file) => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "timeline", file), "utf8");
    expect(src).toContain("var(--unlit)");
  });
});
