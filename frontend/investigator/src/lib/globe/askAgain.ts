/**
 * The tiles come from an outside server, which now and then leaves a request unanswered. MapLibre
 * marks that tile failed and asks for it again only when the view changes, so the map keeps a
 * hole, and a dropped list of tiles leaves the whole map without streets. This asks again.
 *
 * The waits are about the network alone: nothing of the case or the playhead depends on them.
 */
import type { Map as MapLibreMap } from "maplibre-gl";

const WAITS_MS = [1000, 3000, 9000];

/** A tile as MapLibre hands it over. `actor` is the worker that holds a vector tile's data. */
interface Tile {
  tileID: { canonical: { z: number; x: number; y: number } };
  state: string;
  aborted?: boolean;
  actor?: unknown;
}

/** What is read of MapLibre's error event. `status` is 0 for a request that got no answer. */
interface MapError {
  error: Error & { status?: number };
  sourceId?: string;
  tile?: Tile;
}

/** One address of one source: how often it was asked again, whether it waits for the next asking,
 *  and every tile object that failed at it. */
interface Asked {
  tries: number;
  waiting: boolean;
  failed: Set<Tile>;
}

/** Starts asking failed requests of this map's sources again; returns the function that stops it. */
export function askAgain(map: MapLibreMap): () => void {
  // By source object, so a new style starts from none. By address and not by tile object:
  // MapLibre makes a new object each time it takes an address up again.
  const asked = new WeakMap<object, Map<string, Asked>>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  // A lost graphics context leaves the map without a style, and getSource would throw.
  const sourceNow = (id: string) => (map.style ? map.getSource(id) : undefined);

  const askTiles = (sourceId: string, failed: Set<Tile>) => {
    // A tile that left the view is dropped by MapLibre, and is asked for when it comes back.
    const tiles = [...failed].filter((tile) => !tile.aborted && tile.state === "errored");
    if (tiles.length === 0) return;
    // Without its worker a vector tile is fetched; with it, the worker would only be told to redo it.
    for (const tile of tiles) delete tile.actor;
    map.refreshTiles(sourceId, [tiles[0].tileID.canonical]);
    // refreshTiles marks them "expired", which MapLibre draws as if they held data: a picture tile
    // that never arrived throws there, and its stand-ins are let go. They stay failed until it arrives.
    for (const tile of tiles) tile.state = "errored";
  };

  const onError = (event: object) => {
    const { error, sourceId, tile } = event as MapError;
    const source = sourceId === undefined ? undefined : sourceNow(sourceId);
    const status = error.status;
    // An answer that breaks off half way has no status: the browser reports a bare TypeError.
    const noAnswer =
      status === undefined ? error.name === "TypeError" : status === 0 || status === 429 || status >= 500;
    // MapLibre prints an error only while nobody listens, so whatever is not asked again is printed here.
    if (sourceId === undefined || !source || !noAnswer) {
      console.error(error);
      return;
    }
    const canonical = tile?.tileID.canonical;
    const address = canonical ? `${canonical.z}/${canonical.x}/${canonical.y}` : "list of tiles";
    const addresses = asked.get(source) ?? new Map<string, Asked>();
    asked.set(source, addresses);
    const entry = addresses.get(address) ?? { tries: 0, waiting: false, failed: new Set<Tile>() };
    addresses.set(address, entry);
    // Kept past its own turn: a copy still being asked reads "errored", so the next copy's turn would
    // mark it "expired" too, and it has to be set back with the others.
    if (tile) entry.failed.add(tile);
    // Another copy of a waiting address joins it.
    if (entry.waiting) return;
    if (entry.tries >= WAITS_MS.length) {
      console.error(error);
      return;
    }
    entry.waiting = true;
    const timer = setTimeout(() => {
      timers.delete(timer);
      entry.waiting = false;
      // A theme switch puts a new source under the same name.
      if (sourceNow(sourceId) !== source) return;
      if (tile) askTiles(sourceId, entry.failed);
      else void (source as unknown as { load: () => Promise<void> }).load();
    }, WAITS_MS[entry.tries++]);
    timers.add(timer);
  };

  map.on("error", onError);
  return () => {
    map.off("error", onError);
    timers.forEach(clearTimeout);
  };
}
