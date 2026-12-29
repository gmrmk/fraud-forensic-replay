/**
 * The right-click door on the Timeline's nodes (PLAN-tag-menu C2.1): a context menu event on a node
 * opens the tag menu's request for that record with the node as its opener, and does nothing else: the
 * page's own menu is prevented, nothing is selected, the playhead and playback stay as they were. The
 * record a node opens is canonical (a fraud transaction opens as an auth one) and is found by the real
 * lookup over the same lists, one case for each kind the track draws.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { Timeline } from "../Timeline";
import { lookupFromContext } from "../notes/record-lookup";
import { recordKey } from "../../lib/marks/types";
import { DOOR_CASES, STOP_NODE, listsOf } from "../../lib/tag-menu/test-support";
import { useNavigation } from "../../store/navigation";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";

const MS0 = Date.parse("2026-05-12T00:00:00-05:00");
const MS1 = Date.parse("2026-06-01T00:00:00-05:00");

const show = (c: (typeof DOOR_CASES)[number]) => render(<Timeline {...listsOf(c)} />);
const nodeIn = (container: HTMLElement) => container.querySelector('button[aria-label^="Jump to"]') as HTMLElement;

beforeEach(() => {
  usePlayhead.setState({ playhead: MS0, minTime: MS0, maxTime: MS1, windowMin: MS0, windowMax: MS1, isPlaying: false });
  useSchema.setState({ nodes: [STOP_NODE] });
  useSelection.setState({ selected: null });
  useNavigation.setState({ panTarget: null, zoomTarget: null, pulseEntityId: null, pulseToken: 0 });
  useTagMenu.setState({ req: null, seq: 0 });
});

describe("a Timeline node's right-click door", () => {
  for (const c of DOOR_CASES) {
    it(`opens the request for ${c.name}, prevented, with the node as its opener and its box`, () => {
      const { container } = show(c);
      const node = nodeIn(container);
      expect(node).not.toBeNull();
      expect(node.getAttribute("data-tag-key")).toBe(recordKey({ kind: c.kind, id: c.id }));
      // happy-dom reports tabIndex -1 for a bare button (a browser says 0): the fixture says it in the markup.
      node.setAttribute("tabindex", "0");
      // fireEvent answers false when the event was default-prevented.
      expect(fireEvent.contextMenu(node, { clientX: 300, clientY: 200 })).toBe(false);
      const req = useTagMenu.getState().req;
      expect(req).not.toBeNull();
      expect(req?.records).toEqual([{ kind: c.kind, id: c.id }]);
      expect(req?.door).toBe("tick");
      expect(req?.opener).toBe(node);
      expect(req?.rect).not.toBeNull();
      expect(req?.at).toEqual({ x: 300, y: 200 });
      // The record the door opens is found by the real lookup over the same lists.
      const l = listsOf(c);
      const lookup = lookupFromContext({
        transactions: l.transactions,
        logins: l.logins,
        places: [],
        accountEvents: l.accountEvents,
        transfers: l.transfers,
        entities: l.genericEntities,
      });
      expect(lookup(req!.records[0])).not.toBeNull();
    });
  }

  it("selects nothing, seeks nothing and does not pause or start playback", () => {
    const { container } = show(DOOR_CASES[0]);
    fireEvent.contextMenu(nodeIn(container));
    expect(useSelection.getState().selected).toBeNull();
    expect(usePlayhead.getState().playhead).toBe(MS0);
    expect(usePlayhead.getState().isPlaying).toBe(false);
    expect(useNavigation.getState().pulseEntityId).toBeNull();
  });

  it("a right press on a node leaves the playhead and the playback as they were", () => {
    usePlayhead.setState({ isPlaying: true });
    const { container } = show(DOOR_CASES[0]);
    fireEvent.mouseDown(nodeIn(container), { button: 2 });
    expect(usePlayhead.getState().playhead).toBe(MS0);
    expect(usePlayhead.getState().isPlaying).toBe(true);
  });

  it("a left click still navigates to the record, and opens no menu", () => {
    const { container } = show(DOOR_CASES[0]);
    fireEvent.click(nodeIn(container));
    expect(useSelection.getState().selected).toMatchObject({ kind: "auth", tx: { id: "t-1" } });
    expect(useTagMenu.getState().req).toBeNull();
  });
});

describe("the times between a burst's events", () => {
  const at = (minutes: number) => new Date(MS0 + 86_400_000 + minutes * 60_000).toISOString();
  const login = { id: "lg", account_id: "a", timestamp: at(0), ip_lat: 1, ip_lng: 1, device_fp: "Browser-1", device_trust: "new", outcome: "success", ip_type: "mobile", session_id: "s1", is_fraud: 1 };
  const event = { id: "ev", account_id: "a", timestamp: at(7), kind: "payee_add", field: null, old_value: null, new_value: null, payee_id: "p", session_id: "s1", is_fraud: 1 };
  const wire = { id: "tr", account_id: "a", timestamp: at(16), amount: 9, rail: "wire", status: "sent", payee_id: "p", session_id: "s1", is_fraud: 1 };

  it("are in the tooltip of the burst's first dot, and written nowhere on the track", () => {
    const { container } = render(<Timeline transactions={[]} logins={[login] as never} accountEvents={[event] as never} transfers={[wire] as never} />);
    const track = container.querySelector('[role="slider"]') as HTMLElement;
    const first = track.querySelector('[data-tag-key$="lg"]') as HTMLElement;
    expect(first.getAttribute("data-tip")?.split("\n")).toContain("Gaps that follow: +7m, +9m");
    expect(first.getAttribute("data-tip-note")).toBe("Gaps that follow: +7m, +9m");
    expect(track.querySelectorAll("[data-tip-note]")).toHaveLength(1);
    expect(track.textContent).not.toContain("+7m");
  });
});
