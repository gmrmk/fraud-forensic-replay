/**
 * The rows of the menu's second view, the records at one place: one row for every record it is given, in order, in
 * a box that scrolls and holds no cap, and what a press calls. The keys, the focus and the closing are the menu's
 * (TagMenu.list.test.tsx).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Decision } from "../../lib/decisions";
import { useDecisionData } from "../../store/decision-data";
import { usePlayhead } from "../../store/playhead";
import { RecordList } from "./RecordList";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD } from "../notes/test-support";
import { moment } from "../../lib/time-words";
import type { ScenarioNode } from "../../lib/scenarios";
import { LIST_NAME, LIST_ROW_TIP, timeLine } from "../../lib/tooltip-words/tag-menu";
import { useClockForm } from "../../store/clock-form";
import { useSchema } from "../../store/schema";

const STOP_NODE = { kind: "stop", label: "Stop", palette: "accent", source: "stops" } as ScenarioNode;
const entity = (id: string, name: string, timestamp: number) => ({ ...RECORD, id, timestamp, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: name } });
const CTX = {
  ...CONTEXT,
  entities: [entity("r-1", "Corner Store", NOTE_TIME), entity("r-2", "Depot", NOTE_TIME + 60_000), entity("r-0", "Yard", 0)],
};
const lookup = lookupFromContext(CTX);
const R1 = { kind: "stop", id: "r-1" };
const R2 = { kind: "stop", id: "r-2" };
const R0 = { kind: "stop", id: "r-0" };

function mount(records = [R1, R2, R0]) {
  const onPick = vi.fn();
  render(<RecordList records={records} lookup={lookup} onPick={onPick} />);
  return { onPick };
}
const list = () => screen.getByRole("group", { name: LIST_NAME });
const rows = () => within(list()).getAllByRole("menuitem");

beforeEach(() => {
  useSchema.setState({ nodes: [STOP_NODE] });
  useClockForm.setState({ h24: false });
  useDecisionData.setState({ all: [] });
});
afterEach(cleanup);

describe("RecordList", () => {
  it("is a group named for the list, with one menuitem for every record in the order given", () => {
    mount([R2, R0, R1]);
    expect(rows().map((r) => r.textContent)).toEqual([`Depot${moment(NOTE_TIME + 60_000)}`, "Yard", `Corner Store${moment(NOTE_TIME)}`]);
  });

  it("prints line one as the long name (10 px, whole: a long one goes on in a second line) and line two as the time (9 px, muted)", () => {
    mount([R1]);
    const [one, two] = Array.from(rows()[0].children) as HTMLElement[];
    expect(one.textContent).toBe("Corner Store");
    expect(one.className).toContain("text-[10px]");
    expect(one.className).not.toMatch(/truncate|line-clamp|whitespace-nowrap/);
    expect(one.className).toContain("[overflow-wrap:anywhere]");
    expect(two.textContent).toBe(moment(NOTE_TIME));
    expect(two.className).toContain("text-[9px]");
    expect(two.className).toContain("text-muted");
  });

  it("follows the clock's form, and prints no second line for a record with no time", () => {
    useClockForm.setState({ h24: true });
    mount([R1, R0]);
    const [timed, untimed] = rows();
    expect(timed.children[1].textContent).toBe(moment(NOTE_TIME, "24h"));
    expect(untimed.children).toHaveLength(1);
    expect(untimed.textContent).toBe("Yard");
  });

  it("prints the date once when every row has it, and then only the hour on each row", () => {
    mount([R1, R2]);
    const [day] = moment(NOTE_TIME).split(" at ");
    expect(list().textContent!.split(day)).toHaveLength(2);
    expect(rows().map((r) => r.children[1].textContent)).toEqual([moment(NOTE_TIME), moment(NOTE_TIME + 60_000)].map((t) => t.split(" at ")[1]));
    expect(rows()[0].getAttribute("data-tip")).toContain(timeLine(moment(NOTE_TIME)));
  });

  it("holds that date over a long list, and no row scrolls up under it", () => {
    mount([R1, R2]);
    const [day] = moment(NOTE_TIME).split(" at ");
    const head = list().firstElementChild!;
    expect(head.textContent).toBe(day);
    expect(head.className).toContain("sticky top-0");
    expect(rows()[0].className).toContain("scroll-mt-6");
  });

  it("gives each row the tooltip: what it is and does, its kind and name, then its time", () => {
    mount([R1, R0]);
    const [timed, untimed] = rows();
    expect(timed.getAttribute("data-tip")).toBe([LIST_ROW_TIP, "Stop: Corner Store", timeLine(moment(NOTE_TIME))].join("\n"));
    expect(untimed.getAttribute("data-tip")).toBe([LIST_ROW_TIP, "Stop: Yard"].join("\n"));
  });

  it("has rows at least 30 px high with no rounding, and a box that scrolls past 176 px", () => {
    mount();
    for (const r of rows()) {
      expect(r.className.split(" ")).toContain("min-h-[30px]");
      expect(r.className).not.toMatch(/\brounded/);
      expect(r.tagName).toBe("BUTTON");
    }
    expect(list().className).toContain("max-h-[176px]");
    expect(list().className).toContain("overflow-y-auto");
  });

  it("holds every record it is given, with no cap", () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ kind: "stop", id: `m-${i}` }));
    const big = lookupFromContext({ ...CONTEXT, entities: many.map((r, i) => entity(r.id, `Stop number ${i}`, NOTE_TIME + i)) });
    render(<RecordList records={many} lookup={big} onPick={vi.fn()} />);
    expect(rows()).toHaveLength(300);
  });

  it("calls onPick with that row's record on a press", () => {
    const { onPick } = mount();
    fireEvent.click(rows()[1]);
    expect(onPick).toHaveBeenLastCalledWith(R2);
    fireEvent.click(rows()[2]);
    expect(onPick).toHaveBeenLastCalledWith(R0);
  });

  it("holds no text field and no row without a tooltip", () => {
    mount();
    expect(list().querySelector("input, textarea")).toBeNull();
    for (const r of rows()) expect(r.getAttribute("data-tip") ?? "").not.toBe("");
  });

  it("puts the red dot before the name of a record that is held against, once it is reached, and says so", () => {
    useDecisionData.setState({ all: [{ id: "d", triggerEntityIds: ["r-2"] } as unknown as Decision] });
    usePlayhead.setState({ playhead: NOTE_TIME });
    mount([R1, R2]);
    expect(list().querySelector("[data-held]")).toBeNull();
    act(() => usePlayhead.setState({ playhead: NOTE_TIME + 60_000 }));
    const [plain, held] = rows();
    expect(plain.querySelector("[data-held]")).toBeNull();
    const dot = held.querySelector("[data-held]")!;
    expect(dot).toBe(held.children[0].firstChild);
    expect(held).toHaveAccessibleName(/^in red Depot/);
    // The dot adds no word to what is read on screen.
    expect(held.children[0].textContent).toBe("Depot");
    expect(held.getAttribute("data-tip")).not.toContain("red");
  });

  it("says nothing about a menu where a press goes to the record", () => {
    render(<RecordList records={[R1]} lookup={lookup} onPick={vi.fn()} goes />);
    expect(rows()[0].getAttribute("data-tip")).toBe(["Stop: Corner Store", timeLine(moment(NOTE_TIME))].join("\n"));
  });
});
