// Which rows moved no money, and how a text that holds such a row's amount says so. This is the one
// file that knows the two fields that tell it: a swipe's response code and a transfer's status.

/** True when the row carries an authorisation response code that is not "00" (approved). A row with
 *  no code counts as approved. The customer app reads it the same way (its lib/derive.ts). */
export function isDeclined(row: { auth_response_code?: unknown }): boolean {
  const code = row.auth_response_code;
  return typeof code === "string" && code !== "" && code !== "00";
}

/** True when no money moved: a declined swipe, or a transfer the bank blocked. */
export function isRefused(row: { auth_response_code?: unknown; status?: unknown }): boolean {
  return isDeclined(row) || row.status === "blocked";
}

const AMOUNT = /\$\d[\d,]*\.\d{2}/;

/** A refused row's text cut at its first dollar amount, with the word for the refusal and whether
 *  the text says it straight after the amount already (`rest` then starts past the word). Null when
 *  there is nothing to mark. */
export function refusedParts(text: string, row: { auth_response_code?: unknown; status?: unknown }) {
  if (!isRefused(row)) return null;
  const found = AMOUNT.exec(text);
  if (!found) return null;
  const word = isDeclined(row) ? "declined" : "blocked";
  const after = text.slice(found.index + found[0].length);
  const said = after === ` ${word}` || after.startsWith(` ${word} `);
  return { head: text.slice(0, found.index), amount: found[0], word, said, rest: said ? after.slice(word.length + 1) : after };
}

/** The text with the word straight after the amount, for the places that cannot strike it through. */
export function refusedText(text: string, row: { auth_response_code?: unknown; status?: unknown }): string {
  const p = refusedParts(text, row);
  return !p || p.said ? text : `${p.head}${p.amount} ${p.word}${p.rest}`;
}
