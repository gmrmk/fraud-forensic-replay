// The playbar's size: one saved preference of three values. It is a UI preference only (the
// share link never carries it; `lib/share-link.ts` is an allowlist and does not name it).
//
//   line    one line
//   middle  the open bar with its rows folded
//   open    the open bar with rows and lanes
//
// A first visit opens at the middle size, and at one line in a window too low for the open bar. Any other string, an
// absent key and blocked storage all count as a first visit.

/** Where the size is saved, beside `ffr.lanes.collapsed`. The only place the key is spelled. */
export const BAR_SIZE_KEY = "ffr.barsize";

export const BAR_SIZES = ["line", "middle", "open"] as const;
export type BarSize = (typeof BAR_SIZES)[number];

/** Under this height the open bar leaves the list and the Inspector no room: a phone held sideways. */
export const lowWindow = (): MediaQueryList | null => (typeof window.matchMedia === "function" ? window.matchMedia("(max-height: 599px)") : null);

/** The size that stands while none is saved. */
const firstBarSize = (): BarSize => (lowWindow()?.matches ? "line" : "middle");

/** The size a saved string names; anything but an exact match counts as none. Compared by
 *  array membership, not by object key, so "constructor" and "__proto__" are not sizes. */
export function parseBarSize(raw: string | null | undefined): BarSize {
  return BAR_SIZES.find((s) => s === raw) ?? firstBarSize();
}

/** The saved size. Never throws: a blocked or absent storage counts as none saved. The default
 *  storage is resolved inside the try, because merely touching `localStorage` can throw. */
export function readBarSize(storage?: Pick<Storage, "getItem">): BarSize {
  try {
    return parseBarSize((storage ?? localStorage).getItem(BAR_SIZE_KEY));
  } catch {
    return firstBarSize();
  }
}

/** Save the size. Best-effort: a blocked or full storage is ignored, the size still holds for
 *  this session. */
export function writeBarSize(size: BarSize, storage?: Pick<Storage, "setItem">): void {
  try {
    (storage ?? localStorage).setItem(BAR_SIZE_KEY, size);
  } catch {
    /* best-effort: the size still holds for this session */
  }
}
