/**
 * Houston-frozen day-bucket key.
 *
 * Houston is the canonical timezone (all seed data is in -05:00 CDT),
 * so "today" must mean the America/Chicago calendar day, not the runner's local
 * day. `houstonDayKey` collapses a Unix-ms instant to its America/Chicago
 * calendar date as a "YYYY-MM-DD" string.
 *
 * It derives the date through `Intl.DateTimeFormat` with an EXPLICIT
 * `timeZone: "America/Chicago"`, so the result is independent of the runner's
 * timezone by construction - and DST-correct without any offset reconstruction
 * (Intl resolves CST vs CDT for the instant).
 */
/** The app's one time zone: every pack is replayed in Houston time. Files added later import this
 *  instead of writing the zone again. */
export const HOU_TZ = "America/Chicago";

const dayKeyFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: HOU_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The America/Chicago calendar date of `ms`, as "YYYY-MM-DD". */
export function houstonDayKey(ms: number): string {
  const parts = dayKeyFormatter.formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** An ISO 8601 datetime that names its zone (Z or ±hh:mm); seconds and fractions optional. A
 *  zone-less time is left alone: reading it as the runner's local time would be a guess. */
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });

/** A stored day that has no time, as "Feb 11, 2024"; any other string, or an impossible day, comes back unchanged. */
export function dayWords(value: string): string {
  const ms = ISO_DAY.test(value) ? Date.parse(value) : NaN;
  return Number.isNaN(ms) ? value : dayFormatter.format(ms);
}

/** Whether a stored value is a time with its zone, and one that exists. */
export function isMoment(value: string): boolean {
  return ISO_DATETIME.test(value) && !Number.isNaN(Date.parse(value));
}
