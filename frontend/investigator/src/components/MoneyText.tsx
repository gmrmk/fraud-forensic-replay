import { refusedParts } from "../lib/declined";

/** A line of text that holds a record's amount. When the record was refused no money moved, so the
 *  amount is struck through. A declined swipe adds the word; a blocked transfer gets no word of its
 *  own, because its status is printed beside it. A word the text holds already is not repeated. */
export function MoneyText({ text, row }: { text: string; row: object }) {
  const p = refusedParts(text, row);
  if (!p) return <>{text}</>;
  return (
    <>
      {p.head}
      <s className="text-muted">{p.amount}</s>
      {(p.said || p.word === "declined") && <span className="text-muted font-normal"> {p.word}</span>}
      {p.rest}
    </>
  );
}
