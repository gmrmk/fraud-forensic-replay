/**
 * The right-click menu from the plates under the Timeline's track, through the layer: a single mark and a
 * member of an unfolded pile open the menu on their own record (door "plate", the plate's button as the
 * opener) and open no window; the pile's own plate does nothing. The menu's store is read, not the menu:
 * the component that draws it is mounted by the page and has its own tests.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { NotesLayer } from "./NotesLayer";
import { lookupFromContext, type RecordLookup } from "./record-lookup";
import type { Entity } from "../../lib/entity";
import { makeProjector } from "../../lib/timeline-projector";
import { usePivotStore } from "../../store/pivot";
import { useNotesStore } from "../../store/notes";
import { usePlayhead } from "../../store/playhead";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";
import { useClockForm } from "../../store/clock-form";
import { makeNode } from "../../lib/notes/test-fixtures";
import { CONTEXT, NOTE_TIME, RECORD, SCENARIO } from "./test-support";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { useSchema } from "../../store/schema";
import type { RecordNode } from "../../lib/marks/types";

const MIN = NOTE_TIME - 6_003_600;
const MAX = MIN + 10_000_000;
const project = makeProjector(MIN, MAX);
const TRACK = 1244;
const REF = (n: number) => ({ kind: "stop", id: `rec-${n}` });
const entity = (n: number, dt: number, label: string): Entity => ({
  ...RECORD,
  id: `rec-${n}`,
  timestamp: NOTE_TIME + dt,
  displayMetadata: { ...RECORD.displayMetadata, primaryLabel: label },
});
// Three records 70 s apart touch on a 1244 px track (they pile); a fourth, far away, stands alone.
const E1 = entity(1, 0, "Corner Store");
const E2 = entity(2, 70_000, "Second Shop");
const E3 = entity(3, 140_000, "Third Shop");
const FAR = entity(4, 3_000_000, "Far Depot");
const lookupAll = lookupFromContext({ ...CONTEXT, entities: [E1, E2, E3, FAR] });
const lookupOne = lookupFromContext({ ...CONTEXT, entities: [E1] });
const PILED: RecordNode[] = [
  makeNode({ record: REF(1), disposition: "pass" }),
  makeNode({ record: REF(2), disposition: "fail" }),
  makeNode({ record: REF(3), disposition: "wait", pinned: true }),
];

function setup(nodes: RecordNode[]) {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  usePlayhead.setState({ playhead: NOTE_TIME + 1000, minTime: MIN, maxTime: MAX, windowMin: MIN, windowMax: MAX, isPlaying: false });
  useSelection.setState({ selected: null });
  useLayers.setState({ showAuths: true, showLogins: true, showPlaces: false, hiddenKinds: [], hiddenValues: {}, yoursOn: false });
  useSchema.setState({ nodes: [] });
  useClockForm.setState({ h24: false });
  useNotesStore.setState({ scenario: SCENARIO, notes: [], customCategories: [], error: null });
  useMarksStore.setState({ scenario: SCENARIO, nodes, paths: [] });
  useTagMenu.setState({ req: null, seq: 0 });
}
const draw = (lookup: RecordLookup) => render(<NotesLayer project={project} lookup={lookup} trackPx={TRACK} />);
const pileButton = () => document.querySelector("[data-mark-pile]") as HTMLElement;
const marks = () => Array.from(document.querySelectorAll("button[data-mark]")) as HTMLElement[];
const markOf = (key: string) => marks().find((b) => b.getAttribute("data-mark") === key) as HTMLElement;
/** A cancelable right-click, as the browser sends it (and as the menu key does), with its position. */
const rightClick = (el: HTMLElement): MouseEvent => {
  // happy-dom reports tabIndex -1 for a bare button (a browser says 0): the fixture says it in the markup.
  el.setAttribute("tabindex", "0");
  const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 321, clientY: 44 });
  el.dispatchEvent(ev);
  return ev;
};

describe("a right-click on a single mark under the track", () => {
  beforeEach(() => setup([PILED[0]]));

  it("opens the menu on that record: door plate, the pointer's place, the mark's button as the opener, the page's own menu prevented", () => {
    draw(lookupOne);
    const b = markOf("stop:rec-1");
    const ev = rightClick(b);
    const req = useTagMenu.getState().req;
    expect(req).not.toBeNull();
    expect(req?.records).toEqual([REF(1)]);
    expect(req?.door).toBe("plate");
    expect(req?.at).toEqual({ x: 321, y: 44 });
    expect(req?.rect).toBeNull();
    expect(req?.opener).toBe(b);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("opens no window and moves neither the playhead, the selection nor playback", () => {
    draw(lookupOne);
    rightClick(markOf("stop:rec-1"));
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(usePlayhead.getState().playhead).toBe(NOTE_TIME + 1000);
    expect(usePlayhead.getState().isPlaying).toBe(false);
    expect(useSelection.getState().selected).toBeNull();
  });

  it("a press still opens the record's window, and a right press does not scrub the track under it", () => {
    let down = 0;
    const { container } = render(
      <div onMouseDown={() => (down += 1)}>
        <NotesLayer project={project} lookup={lookupOne} trackPx={TRACK} />
      </div>,
    );
    fireEvent.mouseDown(markOf("stop:rec-1"), { button: 2 });
    expect(down).toBe(0);
    expect(container.querySelector("[data-mark]")).not.toBeNull();
    fireEvent.click(markOf("stop:rec-1"));
    expect(usePivotStore.getState().windows).toHaveLength(1);
  });
});

describe("a right-click on a pile under the track", () => {
  beforeEach(() => setup(PILED));

  it("on the pile's plate opens the menu on the pile's records: the plate as the opener, no window, still folded", () => {
    draw(lookupAll);
    const ev = rightClick(pileButton());
    const req = useTagMenu.getState().req;
    // In the column's order: the pinned one first.
    expect(req?.records).toEqual([REF(3), REF(1), REF(2)]);
    expect(req?.door).toBe("plate");
    expect(req?.opener).toBe(pileButton());
    expect(ev.defaultPrevented).toBe(true);
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(pileButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("on the pile's plate while it is unfolded opens it too, and leaves the pile unfolded", () => {
    draw(lookupAll);
    fireEvent.click(pileButton());
    rightClick(pileButton());
    expect(useTagMenu.getState().req?.records).toHaveLength(3);
    expect(pileButton().getAttribute("aria-expanded")).toBe("true");
  });

  it("on a member's plate in the unfolded column opens the menu on that member's record, and the column stays unfolded", () => {
    draw(lookupAll);
    fireEvent.click(pileButton());
    const b = markOf("stop:rec-2");
    const ev = rightClick(b);
    const req = useTagMenu.getState().req;
    expect(req?.records).toEqual([REF(2)]);
    expect(req?.door).toBe("plate");
    expect(req?.opener).toBe(b);
    expect(req?.at).toEqual({ x: 321, y: 44 });
    expect(ev.defaultPrevented).toBe(true);
    expect(pileButton().getAttribute("aria-expanded")).toBe("true");
    expect(marks()).toHaveLength(3);
    expect(usePivotStore.getState().windows).toHaveLength(0);
    expect(useSelection.getState().selected).toBeNull();
  });

  it("each member opens the menu on its own record", () => {
    draw(lookupAll);
    fireEvent.click(pileButton());
    for (const n of [1, 2, 3]) {
      rightClick(markOf(`stop:rec-${n}`));
      expect(useTagMenu.getState().req?.records).toEqual([REF(n)]);
    }
  });
});
