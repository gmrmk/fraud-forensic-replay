// How the app writes a word that the data or the code holds in capitals, in title case or in a short
// form. Pure text in, text out.

/** An abbreviation keeps its capitals. */
const KEEP = new Set(["ML", "ATM", "ATO", "POS", "IP", "MCC", "STIP", "3DS", "CVV", "USD", "PIN"]);

/** A word typed in capitals, as a sentence writes it: "FRAUD" is "Fraud", "KEY TAKEOVER" is "Key takeover".
 *  Text that is not all capitals comes back as it is. */
export function plainCase(words: string): string {
  if (words !== words.toUpperCase()) return words;
  return words
    .split(" ")
    .map((w, i) => (KEEP.has(w) ? w : i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join(" ");
}

/** A field of a row as the app says it: a decision's answer, held in capitals, is a word, and any other field stays. */
export const saidField = (key: string, value: unknown, decision?: { outcome: string; status: string }): unknown =>
  typeof value === "string" && decision && (key === decision.outcome || key === decision.status) ? plainCase(value) : value;

/** PASS, FAIL and WAITING inside a sentence, as the app writes a person's marks: "Pass", "Fail", "Waiting". */
export const plainMarks = (line: string): string => line.replace(/\b(?:PASS|FAIL|WAITING)\b/g, (mark) => plainCase(mark));

/** A label in title case, as a sentence writes it: "From Country" is "From country", "POS Entry" is
 *  "POS entry". A word with a capital past its first letter, or a digit, is a name and stays. */
export function sentenceLabel(label: string): string {
  return label
    .split(" ")
    .map((w, i) => (i > 0 && /^[A-Z][a-z]+(?:-[a-z]+)*$/.test(w) ? w.toLowerCase() : i === 0 && /^[a-z]+$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** A line of parts without the one that is said beside it: "key-1, net-102" without "key-1" is "net-102". */
export const withoutPart = (line: string, part: string): string => `, ${line}, `.replace(`, ${part}, `, ", ").slice(2, -2);

const SMALL = new Set(["and", "or", "of", "to", "in", "within"]);

/** A heading, with a capital on each word but the small ones inside it: "At this merchant" is "At This Merchant",
 *  "Key or seat" is "Key or Seat". */
export const titleLabel = (label: string): string =>
  label
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");

const INITIALS = new Set(["stip", "ach", "cnp", "pos", "atm"]);
const SHORT_SPAN = /^(\d+)h (\d+)m$/;

/** Lower-case letters alone, joined by underscores or a plus: a code of the data, not a name or an id. */
const CODE = /^[a-z]+(?:[_+][a-z]+)+$/;

/** A code written as words: "velocity_rule" is "velocity rule" and "password+otp" is
 *  "password and one-time code". Any other text comes back as it is. */
export function codeWords(value: string): string {
  if (!CODE.test(value)) return value;
  return value
    .split("+")
    .map((part) => part.split("_").map((w) => (w === "otp" ? "one-time code" : w)).join(" "))
    .join(" and ");
}

/** A value as a sentence writes it. A code, or a phrase of plain lower-case words, takes a capital
 *  ("chip_fallback_swipe" is "Chip fallback swipe", "cnp_key" is "CNP key"); a value with a capital, a
 *  digit or another mark in it is a name or an id and stays. A short span is written in full. */
export function sentenceValue(value: string): string {
  const span = SHORT_SPAN.exec(value);
  if (span) return `${span[1]} h ${span[2]} min`;
  const words = codeWords(value);
  if (!/^[a-z]+(?: (?:one-time|[a-z]+))*$/.test(words)) return value;
  const said = words.split(" ").map((w) => (INITIALS.has(w) ? w.toUpperCase() : w)).join(" ");
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** A record's line of parts in words: a stored code loses its underscores ("challenge_passed" is "Challenge
 *  passed"). An id holds a digit after its underscore and stays. */
export const plainLine = (line: string): string =>
  line
    .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (code) => code.replaceAll("_", " "))
    .split(", ")
    .map(sentenceValue)
    .join(", ");
