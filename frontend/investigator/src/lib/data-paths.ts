/**
 * The paths the data itself holds, as the left list shows them: one for each value of a kind's `pathBy`
 * field (one for the whole kind without it), in the shape of the investigator's own paths, so that both
 * open to their stops in the same way. Also the rules of the squares that turn their lines on and off.
 * Everything is a function of values passed in: nothing here reads a store or a clock.
 *
 * The groups of events are those of `buildPaths` (lib/paths.ts), so that a row and the line on the
 * globe have one id.
 */
import { haversineMiles } from "./entities";
import type { Entity } from "./entity";
import { canonicalKind, type CustomPath } from "./marks/types";
import type { ScenarioNode } from "./scenarios";
import { rowValue } from "./tracks";

export interface DataPath extends CustomPath {
  kind: string;
  /** The countries of the stops in order, no two alike next to each other. */
  countries: readonly string[];
  /** The sum of the legs, not rounded; null for a kind without places. */
  miles: number | null;
}

/** `value` is "" for a kind without `pathBy`. It comes last, so a colon in it cannot make two ids alike. */
export const dataPathId = (kind: string, value: string): string => `data:${kind}:${value}`;
export const isDataPathId = (id: string): boolean => id.startsWith("data:");

// `String`, because the manifest is not checked: a label that is a number would break the sort by name.
const kindWords = (kind: string, node: ScenarioNode | undefined): string => String(node?.label || kind.replaceAll("_", " "));

/** The countries of a run of events, read from the field the node's `country` key names. */
function countriesOf(events: readonly Entity[], node: ScenarioNode | undefined): string[] {
  const field = (node as { country?: unknown } | undefined)?.country;
  const out: string[] = [];
  if (typeof field !== "string") return out;
  for (const e of events) {
    const country = Object.hasOwn(e.fields, field) ? rowValue(e.fields[field]) : "";
    if (country && country !== out[out.length - 1]) out.push(country);
  }
  return out;
}

function milesOf(events: readonly Entity[]): number {
  let miles = 0;
  for (let i = 1; i < events.length; i++) {
    const a = events[i - 1].coords!;
    const b = events[i].coords!;
    miles += haversineMiles([a.lat, a.lng], [b.lat, b.lng]);
  }
  return miles;
}

/** `kinds` are the kinds that have a path switch, on or off: a path that is off keeps its row. */
export function dataPaths(
  entitiesByKind: Readonly<Record<string, readonly Entity[]>>,
  kinds: readonly string[],
  nodes: readonly ScenarioNode[],
  scenario: string,
): DataPath[] {
  const nodeAt = (kind: string): number => {
    const i = nodes.findIndex((n) => n.kind === kind);
    return i < 0 ? nodes.length : i; // a kind the manifest does not name comes after those it does
  };
  const lists = [...kinds]
    .sort((a, b) => nodeAt(a) - nodeAt(b))
    .map((kind) => {
      const node = nodes[nodeAt(kind)];
      const timed = (Object.hasOwn(entitiesByKind, kind) ? entitiesByKind[kind] : []).filter((e) => e.timestamp > 0);
      // A kind with places takes only the events that have one, as the globe's line does. A kind with
      // none at all (transfers) has its path on the Timeline, where every event is a stop.
      const placed = timed.some((e) => e.coords !== null);
      const groups = new Map<string, Entity[]>();
      for (const e of timed) {
        if (placed && e.coords === null) continue;
        const value = node?.pathBy ? String(e.fields[node.pathBy] ?? "") : "";
        const held = groups.get(value);
        if (held) held.push(e);
        else groups.set(value, [e]);
      }
      const paths: DataPath[] = [];
      for (const [value, events] of groups) {
        if (events.length < 2) continue;
        events.sort((a, b) => a.timestamp - b.timestamp);
        paths.push({
          id: dataPathId(kind, value),
          scenario,
          seq: 0,
          name: value || kindWords(kind, node),
          stops: events.map((e) => ({ kind: canonicalKind(e.kind), id: e.id })), // as a saved path writes them
          kind,
          countries: countriesOf(events, node),
          miles: placed ? milesOf(events) : null,
        });
      }
      return paths.sort((a, b) => (b.miles ?? 0) - (a.miles ?? 0) || a.name.localeCompare(b.name));
    });
  // Kinds of one path each read as one list, so there too the longest stands first.
  return lists.every((l) => l.length < 2) ? lists.flat().sort((a, b) => (b.miles ?? 0) - (a.miles ?? 0)) : lists.flat();
}

/** A group with more paths than this is folded. */
export const GROUP_ROWS = 8;

export interface PathGroup {
  kind: string;
  label: string;
  folded: boolean;
  /** A name line with a square stands over the rows, unless the one row already has the kind's label. */
  named: boolean;
  paths: readonly DataPath[];
}

/** The paths of each kind together, in the order given. */
export function groupPaths(paths: readonly DataPath[], nodes: readonly ScenarioNode[]): PathGroup[] {
  const byKind = new Map<string, DataPath[]>();
  for (const path of paths) {
    const held = byKind.get(path.kind);
    if (held) held.push(path);
    else byKind.set(path.kind, [path]);
  }
  return [...byKind].map(([kind, list]) => {
    const label = kindWords(kind, nodes.find((n) => n.kind === kind));
    return { kind, label, folded: list.length > GROUP_ROWS, named: list.some((p) => p.name !== label), paths: list };
  });
}

export function lineOn(path: DataPath, pathKinds: Readonly<Record<string, boolean>>, hidden: readonly string[]): boolean {
  return pathKinds[path.kind] === true && !hidden.includes(path.id);
}

/** What a press on one path's square gives. A kind that is off turns on with its other paths hidden. */
export function switchLine(
  path: DataPath,
  group: PathGroup,
  pathKinds: Readonly<Record<string, boolean>>,
  hidden: readonly string[],
): { kindOn: boolean; hidden: string[] } {
  const rest = hidden.filter((id) => id !== path.id); // `hidden` also holds the ids of other paths
  if (group.paths.length === 1) {
    // The square is the kind's own switch. The one path can still be in `hidden` when a solo has left it
    // as the only one of a large kind, so it is taken out, or the square could not turn the line on.
    return { kindOn: !lineOn(path, pathKinds, hidden), hidden: rest };
  }
  if (pathKinds[path.kind] !== true) {
    const others = group.paths.map((p) => p.id).filter((id) => id !== path.id && !rest.includes(id));
    return { kindOn: true, hidden: [...rest, ...others] };
  }
  return { kindOn: true, hidden: hidden.includes(path.id) ? rest : [...rest, path.id] };
}

/**
 * What a press on a group's square gives. Unless every line of the group is on, it turns them all on, so
 * that no path of a large kind stays off after one was opened alone. A second press turns the kind off.
 */
export function switchGroup(
  group: PathGroup,
  pathKinds: Readonly<Record<string, boolean>>,
  hidden: readonly string[],
): { kindOn: boolean; hidden: string[] } {
  if (group.paths.every((p) => lineOn(p, pathKinds, hidden))) return { kindOn: false, hidden: [...hidden] };
  // By the kind's prefix, not by the rows given: a filter may have narrowed the group, and a path it has
  // left out must not stay off once the filter goes. A kind holds no colon, so no other kind has the prefix.
  const prefix = dataPathId(group.kind, "");
  return { kindOn: true, hidden: hidden.filter((id) => !id.startsWith(prefix)) };
}
