/**
 * Helpers of the Your marks block (window N1): a kind's label from the manifest, the row's name, the
 * parts of its second line, and the row's classes, which the list of notes below it takes too. A `.ts` file, so the `.tsx` block beside it exports components only.
 *
 * `kindLabelOf` is a twin of the one the record window's own helpers hold
 * (`record-window.ts`, a second builder's file): two builders, no shared file, so each keeps its copy.
 *
 * What this file does not do: it reads no store and resolves no record (the lookup does, in
 * `useYourMarks`), and it prints no word of its own beyond joining parts.
 */
import { DISPOSITION_WORD } from "../../lib/marks/words";
import { plainCase } from "../../lib/plain-case";
import type { YourMark } from "../../lib/marks/select";
import { canonicalKind } from "../../lib/marks/types";
import type { ScenarioNode } from "../../lib/scenarios";
import { PINNED, noteCount } from "../../lib/tooltip-words/your-marks";

/** One row of the Notes menu's two lists: two lines, no frame, a faint fill under the pointer and on the
 *  row whose window is open. */
export const MENU_ROW =
  "flex h-[30px] w-full flex-col justify-center px-1.5 text-left hover:bg-text/10 aria-[current]:bg-text/10 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";

/** The kind's label as the manifest has it, else the kind itself. */
export function kindLabelOf(kind: string, nodes: readonly ScenarioNode[]): string {
  return nodes.find((n) => n.kind === kind)?.label ?? kind;
}

/**
 * The row's name: the record's headline, after `<kind label>: ` for a record that is not a swipe
 * (canonical "auth"): a swipe is what the list is taken to hold. A record that is not in the data has its
 * id in the headline's place, and always its kind, since an id alone says nothing.
 */
export function markName(m: YourMark, nodes: readonly ScenarioNode[]): string {
  const kind = canonicalKind(m.record.kind);
  const headline = m.info?.headline ?? m.record.id;
  return kind === "auth" && m.info ? headline : `${kindLabelOf(kind, nodes)}: ${headline}`;
}

/** The parts of the row's second line that exist: the disposition word, the Fail category, the note count, Pinned. */
export function markParts(m: YourMark): string[] {
  const parts: string[] = [];
  const d = m.node?.disposition ?? "none";
  if (d !== "none") parts.push(plainCase(DISPOSITION_WORD[d]));
  if (m.node?.category) parts.push(m.node.category);
  if (m.notes.length > 0) parts.push(noteCount(m.notes.length));
  if (m.node?.pinned) parts.push(PINNED);
  return parts;
}
