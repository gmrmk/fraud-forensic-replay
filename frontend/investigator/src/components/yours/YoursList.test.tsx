/**
 * The list "Yours" as the left panel shows it: what stands in it and in which order, what a press, a right press, the
 * pointer and the keys do, and when it is drawn again. Layout (the cut at the lower edge, wrapping) needs a browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NarrativeLog } from "../NarrativeLog";
import { lookupFromContext, type RecordLookup } from "../notes/record-lookup";
import { openSavedNote, writeAbout } from "../notes/open-note";
import { bodyOf, doc, makeNode, makeNote, makePath, para, text } from "../../lib/notes/test-fixtures";
import { moment } from "../../lib/time-words";
import type { Note } from "../../lib/notes/types";
import type { ScenarioNode } from "../../lib/scenarios";
import { useMarksStore } from "../../store/marks";
import { useNavigation } from "../../store/navigation";
import { useNotesStore } from "../../store/notes";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";
import { usePathSession } from "../paths/path-session";
import type { Transaction } from "../../types";

vi.mock("../notes/open-note", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../notes/open-note")>()),
  writeAbout: vi.fn(),
  openSavedNote: vi.fn(),
}));
// Counts how often the circles are drawn, to hold that the list stands still while the clock runs.
const drawn = vi.hoisted(() => ({ discs: 0 }));
vi.mock("../paths/StopDisc", async (importOriginal) => {
  const real = await importOriginal<typeof import("../paths/StopDisc")>();
  return {
    StopDisc: (props: Parameters<typeof real.StopDisc>[0]) => {
      drawn.discs += 1;
      return <real.StopDisc {...props} />;
    },
  };
});

const T0 = Date.parse("2026-05-10T13:00:00Z");
const HOUR = 3_600_000;
const at = (h: number) => T0 + h * HOUR;

function tx(id: string, hour: number, merchant: string, lat = 29.76, lng = -95.37): Transaction {
  return {
    id, timestamp: new Date(at(hour)).toISOString(), is_fraud: 0, amount: 10, merchant_name: merchant,
    merchant_country: "US", mcc: "5411", merchant_lat: lat, merchant_lng: lng,
    card_id: "c1", account_id: "a1", category: "grocery", is_card_present: 1,
    balance_after: 0, auth_response_code: "00", pos_entry_mode: "05",
    network_ref_number: "n", terminal_id: "t", acquirer: "acq",
    auth_source: "card_present", risk_score: 100, is_3ds: 0, currency: "USD",
  };
}

/** Six stops at the hours 1 to 6, and a record outside the path at 3.5. */
const LONG_NAME = "Alderlowe Fuel and Go Travel Center, Pump 4, East Frwy ok";
const TXS = [
  tx("t1", 1, LONG_NAME),
  tx("t2", 2, "Brookharp Audio"),
  tx("t3", 3, "Stop Three"),
  tx("t4", 4, "Stop Four", 6.45, 3.47),
  tx("t5", 5, "Stop Five", 6.45, 3.47),
  tx("t6", 6, "Stop Six", 6.45, 3.47),
  tx("out", 3.5, "Outside Shop"),
];
const ref = (id: string) => ({ kind: "auth", id });
const PATH = makePath({ name: "Pump to Lekki", stops: ["t1", "t2", "t3", "t4", "t5", "t6"].map(ref) });
const note = (n: number, o: Partial<Note>): Note => makeNote({ id: `note-${String(n).padStart(32, "0")}`, seq: n, ...o });
const NOTES: Note[] = [
  note(1, { link: ref("t1"), time: at(1), body: bodyOf("The pump every later loss leads back to.") }),
  note(2, {
    link: ref("t4"),
    time: at(4),
    body: doc(
      para(text("First line.")),
      para(text("Second line.")),
      { type: "bullet_list", content: [{ type: "list_item", content: [para(text("one item"))] }] },
    ),
  }),
  note(3, { link: null, time: at(4.5), body: bodyOf("A note of its own.") }),
];
const NODES = [
  makeNode({ record: ref("t2"), disposition: "fail", category: "Card testing" }),
  makeNode({ record: ref("out"), disposition: "pass" }),
];

let lookup: RecordLookup;
const SCHEMA = [{ kind: "auth", label: "Authorization" }] as ScenarioNode[];

function story(txs: Transaction[] = TXS) {
  usePivotData.getState().setPivotData({ transactions: txs, logins: [], accountEvents: [], transfers: [], entities: [] });
  lookup = lookupFromContext({ transactions: txs, logins: [], places: [] });
}
const his = (o: { paths?: ReturnType<typeof makePath>[]; nodes?: typeof NODES; notes?: Note[] } = {}) => {
  useMarksStore.setState({ scenario: "card-fraud", paths: o.paths ?? [PATH], nodes: o.nodes ?? NODES });
  useNotesStore.setState({ scenario: "card-fraud", notes: o.notes ?? NOTES });
};
const clockAt = (hour: number) => usePlayhead.setState({ playhead: at(hour), minTime: at(0), maxTime: at(8), isPlaying: false });

beforeEach(() => {
  story();
  his();
  clockAt(8);
  useSchema.setState({ nodes: SCHEMA });
  useSelection.setState({ selected: null });
  usePathSession.setState({ draft: null, hidden: [], shown: null, pointed: null });
  useTagMenu.setState({ req: null });
  vi.mocked(writeAbout).mockClear();
  vi.mocked(openSavedNote).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: RegExp) => screen.getByRole("button", { name });
const yoursButton = () => screen.getByRole("button", { name: "Yours" });
const openYours = () => fireEvent.click(yoursButton());
const show = () => render(<NarrativeLog lookup={lookup} />);
const panel = () => {
  const r = show();
  openYours();
  return r;
};
const blocks = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-yours-list] li[data-block]")];
const head = (b: HTMLElement) => b.querySelector<HTMLButtonElement>("button[data-head]") as HTMLButtonElement;
const headOf = (c: HTMLElement, i: number) => head(blocks(c)[i]);
const names = (c: HTMLElement) => blocks(c).map((b) => b.querySelector("[data-name]")?.textContent);
const legs = (c: HTMLElement) => blocks(c).map((b) => b.querySelector("[data-leg]")?.textContent ?? null);
const rails = (b: HTMLElement) => [...b.querySelectorAll("[data-rail]")].map((r) => r.getAttribute("data-rail"));

describe("the panel's two lists", () => {
  it("with nothing of his the three sides stand, and before the first event too", () => {
    his({ paths: [], nodes: [], notes: [] });
    const { container } = show();
    const header = container.querySelector("aside > div") as HTMLElement;
    expect(header.textContent).toBe("Activity HistoryPathsYours");
    expect(button(/^Fold the list$/)).toBeTruthy();
    act(() => clockAt(0.5));
    expect(container.querySelector("aside > div")?.textContent).toBe("Activity HistoryPathsYours");
  });

  it("with both it opens on Activity History; Yours shows seven blocks and Activity History brings the rows back", () => {
    his({ nodes: [], notes: [NOTES[2]] });
    const { container } = show();
    const narrative = button(/^Activity History$/);
    expect(narrative.getAttribute("aria-pressed")).toBe("true");
    expect(yoursButton().textContent).toBe("Yours");
    expect(yoursButton().getAttribute("aria-pressed")).toBe("false");
    expect(narrative.getAttribute("data-tip")).toContain("Activity History");
    expect(yoursButton().getAttribute("data-tip")).toContain("Yours");
    const rows = () => container.querySelector("aside > div:nth-child(2)")?.outerHTML;
    const before = rows();
    openYours();
    expect(yoursButton().getAttribute("aria-pressed")).toBe("true");
    expect(blocks(container)).toHaveLength(7);
    expect(screen.queryByText("Outside Shop")).toBeNull();
    fireEvent.click(button(/^Activity History$/));
    expect(rows()).toBe(before);
    expect(button(/^Fold the list$/)).toBeTruthy();
  });

  it("before the first event Activity history stands, and Yours holds his blocks", () => {
    clockAt(0.5);
    const { container } = show();
    expect(button(/^Activity History$/).getAttribute("aria-pressed")).toBe("true");
    openYours();
    expect(blocks(container)).toHaveLength(8);
  });

  it("in a story without rows, one marked record is enough", () => {
    story([]);
    lookup = lookupFromContext({ transactions: TXS, logins: [], places: [] });
    his({ paths: [], nodes: [NODES[1]], notes: [] });
    const { container } = panel();
    expect(names(container)).toEqual(["Outside Shop"]);
    expect(container.querySelector("aside > div")?.textContent).toBe("PathsYours");
    expect(container.querySelector("[data-yours-path]")).toBeNull();
  });

  it("folding and unfolding keeps the chosen side", () => {
    const { container } = panel();
    fireEvent.click(button(/^Fold the list$/));
    expect(blocks(container)).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Yours/ })).toBeNull();
    fireEvent.click(button(/^Open the list$/));
    expect(blocks(container)).toHaveLength(8);
  });
});

describe("the blocks", () => {
  it("stand in the path's order, with the mark outside it and the note without a record at their times", () => {
    const { container } = panel();
    expect(names(container)).toEqual([LONG_NAME, "Brookharp Audio", "Stop Three", "Outside Shop", "Stop Four", undefined, "Stop Five", "Stop Six"]);
    expect(container.querySelector("[data-yours-path]")?.textContent).toBe("Pump to Lekki");
  });

  it("a path that goes back in time keeps its order and its leg says earlier", () => {
    his({ paths: [makePath({ stops: ["t3", "t1"].map(ref) })], nodes: [], notes: [] });
    const { container } = panel();
    expect(names(container)).toEqual(["Stop Three", LONG_NAME]);
    expect(legs(container)).toEqual(["2 h earlier", null]);
  });

  it("show the number, the name, the time, the decision's word and his words", () => {
    const { container } = panel();
    const [one, two, , , four] = blocks(container);
    expect(one.querySelector("[data-stop-disc]")?.textContent).toBe("1");
    expect(one.querySelector("[data-name]")?.textContent).toBe(LONG_NAME);
    expect(one.querySelector("[data-time]")?.textContent).toBe(moment(at(1), "12h"));
    expect(one.querySelector("[data-word]")).toBeNull();
    expect(one.querySelector("[data-note]")?.textContent).toBe("The pump every later loss leads back to.");
    expect(two.querySelector("[data-word]")?.textContent).toBe("Fail, Card testing");
    expect(two.querySelector("[data-word]")?.className).toContain("--alarm-on-panel");
    expect(four.querySelectorAll("[data-note] p")).toHaveLength(2);
    expect(four.querySelector("[data-note] ul li")?.textContent).toBe("one item");
    expect(blocks(container)[3].querySelector("[data-word]")?.className).toContain("--verdict-pass-on-panel");
    // Under the pointer a block is tinted with the colour of its circle or its square.
    expect([one, two, blocks(container)[3], blocks(container)[5]].map((b) => b.querySelector("[data-yours-block]")?.getAttribute("style"))).toMatchInlineSnapshot(`
      [
        "--tint: var(--note-r1);",
        "--tint: rgb(var(--alarm-rgb));",
        "--tint: rgb(var(--verdict-pass-rgb));",
        "--tint: var(--note-r1);",
      ]
    `);
    // A mark outside the path has a small circle without a number.
    expect(blocks(container)[3].querySelector('[data-stop-disc="small"]')?.textContent).toBe("");
  });

  it("a note without a record has its time for a name and a square of its own colour, and a press opens it", () => {
    const { container } = panel();
    const free = blocks(container)[5];
    expect(free.querySelector("[data-stop-disc]")).toBeNull();
    expect(free.querySelector("[data-square]")).not.toBeNull();
    expect(head(free).textContent).toBe(moment(at(4.5), "12h"));
    fireEvent.click(head(free));
    expect(openSavedNote).toHaveBeenLastCalledWith(NOTES[2], lookup);
    fireEvent.click(within(free).getByText("A note of its own."));
    expect(openSavedNote).toHaveBeenCalledTimes(2);
  });

  it("two notes without a record at one time are two blocks, so each can be opened", () => {
    his({ paths: [], nodes: [], notes: [NOTES[2], note(4, { time: at(4.5), link: null })] });
    const { container } = panel();
    expect(blocks(container)).toHaveLength(2);
    fireEvent.click(headOf(container, 1));
    expect(vi.mocked(openSavedNote).mock.calls[0][0].seq).toBe(4);
  });

  it("the leg stands under the stop that is left, never after the last, and a mark between splits neither it nor the line", () => {
    const { container } = panel();
    expect(legs(container).map((l) => l !== null)).toEqual([true, true, true, false, true, false, true, false]);
    expect(legs(container)[2]).toMatch(/^1 h, [\d,]+ mi$/);
    expect(legs(container)[0]).toBe("1 h");
    const all = blocks(container);
    // Above the first circle and under the last there is no line.
    expect(all[0].querySelectorAll("[data-rail]")).toHaveLength(2);
    expect(all[7].querySelectorAll("[data-rail]")).toHaveLength(1);
    // Beside the mark and the note the line goes through.
    expect(all[3].querySelectorAll("[data-rail]")).toHaveLength(1);
    expect(all[5].querySelectorAll("[data-rail]")).toHaveLength(1);
  });

  it("after the playhead a circle is dashed and a name grey, the words stay, and the line is dashed", () => {
    clockAt(3.75);
    const { container } = panel();
    const all = blocks(container);
    const later = () => all.map((b) => b.querySelector("[data-stop-disc][data-later]") !== null);
    expect(later()).toEqual([false, false, false, false, true, false, true, true]);
    expect(all[4].querySelector("[data-name]")?.className).toContain("text-muted");
    expect(all[2].querySelector("[data-name]")?.className).toContain("text-text");
    expect(within(all[4]).getByText("First line.")).toBeTruthy();
    expect(all[5].querySelector("[data-square][data-later]")).not.toBeNull();
    // Stop 3: whole above, dashed below. The mark beside the line: dashed.
    expect(rails(all[2])).toEqual(["whole", "later", "later"]);
    expect(rails(all[3])).toEqual(["later"]);
    act(() => clockAt(4));
    expect(later()[4]).toBe(false);
    expect(rails(blocks(container)[2])).toEqual(["whole", "whole", "whole"]);
    expect(rails(blocks(container)[3])).toEqual(["whole"]);
  });

  it("is not drawn again while the playhead moves between two of its blocks", () => {
    clockAt(3.75);
    panel();
    drawn.discs = 0;
    act(() => clockAt(3.8));
    act(() => clockAt(3.9));
    expect(drawn.discs).toBe(0);
    act(() => clockAt(4));
    expect(drawn.discs).toBeGreaterThan(0);
  });

  it("a stop whose record is not in the data keeps its number, says so and takes no press", () => {
    his({ paths: [makePath({ stops: ["t1", "gone", "t3"].map(ref) })], nodes: [], notes: [] });
    const { container } = panel();
    const gone = blocks(container)[1];
    expect(gone.querySelector("[data-stop-disc]")?.textContent).toBe("2");
    expect(gone.querySelector("[data-name]")?.textContent).toBe("Record not found");
    expect(gone.querySelector("button")).toBeNull();
    fireEvent.contextMenu(gone.querySelector("[data-name]") as Element);
    expect(useTagMenu.getState().req).toBeNull();
  });
});

describe("presses", () => {
  it("a press on a name goes there at the zoom it has, on a second press too", () => {
    const panTo = vi.spyOn(useNavigation.getState(), "panTo");
    const navigate = vi.spyOn(useNavigation.getState(), "navigate");
    const { container } = panel();
    for (const i of [0, 1, 1]) fireEvent.click(headOf(container, i));
    expect(navigate).toHaveBeenLastCalledWith(expect.anything(), { pan: false });
    expect(panTo).toHaveBeenCalledTimes(3);
    expect(panTo).toHaveBeenLastCalledWith({ lat: 29.76, lng: -95.37 });
    expect(usePlayhead.getState().playhead).toBe(at(2));
    expect(useSelection.getState().selected).toMatchObject({ kind: "auth", tx: { id: "t2" } });
    expect(useNavigation.getState().zoomTarget).toBeNull();
  });

  it("a right press on a block opens the menu on its record, and the focus goes back to its name", () => {
    const { container } = panel();
    // The keyboard's menu key sends the same event to the focused name.
    fireEvent.contextMenu(headOf(container, 1));
    expect(useTagMenu.getState().req?.records).toEqual([ref("t2")]);
    expect(useTagMenu.getState().req?.door).toBe("row");
    // Compared by identity: a printed difference of two elements never ends.
    expect(useTagMenu.getState().req?.opener === headOf(container, 1)).toBe(true);
    fireEvent.contextMenu(blocks(container)[0].querySelector("[data-note] p") as Element);
    expect(useTagMenu.getState().req?.records).toEqual([ref("t1")]);
    expect(useTagMenu.getState().req?.opener === headOf(container, 0)).toBe(true);
  });

  it("a press anywhere in a block goes there, once, and a note without a record opens", () => {
    const panTo = vi.spyOn(useNavigation.getState(), "panTo");
    const { container } = panel();
    fireEvent.click(blocks(container)[0].querySelector("[data-note] p") as Element);
    expect(useSelection.getState().selected).toMatchObject({ kind: "auth", tx: { id: "t1" } });
    fireEvent.click(blocks(container)[1].querySelector("[data-yours-block]") as Element);
    expect(useSelection.getState().selected).toMatchObject({ kind: "auth", tx: { id: "t2" } });
    expect(panTo).toHaveBeenCalledTimes(2);
    const free = blocks(container).find((b) => b.querySelector("[data-square]")) as HTMLElement;
    fireEvent.click(free.querySelector("[data-yours-block]") as Element);
    expect(openSavedNote).toHaveBeenCalledTimes(1);
    expect(panTo).toHaveBeenCalledTimes(2);
  });

  it("selecting words of a note with the mouse is no press", () => {
    const panTo = vi.spyOn(useNavigation.getState(), "panTo");
    const { container } = panel();
    vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "pump" } as Selection);
    fireEvent.click(blocks(container)[0].querySelector("[data-note] p") as Element);
    expect(panTo).not.toHaveBeenCalled();
    expect(useSelection.getState().selected).toBeNull();
  });

  it("the selected record's block is shaded, has aria-current and one button, Write a note", () => {
    const { container } = panel();
    expect(screen.queryByRole("button", { name: "Write a note" })).toBeNull();
    fireEvent.click(headOf(container, 1));
    const on = blocks(container)[1];
    expect(on.querySelector("[data-yours-block]")?.hasAttribute("data-on")).toBe(true);
    expect(head(on).getAttribute("aria-current")).toBe("true");
    expect(container.querySelectorAll("[aria-current]")).toHaveLength(1);
    const write = screen.getByRole("button", { name: "Write a note" });
    expect(on.contains(write)).toBe(true);
    expect(on.querySelectorAll("button")).toHaveLength(2);
    const panTo = vi.spyOn(useNavigation.getState(), "panTo");
    fireEvent.click(write);
    expect(writeAbout).toHaveBeenLastCalledWith(ref("t2"), lookup, { opener: write });
    expect(panTo).not.toHaveBeenCalled();
  });

  // The button's room is taken from the line of the time: a long word there pushes the decision to a line of its own.
  it("shows the one short word, and is named by the whole action", () => {
    const { container } = panel();
    fireEvent.click(headOf(container, 1));
    const write = screen.getByRole("button", { name: "Write a note" });
    expect(write.textContent).toBe("Write");
  });

  it("keeps the button's room on the line of the time, so nothing moves when it appears", () => {
    const { container } = panel();
    const slot = () => blocks(container)[1].querySelector<HTMLButtonElement>("[data-write]") as HTMLButtonElement;
    const before = slot();
    expect([before.style.visibility, before.tabIndex]).toEqual(["hidden", -1]);
    expect(before.parentElement?.querySelector("[data-time]")).not.toBeNull();
    fireEvent.click(headOf(container, 1));
    expect(slot()).toBe(before);
    expect([before.style.visibility, before.tabIndex]).toEqual(["", 0]);
  });

  it("says that more follows by a shade under the list, which lies over none of its words", () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    const { container } = panel();
    const more = container.querySelector("[data-yours-more]") as HTMLElement;
    expect(more.className).toContain("gradient");
    expect(more.className).not.toContain("border");
    expect(container.querySelector("[data-yours-scroll]")!.contains(more)).toBe(false);
  });

  it("pointing sets the pointed record, and a record pointed elsewhere tints its block", () => {
    const { container } = panel();
    const block = () => blocks(container)[1].querySelector("[data-yours-block]") as HTMLElement;
    fireEvent.pointerEnter(block());
    expect(usePathSession.getState().pointed).toBe("auth:t2");
    fireEvent.pointerLeave(block());
    expect(usePathSession.getState().pointed).toBeNull();
    expect(block().hasAttribute("data-pointed")).toBe(false);
    act(() => usePathSession.getState().point("auth:t2"));
    expect(block().hasAttribute("data-pointed")).toBe(true);
  });

  /** jsdom lays nothing out: every block is 100 high, one under the other, in a list 250 high. */
  const layOut = () => {
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.matches("li[data-block]") ? [...(this.parentElement as Element).children].indexOf(this) * 100 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.matches("li[data-block]") ? 100 : 250;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(250);
  };

  it("the keyboard's focus brings a block that an edge hides into sight, and the pointer's moves nothing", () => {
    layOut();
    const { container } = panel();
    const list = container.querySelector("[data-yours-scroll]") as HTMLElement;
    const second = head(blocks(container)[1]);
    const by = vi.spyOn(second, "matches");
    for (const [visible, top] of [[false, 130], [true, 100]] as const) {
      by.mockImplementation((s) => s === ":focus-visible" && visible);
      list.scrollTop = 130; // the second block, 100 to 200, begins above the edge
      second.focus();
      expect(list.scrollTop, visible ? "keyboard" : "pointer").toBe(top);
      second.blur();
    }
  });

  it("makes its cut again in the frame after a change of size, when the browser's own scroll has taken it away", () => {
    layOut();
    const frames: FrameRequestCallback[] = [];
    let resized = (): void => {};
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        answer: () => void;
        constructor(answer: () => void) {
          this.answer = answer;
        }
        observe(el: Element): void {
          if (el.matches("[data-yours-scroll]")) resized = this.answer;
        }
        disconnect(): void {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    // The list's box is 0 to 250, and every circle in it lies across its upper edge.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.matches("[data-yours-scroll]") ? new DOMRect(0, 0, 100, 250) : new DOMRect(0, -10, 20, 20);
    });
    const { container } = panel();
    const list = container.querySelector("[data-yours-scroll]") as HTMLElement;
    // Read from the attribute, which holds what was written last.
    const cut = () => /inset\([^)]*\)/.exec(list.getAttribute("style") ?? "")?.[0];
    expect(cut()).toBe("inset(11px 0 0px 0)");
    act(resized);
    fireEvent.scroll(list);
    expect(cut()).toBeUndefined();
    act(() => frames.splice(0).forEach((f) => f(0)));
    expect(cut()).toBe("inset(11px 0 0px 0)");
  });

  it("a selection made elsewhere brings its block into sight and takes no focus", () => {
    layOut();
    const { container } = panel();
    const list = container.querySelector("[data-yours-scroll]") as HTMLElement;
    const focused = button(/^Fold the list$/);
    focused.focus();
    const select = (id: string) => act(() => useNavigation.getState().navigate({ kind: "auth", tx: TXS.find((t) => t.id === id) as Transaction }));
    select("t5"); // the seventh block: 600 to 700
    expect(list.scrollTop).toBe(450);
    select("t2"); // the second: 100 to 200
    expect(list.scrollTop).toBe(100);
    select("t3"); // in sight already: 200 to 300
    expect(list.scrollTop).toBe(100);
    expect(document.activeElement).toBe(focused);
  });

  it("has one Tab stop, and the arrows, Home and End go along the blocks", () => {
    const { container } = panel();
    const heads = blocks(container).map(head);
    const stops = () => heads.map((h) => h.tabIndex);
    expect(stops()).toEqual([0, -1, -1, -1, -1, -1, -1, -1]);
    heads[0].focus();
    const key = (k: string) => fireEvent.keyDown(document.activeElement as Element, { key: k });
    key("ArrowDown");
    expect(document.activeElement).toBe(heads[1]);
    expect(stops()[1]).toBe(0);
    key("End");
    expect(document.activeElement).toBe(heads[7]);
    key("ArrowDown");
    expect(document.activeElement).toBe(heads[7]);
    key("ArrowUp");
    expect(document.activeElement).toBe(heads[6]);
    key("Home");
    expect(document.activeElement).toBe(heads[0]);
    // A button: Enter and Space press it without any handler here.
    expect(heads[0].tagName).toBe("BUTTON");
    // Outside the list, the Tab stop goes back to the selected block, whose button to write comes next.
    fireEvent.click(heads[2]);
    heads[0].focus();
    act(() => button(/^Fold the list$/).focus());
    expect(stops().indexOf(0)).toBe(2);
    const order = [...container.querySelectorAll<HTMLElement>("[data-yours-scroll] button")].filter((b) => b.getAttribute("tabindex") !== "-1");
    expect(order.map((b) => b.textContent)).toEqual([heads[2].textContent, "Write"]);
  });
});

describe("the path", () => {
  const OTHER = makePath({ id: "path-ffffffffffffffffffffffffffffffff", seq: 2, name: "Second", stops: ["t5", "t6"].map(ref) });
  const nameButton = () => screen.queryByRole("button", { name: /^Pump to Lekki$|^Second$/ });

  it("with one path its name is no button", () => {
    panel();
    expect(nameButton()).toBeNull();
  });

  it("with two, the name unfolds the other in place; a press shows it", () => {
    his({ paths: [PATH, OTHER], nodes: [], notes: [] });
    const { container } = panel();
    const name = nameButton() as HTMLButtonElement;
    expect(name.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Second" })).toBeNull();
    fireEvent.click(name);
    fireEvent.click(name);
    expect(name.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(name);
    act(() => name.focus());
    act(() => button(/^Fold the list$/).focus());
    expect(name.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(name);
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(usePathSession.getState().shown).toBe(OTHER.id);
    expect(names(container)).toEqual(["Stop Five", "Stop Six"]);
    expect(yoursButton().textContent).toBe("Yours");
    expect(name.textContent).toBe("Second");
    expect(name.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(name);
  });

  it("follows a path that is switched off, removed or changed", () => {
    his({ paths: [PATH, OTHER], nodes: [], notes: [] });
    const { container } = panel();
    act(() => usePathSession.getState().toggleHidden(PATH.id));
    expect(names(container)).toEqual(["Stop Five", "Stop Six"]);
    expect(nameButton()).toBeNull();
    act(() => useMarksStore.setState({ paths: [{ ...OTHER, stops: ["t2", "t3"].map(ref) }] }));
    expect(names(container)).toEqual(["Brookharp Audio", "Stop Three"]);
    act(() => useMarksStore.setState({ paths: [] }));
    // Yours stands with nothing in it.
    expect(yoursButton().getAttribute("aria-pressed")).toBe("true");
    expect(blocks(container)).toHaveLength(0);
  });
});
