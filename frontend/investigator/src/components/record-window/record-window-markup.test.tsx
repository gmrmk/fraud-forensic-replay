/**
 * The record's window draws the reason list and the three buttons without `menuItems`. Somebody else builds on that
 * markup, so it is pinned here element for element: the menu's own forms must not move it.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { CategoryList } from "./CategoryList";
import { DispositionButtons } from "./DispositionButtons";
import { SCENARIO } from "../notes/test-support";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import { useMarksStore } from "../../store/marks";

/** Every element with its attributes, without the classes' text and the generated ids. */
const drawn = (root: HTMLElement): string =>
  Array.from(root.querySelectorAll("*"))
    .map((e) => {
      const attrs = Array.from(e.attributes)
        .filter((a) => !["class", "style", "d", "data-tip", "id", "aria-controls", "aria-labelledby"].includes(a.name))
        .map((a) => `${a.name}=${a.value}`);
      return [e.tagName.toLowerCase(), ...attrs].join(" ");
    })
    .join("\n");

beforeEach(async () => {
  resetNotesTransport();
  useMarksStore.getState().clear();
  startNotesTransport(true);
  await useMarksStore.getState().load(SCENARIO);
});
afterEach(cleanup);

describe("without menuItems", () => {
  it("draws the three buttons as before", () => {
    const { container } = render(<DispositionButtons value="fail" busy={false} onPress={() => {}} />);
    expect(drawn(container)).toMatchInlineSnapshot(`
      "div role=group aria-label=Your mark aria-description=Your own mark on this record, which the app never sets.
      button type=button aria-pressed=false data-disposition=pass aria-description=Mark this record Pass.
      svg aria-hidden=true data-glyph=check viewBox=0 0 12 12 width=12 height=12 focusable=false
      path stroke-width=1.5 fill=none stroke=currentColor stroke-linecap=butt
      span
      button type=button aria-pressed=true data-disposition=fail aria-description=Your mark is Fail; press again to clear it.
      svg aria-hidden=true data-glyph=cross viewBox=0 0 12 12 width=12 height=12 focusable=false
      path stroke-width=1.5 fill=none stroke=currentColor stroke-linecap=butt
      span
      button type=button aria-pressed=false data-disposition=wait aria-description=Mark this record Waiting.
      svg aria-hidden=true data-glyph=hourglass viewBox=0 0 12 12 width=12 height=12 focusable=false
      path fill=currentColor
      span"
    `);
  });

  it("draws the folded reason line and the unfolded list as before", () => {
    const { container } = render(<CategoryList record={{ kind: "stop", id: "rec-1" }} value={null} />);
    expect(drawn(container)).toMatchInlineSnapshot(`
      "div
      div
      span
      button type=button aria-expanded=false aria-description=The reason of your FAIL mark.
      span
      svg aria-hidden=true viewBox=0 0 12 12
      path fill=none stroke=currentColor stroke-width=1.4"
    `);
    fireEvent.click(container.querySelector("button") as HTMLElement);
    expect(drawn(container)).toMatchInlineSnapshot(`
      "div
      div
      span
      button type=button aria-description=The reason of your FAIL mark. aria-expanded=true
      span
      svg aria-hidden=true viewBox=0 0 12 12
      path fill=none stroke=currentColor stroke-width=1.4
      ul aria-label=Reason
      li
      button type=button aria-description=Type a reason of your own.
      svg aria-hidden=true viewBox=0 0 12 12
      path stroke=currentColor stroke-width=1.4
      span"
    `);
  });
});
