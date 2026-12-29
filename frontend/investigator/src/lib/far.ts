/** How far a move with no zoom of its own may go and still count as nearby (pure). */
import { greatCircleDeg, type LngLat } from "./playback-follow";

/** A place at most this many degrees of the globe from the centre, about 69 miles, is nearby. */
export const NEAR_DEG = 1;

export const isFar = (from: LngLat, to: LngLat): boolean => greatCircleDeg(from, to) > NEAR_DEG;
