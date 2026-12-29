/**
 * A share link opens the case where it says, and the address bar is kept in step afterwards.
 * The link is passed in here; in the app it is read once from the address bar at load.
 *
 * The test DOM (happy-dom 14) ignores history.replaceState, so "the address bar" here is the
 * last address the hook asked for.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { adoptLinkScenario, dropShareLink, linkOpensCase, useShareLink, type ShareLinkMap } from "./useShareLink";
import { parseShareLink, type ShareLink } from "../lib/share-link";
import { usePlayhead } from "../store/playhead";
import { useSelection } from "../store/selection";
import { useSchema } from "../store/schema";
import { useTheme } from "../store/theme";
import { useLayers } from "../store/layers";
import { useSolo } from "../store/solo";
import { useTrackBy } from "../store/track-by";
import { MAP_KEY, useMapMode } from "../store/map-mode";
import { BAR_SIZE_KEY } from "../lib/bar-size";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import type { BootFocusRows } from "../lib/boot-focus";
import type { ScenarioNode } from "../lib/scenarios";
import type { Decision } from "../lib/decisions";
import { useDataPaths } from "../store/data-paths";
import { useDecisionData } from "../store/decision-data";
import { useLeftList } from "../store/left-list";
import { useMarksStore } from "../store/marks";
import { useMatches } from "../store/matches";
import { usePivotData } from "../store/pivot-data";
import { litList, useStripCount } from "../store/strip-count";
import { usePathSession } from "../components/paths/path-session";

const node: ScenarioNode = { kind: "stop", label: "Stop", palette: "#fff", source: "json", coords: null, timestamp: "at", primary: "${id}" };
const T0 = Date.parse("2026-06-08T00:00:00Z");
const HOUR = 3_600_000;
const stop = (id: string, h: number) => manifestRowToEntity(node, { id, at: new Date(T0 + h * HOUR).toISOString() });
const entities = [stop("s1", 2), stop("s2", 5)];
const rows: BootFocusRows = { transactions: [], logins: [], accountEvents: [], transfers: [], entities };
const NONE: BootFocusRows = { transactions: [], logins: [], accountEvents: [], transfers: [], entities: [] };

/** A map that records what it is asked and can be told a camera move has ended. */
function fakeMap() {
  const listeners: Array<() => void> = [];
  let moving = false;
  return {
    jumpTo: vi.fn(),
    getCenter: () => ({ lng: 4.9, lat: 52.37 }),
    getZoom: () => 3.1,
    getPitch: () => 0,
    getBearing: () => 0,
    isMoving: () => moving,
    on: (_type: "moveend", listener: () => void) => void listeners.push(listener),
    off: vi.fn(),
    startMove: () => void (moving = true),
    moveEnd: () => {
      moving = false;
      listeners.forEach((listener) => listener());
    },
  };
}

function Probe({ link, rows: r, map = null }: { link: ShareLink; rows: BootFocusRows; map?: ShareLinkMap | null }) {
  useShareLink({ rows: r, map, link });
  return null;
}
const selectedId = () => {
  const s = useSelection.getState().selected;
  return s && s.kind === "entity" ? s.entity.id : null;
};
const replace = () => vi.mocked(window.history.replaceState);
/** The last address the hook asked for, or null when it has asked for none. */
const address = (): string | null => {
  const call = replace().mock.calls.at(-1);
  return call ? String(call[2]) : null;
};
const written = (): ShareLink => parseShareLink(address() ?? "");

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(window.history, "replaceState");
  localStorage.clear();
  usePlayhead.setState({ minTime: 0, maxTime: 0, windowMin: 0, windowMax: 0, playhead: 0, isPlaying: false, isScrubbing: false, markA: null, markB: null, opening: null, moved: false });
  useSelection.setState({ selected: null });
  useSchema.setState({ nodes: [node], scenarioId: "pack-x", rows: undefined, fields: undefined });
  useTheme.setState({ theme: "dark", color: "neon" });
  useLayers.setState({ barSize: "middle" });
  useTrackBy.setState({ by: null });
  useSolo.setState({ solo: null });
  useMapMode.setState({ shape: "globe" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("opening on a link", () => {
  it("selects the linked record and opens at the linked time, whenever the data arrives", () => {
    const link: ShareLink = { sel: "s2", playhead: T0 + 3 * HOUR, a: T0 + HOUR, b: T0 + 4 * HOUR };
    const view = render(<Probe link={link} rows={NONE} />);
    expect(selectedId()).toBeNull(); // the record is not loaded yet
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    view.rerender(<Probe link={link} rows={rows} />);
    expect(selectedId()).toBe("s2");
    const s = usePlayhead.getState();
    expect([s.playhead, s.markA, s.markB]).toEqual([T0 + 3 * HOUR, T0 + HOUR, T0 + 4 * HOUR]);
  });

  it("a record that loads after a person has moved the time takes back neither the time nor the list", () => {
    const view = render(<Probe link={{ sel: "s2" }} rows={NONE} />);
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    act(() => usePlayhead.getState().setPlayhead(T0 + HOUR));
    view.rerender(<Probe link={{ sel: "s2" }} rows={rows} />);
    expect(selectedId()).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(T0 + HOUR);
  });

  it("a selection with no time opens at the record's own time", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{ sel: "s1" }} rows={rows} />);
    expect(selectedId()).toBe("s1");
    expect(usePlayhead.getState().playhead).toBe(T0 + 2 * HOUR);
  });

  it("a time alone moves the playhead and selects nothing", () => {
    render(<Probe link={{ playhead: T0 + 6 * HOUR }} rows={rows} />);
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    expect(usePlayhead.getState().playhead).toBe(T0 + 6 * HOUR);
    expect(selectedId()).toBeNull();
  });

  it("an unknown record is ignored: nothing is selected and the playhead stays where the app put it", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{ sel: "nobody" }} rows={rows} />);
    expect(selectedId()).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(T0 + 24 * HOUR);
  });

  it("an empty link changes nothing", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} />);
    expect(selectedId()).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(T0 + 24 * HOUR);
  });

  it("moves the camera once the map exists, naming only the axes the link carries", () => {
    // The map reads a named axis with no value as not-a-number, so an absent axis must be absent.
    const link: ShareLink = { zoom: 3 };
    const map = fakeMap();
    const view = render(<Probe link={link} rows={rows} />);
    view.rerender(<Probe link={link} rows={rows} map={map} />);
    view.rerender(<Probe link={link} rows={rows} map={map} />);
    expect(map.jumpTo.mock.calls).toStrictEqual([[{ zoom: 3 }]]);
  });

  it("leaves the camera alone when the link names none", () => {
    const map = fakeMap();
    render(<Probe link={{ playhead: T0, sel: "s1" }} rows={rows} map={map} />);
    expect(map.jumpTo).not.toHaveBeenCalled();
  });
});

// A pack that groups its usage rows by organisation. `org_id` is declared by the manifest and is
// pivotable on the node, so the solo's narrowing (relatedEntities) finds the rows too.
const usageNode: ScenarioNode = { ...node, kind: "usage", label: "Usage", pivotable: ["org_id"] };
const usage = (id: string, h: number, org: string) =>
  manifestRowToEntity(usageNode, { id, at: new Date(T0 + h * HOUR).toISOString(), org_id: org, colour: "red" });
const groupedRows: BootFocusRows = {
  ...NONE,
  entities: [usage("u1", 1, "acme"), usage("u2", 2, "acme"), usage("u3", 3, "globex")],
};
const declare = (): void =>
  useSchema.setState({ nodes: [node, usageNode], rows: { by: "org_id" }, fields: { org_id: { label: "Organisation" } } });
const barSizeKey = (): string | null => localStorage.getItem(BAR_SIZE_KEY);

describe("opening on a link with a grouping and a solo", () => {
  beforeEach(declare);

  it("sets the grouping and the solo, and opens the bar for this session", () => {
    render(<Probe link={{ by: "org_id", solo: "acme" }} rows={groupedRows} />);
    expect(useTrackBy.getState().by).toBe("org_id");
    expect(useSolo.getState().solo).toStrictEqual({ field: "org_id", value: "acme" });
    expect(useLayers.getState().barSize).toBe("open");
  });

  it("opens the bar through openBar() and writes no size: an absent key stays absent", () => {
    expect(barSizeKey()).toBeNull();
    render(<Probe link={{ by: "org_id", solo: "acme" }} rows={groupedRows} />);
    expect(useLayers.getState().barSize).toBe("open");
    expect(barSizeKey()).toBeNull();
  });

  it("leaves a saved size as it was: 'line' stays under the key while the bar is open", () => {
    localStorage.setItem(BAR_SIZE_KEY, "line");
    render(<Probe link={{ solo: "acme" }} rows={groupedRows} />);
    expect(useLayers.getState().barSize).toBe("open");
    expect(barSizeKey()).toBe("line");
  });

  it("a grouping alone opens the bar; a solo alone takes the manifest's grouping as its field", () => {
    const view = render(<Probe link={{ by: "org_id" }} rows={groupedRows} />);
    expect(useTrackBy.getState().by).toBe("org_id");
    expect(useSolo.getState().solo).toBeNull();
    expect(useLayers.getState().barSize).toBe("open");
    view.unmount();
    useTrackBy.setState({ by: null });
    useLayers.setState({ barSize: "middle" });
    render(<Probe link={{ solo: "globex" }} rows={groupedRows} />);
    expect(useTrackBy.getState().by).toBeNull();
    expect(useSolo.getState().solo).toStrictEqual({ field: "org_id", value: "globex" });
    expect(useLayers.getState().barSize).toBe("open");
  });

  it("a link with neither key leaves the size, the grouping and the solo alone", () => {
    localStorage.setItem(BAR_SIZE_KEY, "line");
    useLayers.setState({ barSize: "line" });
    render(<Probe link={{ playhead: T0 }} rows={groupedRows} />);
    expect(useLayers.getState().barSize).toBe("line");
    expect(useTrackBy.getState().by).toBeNull();
    expect(useSolo.getState().solo).toBeNull();
    expect(barSizeKey()).toBe("line");
  });

  it("drops both when the loaded rows lack the grouping field, and does not open the bar", () => {
    // `stop` rows carry no `org_id`.
    render(<Probe link={{ by: "org_id", solo: "acme" }} rows={rows} />);
    expect(useTrackBy.getState().by).toBeNull();
    expect(useSolo.getState().solo).toBeNull();
    expect(useLayers.getState().barSize).toBe("middle");
    expect(barSizeKey()).toBeNull();
  });

  it("drops a solo value that no loaded row holds, and keeps the grouping", () => {
    render(<Probe link={{ by: "org_id", solo: "nobody" }} rows={groupedRows} />);
    expect(useTrackBy.getState().by).toBe("org_id");
    expect(useSolo.getState().solo).toBeNull();
  });

  it("drops a grouping the manifest does not declare, though the rows carry the field", () => {
    render(<Probe link={{ by: "colour", solo: "red" }} rows={groupedRows} />);
    expect(useTrackBy.getState().by).toBeNull();
    expect(useSolo.getState().solo).toBeNull();
    expect(useLayers.getState().barSize).toBe("middle");
  });

  it("drops names that pass the pattern but are not own keys of anything", () => {
    for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const view = render(<Probe link={{ by: name, solo: "acme" }} rows={groupedRows} />);
      expect(useTrackBy.getState().by).toBeNull();
      expect(useSolo.getState().solo).toBeNull();
      view.unmount();
    }
  });

  it("a solo with no grouping to read it under is dropped", () => {
    useSchema.setState({ rows: undefined });
    render(<Probe link={{ solo: "acme" }} rows={groupedRows} />);
    expect(useSolo.getState().solo).toBeNull();
    expect(useLayers.getState().barSize).toBe("middle");
  });

  it("does not latch a refusal: rows that arrive later are applied", () => {
    const link: ShareLink = { by: "org_id", solo: "acme" };
    const view = render(<Probe link={link} rows={NONE} />);
    expect(useSolo.getState().solo).toBeNull();
    view.rerender(<Probe link={link} rows={groupedRows} />);
    expect(useTrackBy.getState().by).toBe("org_id");
    expect(useSolo.getState().solo).toStrictEqual({ field: "org_id", value: "acme" });
    expect(useLayers.getState().barSize).toBe("open");
  });

  it("applies once: a solo the investigator clears is not put back by later rows", () => {
    const link: ShareLink = { by: "org_id", solo: "acme" };
    const view = render(<Probe link={link} rows={groupedRows} />);
    act(() => useSolo.getState().clear());
    view.rerender(<Probe link={link} rows={{ ...groupedRows, entities: [...(groupedRows.entities ?? [])] }} />);
    expect(useSolo.getState().solo).toBeNull();
  });
});

describe("the address bar and the grouping and the solo", () => {
  const settle = () => act(() => void vi.advanceTimersByTime(400));
  beforeEach(() => {
    declare();
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
  });

  it("writes the solo and the grouping in force, and what it writes opens the same state", () => {
    render(<Probe link={{}} rows={groupedRows} />);
    act(() => {
      useTrackBy.getState().setBy("org_id");
      useSolo.getState().toggle("org_id", "acme");
    });
    settle();
    expect(written()).toMatchObject({ by: "org_id", solo: "acme" });
  });

  it("follows a solo that is cleared", () => {
    render(<Probe link={{}} rows={groupedRows} />);
    act(() => useSolo.getState().toggle("org_id", "acme"));
    settle();
    expect(written().solo).toBe("acme");
    act(() => useSolo.getState().clear());
    settle();
    expect(written().solo).toBeUndefined();
  });

  it("leaves `by` out when the manifest's own grouping is in force", () => {
    render(<Probe link={{}} rows={groupedRows} />);
    act(() => useSolo.getState().toggle("org_id", "acme"));
    settle();
    expect(written()).toMatchObject({ solo: "acme" });
    expect(address()).not.toContain("by=");
  });

  it("leaves a solo out when its field is not the grouping in force", () => {
    render(<Probe link={{}} rows={groupedRows} />);
    act(() => {
      useSolo.getState().toggle("colour", "red");
      useTrackBy.getState().setBy("org_id");
    });
    settle();
    expect(address()).toContain("by=org_id");
    expect(address()).not.toContain("solo=");
  });

  it("carries no size, fold, depth or setting key", () => {
    useLayers.setState({ barSize: "line", collapsedLanes: ["usage"] });
    render(<Probe link={{ by: "org_id", solo: "acme" }} rows={groupedRows} />);
    act(() => usePlayhead.getState().setPlayhead(T0 + HOUR));
    settle();
    const keys = [...new URLSearchParams(String(address())).keys()].sort();
    expect(keys).toEqual(["by", "color", "map", "scenario", "solo", "t", "theme"]);
    expect(address()).not.toMatch(/size|fold|depth|collapsed|lane/i);
  });
});

describe("linkOpensCase", () => {
  it("is true for a link with a time, or with a selection these rows hold", () => {
    expect(linkOpensCase(rows, { playhead: 5 })).toBe(true);
    expect(linkOpensCase(rows, { sel: "s1" })).toBe(true);
  });

  it("is false for an unknown selection, a record not loaded yet, and a link with no moment", () => {
    expect(linkOpensCase(rows, { sel: "nobody" })).toBe(false);
    expect(linkOpensCase(NONE, { sel: "s1" })).toBe(false);
    expect(linkOpensCase(rows, { scenario: "x", zoom: 3 })).toBe(false);
    expect(linkOpensCase(rows, {})).toBe(false);
  });
});

describe("the address bar", () => {
  const boot = (map: ShareLinkMap | null = null) => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} map={map} />);
  };
  const settle = () => act(() => void vi.advanceTimersByTime(400));

  it("follows a selection and the playhead once they change", () => {
    boot();
    act(() => {
      usePlayhead.getState().setPlayhead(T0 + 2 * HOUR);
      useSelection.getState().selectEntity(entities[0]);
    });
    settle();
    expect(written()).toMatchObject({ scenario: "pack-x", playhead: T0 + 2 * HOUR, sel: "s1" });
  });

  it("is not written while playing, and is written when playback stops", () => {
    boot();
    act(() => usePlayhead.setState({ isPlaying: true }));
    act(() => usePlayhead.getState().setPlayhead(T0 + 3 * HOUR));
    settle();
    expect(replace()).not.toHaveBeenCalled();
    act(() => usePlayhead.getState().pause());
    settle();
    expect(written().playhead).toBe(T0 + 3 * HOUR);
  });

  it("is not written during a scrub, and is written when the scrub ends", () => {
    boot();
    act(() => usePlayhead.getState().setScrubbing(true));
    act(() => usePlayhead.getState().setPlayhead(T0 + 4 * HOUR));
    settle();
    expect(replace()).not.toHaveBeenCalled();
    act(() => usePlayhead.getState().setScrubbing(false));
    settle();
    expect(written().playhead).toBe(T0 + 4 * HOUR);
  });

  it("carries the marks, and what it writes opens the same state", () => {
    boot();
    act(() => {
      usePlayhead.getState().setPlayhead(T0 + 2 * HOUR);
      usePlayhead.getState().toggleMark();
      usePlayhead.getState().setPlayhead(T0 + 5 * HOUR);
      usePlayhead.getState().toggleMark();
    });
    settle();
    expect(written()).toMatchObject({ a: T0 + 2 * HOUR, b: T0 + 5 * HOUR, playhead: T0 + 5 * HOUR });
  });

  it("is written again when a camera move ends", () => {
    const map = fakeMap();
    boot(map);
    settle();
    replace().mockClear();
    act(() => map.moveEnd());
    settle();
    expect(replace()).toHaveBeenCalledTimes(1);
    expect(written()).toMatchObject({ center: [4.9, 52.37], zoom: 3.1 });
  });

  it("is not written while the camera is in flight, so it never holds a passing camera", () => {
    // A step selects the next event at once and flies the camera there over a few seconds.
    const map = fakeMap();
    boot(map);
    settle();
    replace().mockClear();
    act(() => {
      map.startMove();
      usePlayhead.getState().setPlayhead(T0 + 2 * HOUR);
    });
    settle();
    expect(replace()).not.toHaveBeenCalled();
    act(() => map.moveEnd());
    settle();
    expect(written()).toMatchObject({ playhead: T0 + 2 * HOUR, center: [4.9, 52.37] });
  });

  it("gains the camera as soon as the map exists", () => {
    // The map loads after the data, and its first move ends before anything listens for it.
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    const view = render(<Probe link={{}} rows={rows} />);
    settle();
    expect(replace()).not.toHaveBeenCalled();
    view.rerender(<Probe link={{}} rows={rows} map={fakeMap()} />);
    settle();
    expect(written()).toMatchObject({ center: [4.9, 52.37], zoom: 3.1 });
  });

  it("carries the theme when it changes", () => {
    boot();
    act(() => useTheme.setState({ theme: "light" }));
    settle();
    expect(address()).toContain("theme=light");
  });

  it("is not written when bounds arrive: the data loading is not a move by the investigator", () => {
    boot();
    act(() => usePlayhead.getState().setBounds(T0, T0 + 48 * HOUR));
    settle();
    expect(replace()).not.toHaveBeenCalled();
  });

  it("is written again when the last bounds move a time that was written under narrower ones", () => {
    // The map comes between the case's rows and its decisions, which end later: the first write holds the linked time cut to the rows' end.
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{ playhead: T0 + 27 * HOUR }} rows={rows} map={fakeMap()} />);
    settle();
    expect(written()).toMatchObject({ playhead: T0 + 24 * HOUR });
    act(() => usePlayhead.getState().setBounds(T0, T0 + 48 * HOUR));
    settle();
    expect(written()).toMatchObject({ playhead: T0 + 27 * HOUR });
  });

  it("is not written before the active scenario is known, so a boot that re-selects the scenario keeps its link", () => {
    useSchema.setState({ scenarioId: null });
    boot();
    act(() => usePlayhead.getState().setPlayhead(T0 + 2 * HOUR));
    settle();
    expect(replace()).not.toHaveBeenCalled();
  });
});

describe("the address bar and the shape of the map", () => {
  const settle = () => act(() => void vi.advanceTimersByTime(400));
  afterEach(() => {
    window.location.href = "http://localhost/";
  });

  // The test DOM ignores history.replaceState, so an address is seeded through location.
  it("writes a change of the shape at once while paused, replacing the key where it stands", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    window.location.search = "?scenario=pack-x&t=5&theme=dark&color=neon&map=globe&by=org_id";
    render(<Probe link={{}} rows={rows} />);
    act(() => useMapMode.getState().setShape("flat"));
    expect(address()).toBe("?scenario=pack-x&t=5&theme=dark&color=neon&map=flat&by=org_id");
  });

  it("writes only the shape at once while a case plays, and nothing else while it plays", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    window.location.search = "?scenario=pack-x&t=5&theme=dark&color=neon";
    render(<Probe link={{}} rows={rows} />);
    act(() => usePlayhead.setState({ isPlaying: true }));
    act(() => {
      usePlayhead.getState().setPlayhead(T0 + 3 * HOUR);
      useMapMode.getState().setShape("flat");
    });
    expect(replace()).toHaveBeenCalledTimes(1);
    expect(address()).toBe("?scenario=pack-x&t=5&theme=dark&color=neon&map=flat");
    settle();
    expect(replace()).toHaveBeenCalledTimes(1);
  });

  it("names the shape in every full write, after the colour", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} />);
    act(() => usePlayhead.getState().setPlayhead(T0 + 2 * HOUR));
    settle();
    expect(address()).toMatch(/&theme=dark&color=neon&map=globe$/);
    act(() => useMapMode.setState({ shape: "flat" }));
    act(() => usePlayhead.getState().setPlayhead(T0 + 3 * HOUR));
    settle();
    expect(address()).toMatch(/&theme=dark&color=neon&map=flat$/);
  });

  it("puts a new key before the grouping and the solo, where the full write puts it", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    window.location.search = "?scenario=pack-x&theme=dark&color=neon&by=org_id&solo=acme";
    render(<Probe link={{}} rows={rows} />);
    act(() => useMapMode.getState().setShape("flat"));
    expect(address()).toBe("?scenario=pack-x&theme=dark&color=neon&map=flat&by=org_id&solo=acme");
  });

  it("a page opened on a link's shape writes that shape and leaves the stored choice as it was", () => {
    // The store has read a link's flat shape; the remembered choice is the globe.
    localStorage.setItem(MAP_KEY, "globe");
    useMapMode.setState({ shape: "flat" });
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} />);
    act(() => usePlayhead.getState().setPlayhead(T0 + 2 * HOUR));
    settle();
    expect(address()).toContain("map=flat");
    expect(localStorage.getItem(MAP_KEY)).toBe("globe");
  });
});

describe("a scenario pick", () => {
  it("dropShareLink leaves the theme, the colour and the shape, and nothing of the old scenario", () => {
    useTheme.setState({ theme: "light", color: "neon" });
    dropShareLink();
    expect(address()).toBe("?theme=light&color=neon&map=globe");
    useMapMode.setState({ shape: "flat" });
    dropShareLink();
    expect(address()).toBe("?theme=light&color=neon&map=flat");
  });
});

describe("the link the page was loaded with", () => {
  type Lock = { __ffrCameraLock?: boolean };
  afterEach(() => {
    window.location.href = "http://localhost/";
    delete (window as unknown as Lock).__ffrCameraLock;
  });

  it("is read once at load; a camera in it holds the camera against the scenario's establishing shot", async () => {
    window.location.search = "?scenario=platform-access&zoom=3";
    vi.resetModules();
    const fresh = await import("./useShareLink");
    expect(fresh.openingLink).toMatchObject({ scenario: "platform-access", zoom: 3 });
    expect((window as unknown as Lock).__ffrCameraLock).toBe(true);
  });

  it("a link that carries only a scenario opens the story as a first visit does", async () => {
    // The address a story pick reloads to where site data is blocked: nothing but the scenario.
    window.location.search = "?scenario=platform-access";
    vi.resetModules();
    const fresh = await import("./useShareLink");
    expect(fresh.openingLink).toEqual({ scenario: "platform-access" });
    expect(fresh.linkHoldsCamera).toBe(false); // the establishing shot stays free
    expect((window as unknown as Lock).__ffrCameraLock).toBeUndefined();
    expect(fresh.linkOpensCase(rows, fresh.openingLink)).toBe(false); // the app's own opening focus runs
    fresh.adoptLinkScenario();
    expect(localStorage.getItem("ffr.scenario")).toBe("platform-access");
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={fresh.openingLink} rows={rows} />);
    expect(selectedId()).toBeNull();
    expect(usePlayhead.getState().opening).toBeNull(); // no moment, marks or window handed over
    expect(usePlayhead.getState().playhead).toBe(T0 + 24 * HOUR);
  });

  it("a link with no camera leaves the establishing shot free", async () => {
    window.location.search = "?scenario=platform-access&t=5";
    vi.resetModules();
    await import("./useShareLink");
    expect((window as unknown as Lock).__ffrCameraLock).toBeUndefined();
  });
});

describe("adoptLinkScenario", () => {
  it("makes a link's scenario this browser's choice, and leaves the choice alone when the link names none", () => {
    localStorage.setItem("ffr.scenario", "card-fraud");
    adoptLinkScenario({ playhead: 5 });
    expect(localStorage.getItem("ffr.scenario")).toBe("card-fraud");
    adoptLinkScenario({ scenario: "platform-access" });
    expect(localStorage.getItem("ffr.scenario")).toBe("platform-access");
  });
});

describe("the switches of Layers in the address", () => {
  const signin: ScenarioNode = { ...node, kind: "signin", label: "Sign-in", filter: { field: "network_type", label: "Network" } };
  const DEFAULTS = { showAuths: true, showLogins: true, showPlaces: false, showTimezone: false, hiddenKinds: [], hiddenValues: {} };
  const settle = () => act(() => void vi.advanceTimersByTime(400));
  beforeEach(() => {
    useSchema.setState({ nodes: [node, signin] });
    useLayers.setState(DEFAULTS);
  });
  afterEach(() => useLayers.setState(DEFAULTS));

  it("sets a link's switches once the manifest is known, and writes them back", () => {
    useSchema.setState({ scenarioId: null });
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    const link: ShareLink = { off: ["auths", "stop", "signin:vpn"], on: ["zones"] };
    render(<Probe link={link} rows={rows} />);
    expect(useLayers.getState().showAuths).toBe(true);
    act(() => useSchema.setState({ scenarioId: "pack-x" }));
    expect(useLayers.getState()).toMatchObject({ showAuths: false, showTimezone: true, hiddenKinds: ["stop"], hiddenValues: { signin: ["vpn"] } });
    settle();
    expect(written()).toMatchObject(link);
  });

  it("writes a switch as it is flipped, and takes it out again at the default", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} />);
    act(() => useLayers.getState().toggleKind("stop"));
    settle();
    expect(written().off).toEqual(["stop"]);
    act(() => useLayers.getState().toggleKind("stop"));
    settle();
    expect(address()).not.toMatch(/[?&](off|on)=/);
  });

  it("does not write for a change that is no switch of Layers", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} />);
    act(() => useLayers.setState({ barSize: "open" }));
    act(() => useLayers.getState().togglePath("stop"));
    settle();
    expect(replace()).not.toHaveBeenCalled();
  });
});

describe("the open Matches, the path, the side and the count of the strip", () => {
  const AT = new Date(T0 + 2 * HOUR).toISOString();
  const transactions = [{ id: "tx-1", timestamp: AT, mcc: "5812" }] as unknown as BootFocusRows["transactions"];
  const seeded: BootFocusRows = { ...NONE, transactions };
  const dataPath = (value: string) => ({ id: `data:login:${value}`, scenario: "pack-x", seq: 0, name: value, stops: [], kind: "login", countries: [], miles: null });
  const paths = [dataPath("a"), dataPath("b")];
  const saved = { id: "path-1", scenario: "pack-x", seq: 1, name: "Mine", stops: [] };
  const decision = { id: "decision:r:1" } as unknown as Decision;
  const settle = () => act(() => void vi.advanceTimersByTime(400));
  const walked = () => litList(useStripCount.getState(), useMatches.getState().active ?? usePathSession.getState().picked);
  const openRows = () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    usePivotData.setState({ transactions });
    return render(<Probe link={{}} rows={seeded} />);
  };

  beforeEach(() => {
    useMatches.setState({ active: null });
    useLeftList.setState({ side: null, folded: false });
    usePathSession.setState({ picked: null, shown: null, hidden: [] });
    useDataPaths.setState({ paths, all: paths });
    useMarksStore.setState({ paths: [] });
    useDecisionData.setState({ all: [] });
    usePivotData.setState({ transactions: [], logins: [], accountEvents: [], transfers: [], entities: [] });
    useStripCount.setState({ list: "events", under: null });
    useLayers.setState({ pathKinds: { login: false } });
  });

  it("opens the linked Matches once the rows hold the value, and only once", () => {
    const link: ShareLink = { match: { field: "mcc", value: "5812" }, walk: "decisions" };
    const view = render(<Probe link={link} rows={NONE} />);
    expect(useMatches.getState().active).toBeNull();
    view.rerender(<Probe link={link} rows={seeded} />);
    expect(useMatches.getState().active).toMatchObject({ mode: "field", field: "mcc", value: "5812" });
    // The count is taken under the Matches that opened, or the strip would fall back to the events.
    expect(walked()).toBe("decisions");
    act(() => useMatches.getState().close());
    view.rerender(<Probe link={link} rows={{ ...seeded }} />);
    expect(useMatches.getState().active).toBeNull();
  });

  it("opens nothing for a value the case does not hold, and leaves what is already open", () => {
    // A link is untrusted, so a name every object carries is no attribute either.
    for (const field of ["mcc", "constructor", "toString"]) render(<Probe link={{ match: { field, value: "0000" } }} rows={seeded} />);
    expect(useMatches.getState().active).toBeNull();
    act(() => useMatches.getState().open("mcc", "1111"));
    render(<Probe link={{ match: { field: "mcc", value: "5812" } }} rows={seeded} />);
    expect(useMatches.getState().active).toMatchObject({ value: "1111" });
  });

  it("opens one kind of a value where the case holds it, and nothing where it does not", () => {
    render(<Probe link={{ match: { field: "mcc", value: "5812", kind: "login" } }} rows={seeded} />);
    expect(useMatches.getState().active).toBeNull();
    render(<Probe link={{ match: { field: "mcc", value: "5812", kind: "auth" } }} rows={seeded} />);
    expect(useMatches.getState().active).toEqual({ mode: "field", field: "mcc", value: "5812", kind: "auth" });
  });

  it("opens the linked rule once the story has its decision", () => {
    render(<Probe link={{ rule: decision.id }} rows={seeded} />);
    expect(useMatches.getState().active).toBeNull();
    act(() => useDecisionData.setState({ all: [decision] }));
    expect(useMatches.getState().active).toEqual({ mode: "rule", decisionId: decision.id });
  });

  it("opens the linked tag once one of its records has loaded, and only once", () => {
    const link: ShareLink = { tag: ["tx-1", "gone"] };
    const view = render(<Probe link={link} rows={NONE} />);
    expect(useMatches.getState().active).toBeNull();
    view.rerender(<Probe link={link} rows={seeded} />);
    expect(useMatches.getState().active).toEqual({ mode: "tag", ids: ["tx-1", "gone"] });
    act(() => useMatches.getState().close());
    view.rerender(<Probe link={link} rows={{ ...seeded }} />);
    expect(useMatches.getState().active).toBeNull();
  });

  it("picks the linked path of the data and switches its line on, that line alone", () => {
    render(<Probe link={{ path: "data:login:a" }} rows={seeded} />);
    expect(usePathSession.getState().picked).toBe("data:login:a");
    expect(useLayers.getState().pathKinds.login).toBe(true);
    expect(usePathSession.getState().hidden).toEqual(["data:login:b"]);
    expect(useLeftList.getState().side).toBe("paths");
  });

  it("leaves a line that is already on, and the side the link names", () => {
    useLayers.setState({ pathKinds: { login: true } });
    render(<Probe link={{ path: "data:login:a", side: "yours" }} rows={seeded} />);
    expect(usePathSession.getState().picked).toBe("data:login:a");
    expect(useLayers.getState().pathKinds.login).toBe(true);
    expect(usePathSession.getState().hidden).toEqual([]);
    expect(useLeftList.getState().side).toBe("yours");
  });

  it("picks a saved path once it is read, and drops an id no path has", () => {
    usePathSession.setState({ hidden: ["path-1"] });
    render(<Probe link={{ path: "path-1" }} rows={seeded} />);
    expect(usePathSession.getState().picked).toBeNull();
    act(() => useMarksStore.setState({ paths: [saved] }));
    expect(usePathSession.getState()).toMatchObject({ picked: "path-1", shown: "path-1", hidden: [] });

    usePathSession.setState({ picked: null });
    useLeftList.setState({ side: null });
    render(<Probe link={{ path: "data:login:gone" }} rows={seeded} />);
    expect(usePathSession.getState().picked).toBeNull();
    expect(useLeftList.getState().side).toBeNull();
  });

  it("sets the linked side and count at once", () => {
    render(<Probe link={{ side: "yours", walk: "stops" }} rows={NONE} />);
    expect(useLeftList.getState().side).toBe("yours");
    expect(walked()).toBe("stops");
  });

  it("writes the open Matches, and drops the key when they close", () => {
    openRows();
    act(() => useMatches.getState().open("mcc", "5812"));
    settle();
    expect(written().match).toEqual({ field: "mcc", value: "5812" });
    act(() => useMatches.getState().openRule(decision.id));
    settle();
    expect(written()).toMatchObject({ rule: decision.id });
    expect(written().match).toBeUndefined();
    act(() => useMatches.getState().openTag(["tx-1", "tx-2"]));
    settle();
    expect(written()).toMatchObject({ tag: ["tx-1", "tx-2"] });
    expect(written().rule).toBeUndefined();
    act(() => useMatches.getState().close());
    settle();
    expect(written().tag).toBeUndefined();
  });

  it("writes the picked path, and the side only where it is not what a first visit shows", () => {
    openRows();
    act(() => useLeftList.getState().setSide("story"));
    settle();
    expect(written().side).toBeUndefined();
    act(() => useLeftList.getState().setSide("paths"));
    settle();
    expect(written().side).toBe("paths");
    act(() => usePathSession.getState().pick("data:login:a"));
    settle();
    expect(written().path).toBe("data:login:a");
    // The path opens the link on Paths by itself.
    expect(written().side).toBeUndefined();
    // A link with a path opens on Paths, so the other side has to be said.
    act(() => useLeftList.getState().setSide("story"));
    settle();
    expect(written().side).toBe("story");
    act(() => usePathSession.getState().pick(null));
    act(() => useLeftList.getState().setSide("yours"));
    settle();
    expect(written().path).toBeUndefined();
    expect(written().side).toBe("yours");
  });

  it("writes no side for Paths in a story without a history, where it is the first side", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    render(<Probe link={{}} rows={rows} />);
    act(() => useLeftList.getState().setSide("paths"));
    settle();
    expect(address()).not.toContain("side=");
  });

  it("writes the count the arrows walk while it is not the one that lights by itself", () => {
    openRows();
    act(() => useStripCount.getState().pick("decisions", null));
    settle();
    expect(written().walk).toBe("decisions");
    // A picked path lights its stops by itself.
    act(() => usePathSession.getState().pick("data:login:a"));
    settle();
    expect(written().walk).toBeUndefined();
    act(() => useStripCount.getState().pick("events", "data:login:a"));
    settle();
    expect(written().walk).toBe("events");
    // Matches that open take the arrows to their own count.
    act(() => useMatches.getState().open("mcc", "5812"));
    settle();
    expect(written().walk).toBeUndefined();
  });

  it("puts a new shape key before the open Matches, where the full write puts it", () => {
    act(() => usePlayhead.getState().setBounds(T0, T0 + 24 * HOUR));
    window.location.search = "?scenario=pack-x&match=mcc&value=5812&side=yours";
    render(<Probe link={{}} rows={rows} />);
    act(() => useMapMode.getState().setShape("flat"));
    expect(address()).toBe("?scenario=pack-x&map=flat&match=mcc&value=5812&side=yours");
    window.location.href = "http://localhost/";
  });
});
