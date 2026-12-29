/**
 * Where the list of the investigator's work may begin and end. At rest no line of text, circle or button is cut at
 * an edge: what the edge would cut is hidden whole, and the line under the list says that more follows.
 */
interface Span {
  top: number;
  bottom: number;
  /** The shade of the selected block with its first line: whole or not at all at the lower edge only. */
  shade?: true;
}

/** How far the edge has to rise from `bottom` so that it crosses none of the parts; 0 when it crosses none. */
export function restCut(parts: readonly Span[], bottom: number): number {
  let end = bottom;
  // From the lowest part upwards: a part that the raised edge now crosses comes later in this order.
  for (const p of [...parts].sort((a, b) => b.top - a.top)) if (p.top < end && p.bottom > end + 1) end = p.top - 1;
  return bottom - end;
}

/** How much of the list to hide at each edge so that neither crosses a part. */
export function restCuts(parts: readonly Span[], box: Span): { head: number; foot: number } {
  // The upper edge is the lower one upside down.
  const flipped = parts.filter((p) => !p.shade).map((p) => ({ top: -p.bottom, bottom: -p.top }));
  return { head: restCut(flipped, -box.top), foot: restCut(parts, box.bottom) };
}

/** The boxes that must stay whole: every line of text, every circle and square, and every button. */
export function partsOf(list: HTMLElement): Span[] {
  const parts: Span[] = Array.from(list.querySelectorAll("[data-stop-disc], [data-square], [data-write], svg"), (el) => el.getBoundingClientRect());
  const walk = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    range.selectNodeContents(node);
    parts.push(...Array.from(range.getClientRects()));
  }
  // The selected block is shaded: a cut above its first line would leave an empty shaded band at the edge.
  for (const block of list.querySelectorAll("[data-on]")) {
    const first = block.querySelector("[data-head]")?.firstElementChild;
    if (first) parts.push({ top: block.getBoundingClientRect().top, bottom: first.getBoundingClientRect().bottom, shade: true });
  }
  return parts;
}
