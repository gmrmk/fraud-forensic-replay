/**
 * Layers store - visibility toggles for the deck.gl data surfaces.
 *
 * Kept separate from the playhead store so layer-toggle subscribers
 * don't re-render on every playhead tick. Each layer added in future
 * slices (biometric heatmap, velocity arcs, etc.) gets a new boolean
 * here.
 */
import { create } from "zustand";
import { phoneSideways, readBarSize, writeBarSize, type BarSize } from "../lib/bar-size";
import type { YoursFacet } from "../lib/marks/types";
import type { ScenarioNode } from "../lib/scenarios";
import { parseCollapsedLanes, serializeCollapsedLanes } from "../lib/timeline-lanes";

/** Where the folded lanes are saved, beside the theme preferences (a UI preference only). */
const COLLAPSED_LANES_KEY = "ffr.lanes.collapsed";

/** The saved fold list, or null when nothing is saved. Never throws: a blocked storage gives null. The default
 *  storage is resolved inside the try, because merely touching `localStorage` can throw. */
export function initialCollapsedLanes(storage?: Pick<Storage, "getItem">): string[] | null {
  try {
    const saved = (storage ?? localStorage).getItem(COLLAPSED_LANES_KEY);
    return saved === null ? null : parseCollapsedLanes(saved);
  } catch {
    return null;
  }
}

export interface LayersState {
  showAuths: boolean;
  showLogins: boolean;
  showPlaces: boolean;
  /** Day/night + UTC-offset-band overlay. Opt-in (default off): map context, not
   *  case-entity data. The night/terminator geometry derives from the playhead
   *  (playhead-as-truth), the offset bands from a lazy-fetched vendored geojson. */
  showTimezone: boolean;
  /** Per-kind Path overlay visibility. Open map (schema-agnostic) so future
   *  ingested kinds toggle without a store edit. */
  pathKinds: Record<string, boolean>;
  togglePath: (kind: string) => void;
  /** Add a Path toggle (on) for every manifest node flagged `path: true`; a
   *  toggle already in the map keeps the analyst's setting. */
  seedPathKinds: (nodes: readonly ScenarioNode[]) => void;
  toggleAuths: () => void;
  toggleLogins: () => void;
  togglePlaces: () => void;
  toggleTimezone: () => void;
  /** Kinds whose magnitude lane is folded. Keyed by kind alone, so a kind of the same name in two
   *  packs folds in both; accepted for a preference. Saved under `ffr.lanes.collapsed`. Null until a lane is
   *  folded or opened for the first time: the window's height then says which are folded (`useFoldedLanes`). */
  collapsedLanes: string[] | null;
  /** `folded` is the list on screen, which is not the stored one while nothing is stored. */
  toggleLane: (kind: string, folded?: readonly string[]) => void;
  /** The bar's size: "line", "middle" or "open" (`lib/bar-size.ts`). Read from storage; a
   *  first visit is "middle", the open bar with its rows folded. A phone held sideways starts on "line" whatever is saved. At
   *  "middle" the lanes stay open and only the rows fold, so the size does not touch `collapsedLanes`. INT-1 and P1 read this
   *  field to choose what the bar draws. Never in the share link. */
  barSize: BarSize;
  /** Set the size and save it. */
  setBarSize: (size: BarSize) => void;
  /** Set the size to "open" for this session and write nothing: the saved size stays as it was. */
  openBar: () => void;
  /**
   * The switches of the investigator's marks and of Layers. Session only: never in localStorage. The
   * share link carries the switches of Layers (`layerTokens`) and not the Dispositions ones, which
   * pick among marks that a link does not carry. A kind is shown unless its name is here (auths, logins
   * and places have their own switches above and are never read from this list).
   */
  hiddenKinds: string[];
  /** Kind to the values of its filter field that are switched off; a kind with none has no key. */
  hiddenValues: Record<string, string[]>;
  /** Dispositions: show only the records the investigator touched, by the facets that are on. */
  yoursOn: boolean;
  yoursFacets: Record<YoursFacet, boolean>;
  toggleKind: (kind: string) => void;
  toggleValue: (kind: string, value: string) => void;
  toggleYours: () => void;
  toggleFacet: (facet: YoursFacet) => void;
}

export const useLayers = create<LayersState>((set) => ({
  showAuths: true,
  showLogins: true,
  // Places is context, not entity data - default off so the demo opens
  // clean. Analyst toggles it on when they want neighborhood awareness.
  showPlaces: false,
  // Timezone overlay is opt-in (day/night + UTC bands are heavy context); the
  // demo opens clean. Analyst toggles it on to read the solar terminator.
  showTimezone: false,
  // Fraud Path on by default (the marquee signal); auth/login opt-in to "busy".
  // transfer drives the TIMELINE money-movement path only (transfers are
  // coordless by design; lib/paths drops them from globe geometry).
  pathKinds: { fraud: true, auth: false, login: false, transfer: false },
  togglePath: (kind) =>
    set((s) => ({ pathKinds: { ...s.pathKinds, [kind]: !s.pathKinds[kind] } })),
  seedPathKinds: (nodes) =>
    set((s) => {
      const add = nodes.filter((n) => n.path && !(n.kind in s.pathKinds));
      if (add.length === 0) return s;
      return { pathKinds: { ...s.pathKinds, ...Object.fromEntries(add.map((n) => [n.kind, true])) } };
    }),
  toggleAuths: () => set((s) => ({ showAuths: !s.showAuths })),
  toggleLogins: () => set((s) => ({ showLogins: !s.showLogins })),
  togglePlaces: () => set((s) => ({ showPlaces: !s.showPlaces })),
  toggleTimezone: () => set((s) => ({ showTimezone: !s.showTimezone })),
  collapsedLanes: initialCollapsedLanes(),
  toggleLane: (kind, folded = useLayers.getState().collapsedLanes ?? []) => {
    const next = folded.includes(kind) ? folded.filter((k) => k !== kind) : [...folded, kind];
    set({ collapsedLanes: next });
    try {
      localStorage.setItem(COLLAPSED_LANES_KEY, serializeCollapsedLanes(next));
    } catch {
      /* best-effort: the fold still holds for this session */
    }
  },
  barSize: readBarSize(),
  setBarSize: (size) => {
    set({ barSize: size });
    writeBarSize(size);
  },
  openBar: () => set({ barSize: "open" }),
  hiddenKinds: [],
  hiddenValues: {},
  yoursOn: false,
  yoursFacets: { pinned: true, pass: true, fail: true, wait: true, noted: true, inPath: true },
  toggleKind: (kind) =>
    set((s) => ({ hiddenKinds: s.hiddenKinds.includes(kind) ? s.hiddenKinds.filter((k) => k !== kind) : [...s.hiddenKinds, kind] })),
  toggleValue: (kind, value) =>
    set((s) => {
      const held = Object.hasOwn(s.hiddenValues, kind) ? s.hiddenValues[kind] : [];
      const next = held.includes(value) ? held.filter((v) => v !== value) : [...held, value];
      // Rebuilt from own entries, so a kind named like an inherited key stays an ordinary key; a kind
      // with no value off has no key, so switching the last one back on restores the default.
      const rest = Object.entries(s.hiddenValues).filter(([k]) => k !== kind);
      return { hiddenValues: Object.fromEntries(next.length > 0 ? [...rest, [kind, next]] : rest) };
    }),
  toggleYours: () => set((s) => ({ yoursOn: !s.yoursOn })),
  toggleFacet: (facet) => set((s) => ({ yoursFacets: { ...s.yoursFacets, [facet]: !s.yoursFacets[facet] } })),
}));

// A phone that is turned: one line sideways, and upright the saved size again.
phoneSideways()?.addEventListener("change", () => useLayers.setState({ barSize: readBarSize() }));

type LayerSwitches = Pick<LayersState, "showAuths" | "showLogins" | "showPlaces" | "showTimezone" | "hiddenKinds" | "hiddenValues">;

/** The switches of Layers that are off their default, as the share link names them. */
export function layerTokens(s: LayerSwitches): { off: string[]; on: string[] } {
  return {
    off: [
      ...(s.showAuths ? [] : ["auths"]),
      ...(s.showLogins ? [] : ["logins"]),
      ...s.hiddenKinds,
      ...Object.entries(s.hiddenValues).flatMap(([kind, values]) => values.map((value) => `${kind}:${value}`)),
    ],
    on: [...(s.showPlaces ? ["places"] : []), ...(s.showTimezone ? ["zones"] : [])],
  };
}

/** Set the switches a link names. A link is untrusted, so a kind the story does not declare is dropped,
 *  and so is a value of a kind that has no filter.
 *  shortcut: a value no record holds, or a switch the story draws no row for, changes nothing on screen
 *  and stays in the address until a story is picked. Dropping it means checking the loaded rows too. */
export function applyLayerTokens(
  { off = [], on = [] }: { off?: readonly string[]; on?: readonly string[] },
  nodes: readonly ScenarioNode[],
): void {
  const kinds = new Set<string>();
  const values = new Map<string, Set<string>>();
  for (const name of off) {
    const colon = name.indexOf(":");
    const kind = colon < 0 ? name : name.slice(0, colon);
    const node = nodes.find((n) => n.kind === kind);
    if (!node) continue;
    if (colon < 0) kinds.add(kind);
    else if (node.filter) values.set(kind, (values.get(kind) ?? new Set<string>()).add(name.slice(colon + 1)));
  }
  useLayers.setState({
    showAuths: !off.includes("auths"),
    showLogins: !off.includes("logins"),
    showPlaces: on.includes("places"),
    showTimezone: on.includes("zones"),
    hiddenKinds: [...kinds],
    hiddenValues: Object.fromEntries([...values].map(([kind, set]) => [kind, [...set]])),
  });
}
