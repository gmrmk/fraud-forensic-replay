// frontend/investigator/src/lib/globe/fan-layout.ts
// Where the buttons of a fan stand: the ring that opens over dots lying on one another. All in screen px.
// Pure: the caller passes the place on the screen, the open area and the boxes of the panels.

/** The most records a fan holds; more than these are listed. */
export const FAN_MOST = 8;
/** The least distance between the middles of two neighbouring buttons. */
export const FAN_PITCH = 26;
/** The ring's radius, the same for every count: the most a fan holds still keep the pitch on it. */
export const FAN_RADIUS = 34;

export interface Spot {
  x: number;
  y: number;
}
export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The buttons' places counted from the middle, clockwise from the top. The screen's y runs down. */
export function fanSpots(n: number): Spot[] {
  return Array.from({ length: n }, (_, i) => {
    const turn = (2 * Math.PI * i) / n;
    return { x: FAN_RADIUS * Math.sin(turn), y: -FAN_RADIUS * Math.cos(turn) };
  });
}

/**
 * The fan's middle: `at` when the whole ring fits there, else the nearest point where it lies inside the area and on no
 * panel, so the legs to the place stay as short as they can. Where no point is free it stays `at`.
 * Give it the whole view and each panel in `covers`: a free box cut out beforehand gives up a whole side for one window.
 */
export function fanMiddle(at: Spot, area: Edges, covers: readonly Edges[]): Spot {
  // From the middle to the far side of a button, taking a button to be no wider than the pitch.
  const reach = FAN_RADIUS + FAN_PITCH / 2;
  // The bounds are those of the middle itself: the area drawn in and each panel drawn out by the reach. Testing and
  // choosing with the same numbers keeps a middle on a bound from failing by a rounding error.
  const inner = { left: area.left + reach, top: area.top + reach, right: area.right - reach, bottom: area.bottom - reach };
  const barred = covers.map((c) => ({ left: c.left - reach, top: c.top - reach, right: c.right + reach, bottom: c.bottom + reach }));
  const free = ({ x, y }: Spot): boolean =>
    x >= inner.left && x <= inner.right && y >= inner.top && y <= inner.bottom && !barred.some((b) => x > b.left && x < b.right && y > b.top && y < b.bottom);
  if (free(at)) return at;

  // The nearest free point has each coordinate either unchanged or on one of the bounds.
  const xs = [at.x, inner.left, inner.right, ...barred.flatMap((b) => [b.left, b.right])];
  const ys = [at.y, inner.top, inner.bottom, ...barred.flatMap((b) => [b.top, b.bottom])];
  const away = (s: Spot): number => Math.hypot(s.x - at.x, s.y - at.y);
  const spots = xs.flatMap((x) => ys.map((y) => ({ x, y }))).filter(free);
  return spots.sort((a, b) => away(a) - away(b))[0] ?? at;
}
