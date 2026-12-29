/**
 * The right-click menu on a record: its rows, the three decision buttons with the reasons under FAIL, the path
 * rows and the pin with their busy and refused states, Write a note and All fields, the keys, and the ways it
 * closes. The stores are seeded as the record window's tests seed them (the memory backings).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TagMenu } from "./TagMenu";
import { TipLayer } from "../ui/Tip";
import { statusWord } from "../record-window/record-window";
import { placeNoteWindow, writeAbout } from "../notes/open-note";
import { lookupFromContext } from "../notes/record-lookup";
import { CONTEXT, NOTE_TIME, RECORD, SCENARIO } from "../notes/test-support";
import { usePathSession } from "../paths/path-session";
import { showAllFields } from "../../lib/all-fields";
import { moment } from "../../lib/time-words";
import { placeMenu } from "../../lib/tag-menu/place";
import { DOOR_CASES, listsOf } from "../../lib/tag-menu/test-support";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import type { MarksBacking } from "../../lib/notes-io/transport";
import type { ScenarioNode } from "../../lib/scenarios";
import { bodyOf, makeNote } from "../../lib/notes/test-fixtures";
import { FAIL_CATEGORY, NONE_CHOSEN, REASON_ADD, STATUS, TYPE_ROW, heldTip, pressTip } from "../../lib/tooltip-words/record-window";
import { BACK_ROW, FIELDS_ROW, HEAD_TIP, MENU_NAME, PATH_ROW, PATH_WHY, PIN_TIP, WRITE_ROW, WRITE_TIP, notesLine, timeLine } from "../../lib/tooltip-words/tag-menu";
import { useClockForm } from "../../store/clock-form";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePivotStore } from "../../store/pivot";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { openTagMenuFrom, useTagMenu } from "../../store/tag-menu";

vi.mock("../notes/open-note", async (original) => {
  const real = await original<typeof import("../notes/open-note")>();
  return { ...real, writeAbout: vi.fn(real.writeAbout) };
});
vi.mock("../../lib/all-fields", () => ({ showAllFields: vi.fn() }));

const REC = { kind: "stop", id: "rec-1" };
const UNTIMED = { kind: "stop", id: "rec-0" };
const GONE = { kind: "stop", id: "rec-404" };
const FRAUD = DOOR_CASES[1];
const CTX = {
  ...CONTEXT,
  transactions: listsOf(FRAUD).transactions,
  entities: [RECORD, { ...RECORD, id: "rec-0", timestamp: 0, displayMetadata: { ...RECORD.displayMetadata, primaryLabel: "Depot" } }],
};
const lookup = lookupFromContext(CTX);
const STOP_NODE = { kind: "stop", label: "Stop", palette: "accent", source: "stops" } as ScenarioNode;
const PLAY = NOTE_TIME + 3_600_000;
const noteId = (n: number) => `note-${String(n).padStart(32, "c")}`;

/** A held answer of the marks backing. Every gate is released after each test, so a failed test cannot
 *  leave the store's write line waiting for the next one. */
const gates: (() => void)[] = [];
function gate(): { wait: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const wait = new Promise<void>((r) => (release = r));
  gates.push(release);
  return { wait, release };
}

const openers: HTMLElement[] = [];
/** A request for one record, opened as a door would; the opener is a button in the page. */
function open(record: { kind: string; id: string } = REC, over: Partial<Parameters<ReturnType<typeof useTagMenu.getState>["open"]>[0]> = {}): HTMLElement {
  const opener = document.createElement("button");
  document.body.appendChild(opener);
  openers.push(opener);
  act(() => useTagMenu.getState().open({ records: [record], door: "tick", at: { x: 100, y: 100 }, rect: null, opener, ...over }));
  return opener;
}
const mount = (map: unknown = null) => render(<TagMenu lookup={lookup} map={map as never} />);
const menu = () => screen.getByRole("menu");
const row = (name: string) => within(menu()).getByRole("menuitem", { name });
const word = (name: string) => within(menu()).getByRole("menuitemcheckbox", { name });
const items = () => Array.from(menu().querySelectorAll<HTMLElement>('[role^="menuitem"]'));
const names = () => items().map((e) => e.textContent);
const nodeOf = (record = REC) => useMarksStore.getState().nodes.find((n) => n.record.id === record.id) ?? null;
/** What a browser does for Enter on a focused button: a click. */
const enter = (el: HTMLElement) => {
  fireEvent.keyDown(el, { key: "Enter" });
  fireEvent.click(el);
};
/** The menu's own text, without its hidden status line. */
const visibleText = () => Array.from(menu().querySelectorAll("*")).filter((e) => e.children.length === 0 && !e.closest('[role="status"]')).map((e) => e.textContent).join("|");
/** Makes every write of a record fail, as a backend that does not answer. */
const refuseWrites = () => {
  const marks = useMarksStore.getState().backing as MarksBacking;
  useMarksStore.getState().setBacking({
    ...marks,
    putNode: async () => {
      throw new Error("down");
    },
  });
};

beforeEach(async () => {
  resetNotesTransport();
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSchema.setState({ nodes: [STOP_NODE] });
  useMarksStore.getState().clear();
  useNotesStore.setState({ scenario: null, notes: [] });
  useSelection.setState({ selected: null });
  useClockForm.setState({ h24: false });
  usePlayhead.setState({ playhead: PLAY });
  useTagMenu.setState({ req: null, seq: 0 });
  usePathSession.setState({ draft: null, hidden: [], shown: null });
  vi.mocked(writeAbout).mockClear();
  vi.mocked(showAllFields).mockClear();
  startNotesTransport(true);
  await useNotesStore.getState().load(SCENARIO);
  await useMarksStore.getState().load(SCENARIO);
});

afterEach(() => {
  for (const release of gates.splice(0)) release();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const o of openers.splice(0)) o.remove();
  document.querySelectorAll('aside[aria-label="Inspector"]').forEach((a) => a.remove());
});

/** Drops the open menu and what was rendered, so a second opening in one test starts clean. */
function cleanupMenu(): void {
  act(() => useTagMenu.getState().close());
  cleanup();
}

describe("TagMenu: the shell and the rows", () => {
  it("is a menu named for the record's long name", () => {
    open();
    mount();
    expect(screen.getByRole("menu", { name: MENU_NAME("Corner Store") })).toBeInTheDocument();
  });

  it("holds, in order, the head, the group of three, a hairline, Write a note, the path row, Pin and All fields", () => {
    open();
    mount();
    const parts = Array.from(menu().querySelectorAll('[role="group"], [role^="menuitem"], div[aria-hidden="true"].border-t')).map((e) =>
      e.getAttribute("role") === null ? "hairline" : e.getAttribute("role") === "group" ? "group" : e.textContent,
    );
    expect(parts).toEqual(["group", "Pass", "Fail", "Waiting", "hairline", WRITE_ROW.first, PATH_ROW.start, "Pin", FIELDS_ROW]);
    const head = menu().querySelector("[data-menu-head]") as HTMLElement;
    expect(head.children[0].textContent).toBe("Corner Store");
    expect(head.children[0].className).toContain("line-clamp-2");
    expect(head.children[0].className).toContain("[overflow-wrap:anywhere]");
    expect(head.children[0].className).toContain("text-[10px]");
    expect(head.children[1].textContent).toBe(moment(NOTE_TIME));
    expect(head.children[1].className).toContain("text-[9px]");
    expect(head.getAttribute("data-tip")).toBe([HEAD_TIP, "Stop", timeLine(moment(NOTE_TIME))].join("\n"));
    expect(word("Pass")).toHaveAttribute("aria-checked", "false");
    expect(word("Pin")).toHaveAttribute("aria-checked", "false");
    expect(row(WRITE_ROW.first).tagName).toBe("BUTTON");
  });

  it("a record with no time has a head of one line, and the time follows the clock's form", () => {
    open(UNTIMED);
    mount();
    const head = menu().querySelector("[data-menu-head]") as HTMLElement;
    expect(head.children).toHaveLength(1);
    expect(head.getAttribute("data-tip")).toBe([HEAD_TIP, "Stop"].join("\n"));
    expect(visibleText()).not.toContain(moment(NOTE_TIME));
    cleanupMenu();
    useClockForm.setState({ h24: true });
    open();
    mount();
    expect(visibleText()).toContain(moment(NOTE_TIME, "24h"));
  });

  it("says the label of the canonical kind on the head: a fraud transaction is the auth node's", () => {
    useSchema.setState({ nodes: [STOP_NODE, { kind: "auth", label: "Authorization", palette: "accent", source: "tx" } as ScenarioNode] });
    open({ kind: "auth", id: FRAUD.id });
    mount();
    expect(menu().querySelector("[data-menu-head]")?.getAttribute("data-tip")).toContain("\nAuthorization\n");
  });

  it("says Write another note once the record has one, with the count in its tooltip", () => {
    useNotesStore.setState({
      scenario: SCENARIO,
      notes: [
        makeNote({ id: noteId(1), time: NOTE_TIME, link: REC, body: bodyOf("One."), seq: 1 }),
        makeNote({ id: noteId(2), time: NOTE_TIME, link: REC, body: bodyOf("Two."), seq: 2 }),
      ],
    });
    open();
    mount();
    expect(row(WRITE_ROW.another).getAttribute("data-tip")).toBe([WRITE_TIP, timeLine(moment(NOTE_TIME)), notesLine(2)].join("\n"));
  });

  it("holds no field, and every row and the head carry a tooltip", () => {
    open();
    mount();
    expect(menu().querySelector("input, textarea")).toBeNull();
    for (const el of items()) expect((el.getAttribute("data-tip") ?? "").length, el.textContent ?? "").toBeGreaterThan(0);
    expect(word("Pin").getAttribute("data-tip")).toBe(PIN_TIP.pin);
  });

  it("is a fixed, unrounded panel at z 1900 with the zoom box inside it and the tooltip side on the root", () => {
    open();
    mount();
    const shell = menu();
    expect(shell.style.position).toBe("fixed");
    expect(shell.style.zIndex).toBe("1900");
    expect(shell.hasAttribute("data-tip-beside")).toBe(true);
    const inner = shell.firstElementChild as HTMLElement;
    expect(inner.classList.contains("chrome-zoom")).toBe(true);
    expect(inner.style.minWidth).toBe("208px");
    expect(inner.style.maxWidth).toBe("280px");
    expect(inner.firstElementChild?.className).toContain("!rounded-none");
  });

  describe("its place", () => {
    const sized = (w: number, h: number) => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(w);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(h);
    };
    const view = () => ({ w: window.innerWidth, h: window.innerHeight });

    it("above a Timeline node, by placeMenu from the measured size", () => {
      sized(208, 150);
      const rect = { left: 300, top: 500, right: 312, bottom: 512 };
      open(REC, { door: "tick", rect, at: { x: 306, y: 506 } });
      mount();
      const want = placeMenu({ w: 208, h: 150 }, view(), { at: { x: 306, y: 506 }, rect });
      expect(menu().style.left).toBe(`${want.left}px`);
      expect(menu().style.top).toBe(`${want.top}px`);
      expect(menu().getAttribute("data-tip-beside")).toBe(want.side);
    });

    it("at the pointer elsewhere, flipped left near the right edge, with its tooltips on the left", () => {
      sized(208, 150);
      const at = { x: view().w - 30, y: 100 };
      open(REC, { door: "inspector", at });
      mount();
      const want = placeMenu({ w: 208, h: 150 }, view(), { at, rect: null });
      expect(want.side).toBe("left");
      expect(menu().style.left).toBe(`${want.left}px`);
      expect(menu().getAttribute("data-tip-beside")).toBe("left");
    });

    it("keeps its top and its left edge as it grows, and moves up only when it would leave the window", () => {
      // As a browser does: nothing is told of a size unless it watches the box.
      let grown: () => void = () => {};
      vi.stubGlobal(
        "ResizeObserver",
        class {
          tell: () => void;
          constructor(cb: () => void) {
            this.tell = cb;
          }
          observe(box: Element) {
            if (box.getAttribute("role") === "menu") grown = this.tell;
          }
          disconnect() {}
        },
      );
      const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(150);
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(208);
      open(REC, { door: "inspector", at: { x: 100, y: 100 } });
      mount();
      height.mockReturnValue(300);
      act(() => grown());
      expect([menu().style.left, menu().style.top]).toEqual(["100px", "100px"]);
      height.mockReturnValue(view().h - 40);
      act(() => grown());
      expect([menu().style.left, menu().style.top]).toEqual(["100px", "32px"]);
      expect((menu().querySelector("[data-menu-scroll]") as HTMLElement).style.maxHeight).toContain("100vh");
    });
  });
});

describe("TagMenu: decisions and the pin", () => {
  it("a press on FAIL stores it, shows it held and leaves the menu open; a second press clears it", async () => {
    open();
    mount();
    fireEvent.click(word("Fail"));
    await waitFor(() => expect(word("Fail")).toHaveAttribute("aria-checked", "true"));
    expect(nodeOf()?.disposition).toBe("fail");
    expect(screen.queryByRole("menu")).not.toBeNull();
    fireEvent.click(word("Fail"));
    await waitFor(() => expect(word("Fail")).toHaveAttribute("aria-checked", "false"));
    expect(nodeOf()?.disposition).toBe("none");
  });

  it("PASS after FAIL in the same opening stores PASS", async () => {
    open();
    mount();
    fireEvent.click(word("Fail"));
    await waitFor(() => expect(nodeOf()?.disposition).toBe("fail"));
    fireEvent.click(word("Pass"));
    await waitFor(() => expect(nodeOf()?.disposition).toBe("pass"));
    expect(word("Pass")).toHaveAttribute("aria-checked", "true");
    expect(word("Fail")).not.toHaveAttribute("aria-disabled");
  });

  it("while a press waits the three buttons and Pin are aria-disabled (never disabled), a second press writes nothing, and focus stays on the pressed row", async () => {
    const marks = useMarksStore.getState().backing as MarksBacking;
    const { wait, release } = gate();
    const putNode = vi.fn(async (n: Parameters<MarksBacking["putNode"]>[0], u: boolean) => {
      await wait;
      return marks.putNode(n, u);
    });
    useMarksStore.getState().setBacking({ ...marks, putNode });
    open();
    mount();
    const failButton = word("Fail");
    failButton.focus();
    fireEvent.click(failButton);
    await waitFor(() => expect(word("Pass")).toHaveAttribute("aria-disabled", "true"));
    for (const name of ["Pass", "Fail", "Waiting", "Pin"]) {
      expect(word(name)).toHaveAttribute("aria-disabled", "true");
      expect(word(name)).not.toBeDisabled();
    }
    fireEvent.click(word("Pass"));
    fireEvent.click(word("Pin"));
    expect(putNode).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(failButton);
    await act(async () => release());
    await waitFor(() => expect(word("Pass")).not.toHaveAttribute("aria-disabled"));
    expect(document.activeElement).toBe(failButton);
    expect(nodeOf()?.disposition).toBe("fail");
  });

  it("the same by keyboard on Pin: Enter starts the press, focus stays on Pin, ArrowDown then moves on to All fields", async () => {
    const marks = useMarksStore.getState().backing as MarksBacking;
    const { wait, release } = gate();
    useMarksStore.getState().setBacking({
      ...marks,
      putNode: async (n, u) => {
        await wait;
        return marks.putNode(n, u);
      },
    });
    open();
    mount();
    const pin = word("Pin");
    pin.focus();
    enter(pin);
    await waitFor(() => expect(pin).toHaveAttribute("aria-disabled", "true"));
    expect(document.activeElement).toBe(pin);
    fireEvent.keyDown(pin, { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(FIELDS_ROW));
    await act(async () => release());
    await waitFor(() => expect(nodeOf()?.pinned).toBe(true));
  });

  it("Pin stores the pin and says it as checked, with the unpin tooltip; a second press unpins", async () => {
    open();
    mount();
    fireEvent.click(word("Pin"));
    await waitFor(() => expect(nodeOf()?.pinned).toBe(true));
    expect(word("Pin")).toHaveAttribute("aria-checked", "true");
    expect(word("Pin").getAttribute("data-tip")).toBe(PIN_TIP.unpin);
    expect(word("Pin").querySelector("[data-menu-check]")).not.toBeNull();
    await waitFor(() => expect(word("Pin")).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(word("Pin"));
    await waitFor(() => expect(nodeOf()?.pinned).toBe(false));
    expect(word("Pin").querySelector("[data-menu-check]")).toBeNull();
  });

  describe("a refused press", () => {
    it("leaves the button un-held, adds the status words as the second line of its tooltip, and says them in one hidden status", async () => {
      refuseWrites();
      open();
      mount();
      const before = visibleText();
      fireEvent.click(word("Fail"));
      await waitFor(() => expect(screen.getByRole("status").textContent).toBe(STATUS.backingFailed));
      expect(word("Fail")).toHaveAttribute("aria-checked", "false");
      expect(word("Fail")).not.toHaveAttribute("aria-disabled");
      expect(word("Fail").getAttribute("data-tip")).toBe([pressTip("Fail"), statusWord("backing_failed")].join("\n"));
      expect(word("Pass").getAttribute("data-tip")).toBe(pressTip("Pass"));
      expect(screen.getByRole("status").className).toContain("sr-only");
      // No visible text is added to the menu.
      expect(visibleText()).toBe(before);
    });

    it.each(["Pass", "Waiting"])("on %s it says why on that button", async (name) => {
      refuseWrites();
      open();
      mount();
      fireEvent.click(word(name));
      await waitFor(() => expect(word(name).getAttribute("data-tip")).toBe([pressTip(name), STATUS.backingFailed].join("\n")));
      expect(word(name)).toHaveAttribute("aria-checked", "false");
    });

    it("a refused pin keeps Pin un-held and puts the words on Pin's tooltip", async () => {
      refuseWrites();
      open();
      mount();
      fireEvent.click(word("Pin"));
      await waitFor(() => expect(screen.getByRole("status").textContent).toBe(STATUS.backingFailed));
      expect(word("Pin")).toHaveAttribute("aria-checked", "false");
      expect(word("Pin").getAttribute("data-tip")).toBe([PIN_TIP.pin, STATUS.backingFailed].join("\n"));
    });

    it("shows the words at once, after a mouse press and after Enter on the focused row", async () => {
      refuseWrites();
      open();
      mount();
      render(<TipLayer />);
      fireEvent.click(word("Fail"));
      await waitFor(() => expect(screen.getByRole("tooltip").textContent).toContain(STATUS.backingFailed));
      // A press elsewhere hides the tooltip (and closes the menu); the second opening starts without words.
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("tooltip")).toBeNull();
      open();
      const pass = word("Pass");
      pass.focus();
      // Only this press's own refusal can bring the words back.
      expect(screen.queryByRole("tooltip")?.textContent ?? "").not.toContain(STATUS.backingFailed);
      enter(pass);
      await waitFor(() => expect(screen.getByRole("tooltip").textContent).toContain(STATUS.backingFailed));
    });

    it("the next press clears the refusal words", async () => {
      const marks = useMarksStore.getState().backing as MarksBacking;
      let down = true;
      useMarksStore.getState().setBacking({
        ...marks,
        putNode: async (n, u) => {
          if (down) throw new Error("down");
          return marks.putNode(n, u);
        },
      });
      open();
      mount();
      fireEvent.click(word("Pass"));
      await waitFor(() => expect(screen.getByRole("status").textContent).toBe(STATUS.backingFailed));
      down = false;
      fireEvent.click(word("Pass"));
      await waitFor(() => expect(word("Pass")).toHaveAttribute("aria-checked", "true"));
      expect(screen.getByRole("status").textContent).toBe("");
      expect(word("Pass").getAttribute("data-tip")).toBe(heldTip("Pass"));
    });
  });

  describe("a mark held before the menu opened", () => {
    it("can be changed and cleared here: another button changes it, the held one clears it", async () => {
      await act(async () => void (await useMarksStore.getState().pressDisposition(REC, "fail")));
      open();
      mount();
      for (const name of ["Pass", "Fail", "Waiting"]) expect(word(name)).not.toHaveAttribute("aria-disabled");
      expect(word("Fail").getAttribute("data-tip")).toBe(heldTip("Fail"));
      fireEvent.click(word("Waiting"));
      await waitFor(() => expect(nodeOf()?.disposition).toBe("wait"));
      await waitFor(() => expect(word("Waiting")).not.toHaveAttribute("aria-disabled"));
      fireEvent.click(word("Waiting"));
      await waitFor(() => expect(nodeOf()?.disposition).toBe("none"));
    });

    it("no press on a decision writes a category", async () => {
      const real = useMarksStore.getState().setCategory;
      const spy = vi.fn(real);
      useMarksStore.setState({ setCategory: spy });
      open();
      mount();
      fireEvent.click(word("Fail"));
      await waitFor(() => expect(nodeOf()?.disposition).toBe("fail"));
      expect(spy).not.toHaveBeenCalled();
      expect(nodeOf()?.category).toBeNull();
      useMarksStore.setState({ setCategory: real });
    });
  });
});

/** The row that holds the chosen reason, and folds and unfolds the list. */
const reasonLine = () => within(menu()).getByRole("menuitem", { name: new RegExp(`^${FAIL_CATEGORY.name}`) });
const reasonList = () => within(menu()).queryByRole("group", { name: FAIL_CATEGORY.name });
const pressFail = async () => {
  fireEvent.click(word("Fail"));
  await waitFor(() => expect(reasonList()).not.toBeNull());
  await waitFor(() => expect(word("Fail")).not.toHaveAttribute("aria-disabled"));
};

describe("TagMenu: the reasons under FAIL", () => {
  beforeEach(async () => {
    await act(async () => void (await useMarksStore.getState().addFailCategory("Review")));
  });

  it("are open at once while a FAIL has none, fold to one line with the chosen one, and open again on that line", async () => {
    open();
    mount();
    expect(reasonList()).toBeNull();
    await pressFail();
    expect(reasonLine().textContent).toContain(NONE_CHOSEN);
    expect(names().slice(3, 6)).toEqual([NONE_CHOSEN, "Review", TYPE_ROW.name]);
    fireEvent.click(word("Review"));
    await waitFor(() => expect(reasonList()).toBeNull());
    expect(nodeOf()?.category).toBe("Review");
    expect(reasonLine().textContent).toContain("Review");
    expect(document.activeElement).toBe(reasonLine());
    fireEvent.click(reasonLine());
    expect(word("Review")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(word("Review"));
    await waitFor(() => expect(nodeOf()?.category).toBeNull());
    // With no reason again, the list stays open.
    expect(reasonList()).not.toBeNull();
  });

  it("stand folded for a FAIL that opened the menu with one", async () => {
    await act(async () => void (await useMarksStore.getState().pressDisposition(REC, "fail")));
    await act(async () => void (await useMarksStore.getState().setCategory(REC, "Review")));
    open();
    mount();
    expect(reasonList()).toBeNull();
    expect(reasonLine().textContent).toContain("Review");
  });

  it("a quick double press counts once: the second click does nothing, wherever it lands", async () => {
    open();
    mount();
    fireEvent.click(word("Fail"), { detail: 1 });
    await waitFor(() => expect(reasonList()).not.toBeNull());
    await waitFor(() => expect(word("Fail")).not.toHaveAttribute("aria-disabled"));
    // The second of the pair, on FAIL itself and on a reason that has slid under the pointer.
    fireEvent.click(word("Fail"), { detail: 2 });
    fireEvent.click(word("Review"), { detail: 2 });
    await act(async () => {});
    expect(nodeOf()).toMatchObject({ disposition: "fail", category: null });
    fireEvent.click(word("Review"), { detail: 1 });
    fireEvent.click(row(WRITE_ROW.first), { detail: 2 });
    await waitFor(() => expect(nodeOf()?.category).toBe("Review"));
    expect(writeAbout).not.toHaveBeenCalled();
    expect(useTagMenu.getState().req).not.toBeNull();
  });

  const typing = async () => {
    open();
    mount();
    await pressFail();
    fireEvent.click(row(TYPE_ROW.name));
    return within(menu()).getByRole("textbox", { name: REASON_ADD.field });
  };

  it("leaves the arrows, Home, End and the letters to the field while he types", async () => {
    const field = await typing();
    expect(document.activeElement).toBe(field);
    for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End", "n", " "]) {
      expect(fireEvent.keyDown(field, { key }), key).toBe(true);
      expect(document.activeElement, key).toBe(field);
    }
    expect(useTagMenu.getState().req).not.toBeNull();
  });

  it("Enter stores the typed reason and chooses it", async () => {
    const field = await typing();
    fireEvent.change(field, { target: { value: "Shared key" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(nodeOf()?.category).toBe("Shared key"));
    expect(useMarksStore.getState().failCategories).toContain("Shared key");
    expect(document.activeElement).toBe(reasonLine());
  });

  it.each([
    ["a name that exists", "review", REASON_ADD.exists],
    ["a name that is too long", "x".repeat(25), REASON_ADD.tooLong],
    ["a number like a card's", "4111 1111 1111 1111", REASON_ADD.card],
  ])("refuses %s with its line, and keeps the typed word", async (_what, typed, line) => {
    const field = await typing();
    fireEvent.change(field, { target: { value: typed } });
    fireEvent.keyDown(field, { key: "Enter" });
    await act(async () => {});
    expect(within(menu()).getByText(line)).toBeInTheDocument();
    expect(field).toHaveValue(typed);
    expect(nodeOf()?.category).toBeNull();
    // Add stays in reach of the keys, said as disabled.
    expect(row("Add")).toHaveAttribute("aria-disabled", "true");
    expect(row("Add")).not.toBeDisabled();
  });

  it("keeps the focus in the menu when a new reason is kept but choosing it is refused", async () => {
    const field = await typing();
    refuseWrites();
    fireEvent.change(field, { target: { value: "Shared key" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(within(menu()).queryByRole("textbox")).toBeNull());
    expect(useMarksStore.getState().failCategories).toContain("Shared key");
    expect(document.activeElement).toBe(reasonLine());
  });

  it("Tab goes from the field to Add and Cancel while it is open, and leaves only past the last row", async () => {
    const field = await typing();
    expect(fireEvent.keyDown(field, { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(row("Cancel"), { key: "Tab" })).toBe(true);
    expect(useTagMenu.getState().req).not.toBeNull();
    row(FIELDS_ROW).focus();
    expect(fireEvent.keyDown(row(FIELDS_ROW), { key: "Tab" })).toBe(false);
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("Escape while he types closes the menu", async () => {
    const field = await typing();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("a refused reason has its line under the list", async () => {
    open();
    mount();
    await pressFail();
    refuseWrites();
    fireEvent.click(word("Review"));
    await waitFor(() => expect(within(menu()).getByText(statusWord("backing_failed"), { selector: ":not(.sr-only)" })).toBeInTheDocument());
    expect(word("Review")).toHaveAttribute("aria-checked", "false");
  });
});

describe("TagMenu: the path rows", () => {
  const paths = () => useMarksStore.getState().paths;
  const make = async (name: string, ids: string[]) => {
    await act(async () => void (await useMarksStore.getState().createPath(ids.map((id) => ({ kind: "stop", id })), name)));
  };

  it("Start a path here opens a draft with the record as its first stop and closes the menu", () => {
    const opener = open();
    mount();
    fireEvent.click(row(PATH_ROW.start));
    expect(usePathSession.getState().draft?.stops).toEqual([REC]);
    expect(useTagMenu.getState().req).toBeNull();
    expect(document.activeElement).toBe(opener);
    open(UNTIMED);
    expect(row(PATH_ROW.addToNew)).toBeInTheDocument();
  });

  it("opens the list of all paths, with a check where the record is in one, and comes back", async () => {
    await make("First", ["rec-1", "rec-0"]);
    await make("Second", ["rec-0", "x-1"]);
    open();
    mount();
    fireEvent.click(row(PATH_ROW.choose));
    expect(names()).toEqual([BACK_ROW, "First", "Second", PATH_ROW.start]);
    expect(word("First")).toHaveAttribute("aria-checked", "true");
    expect(word("Second")).toHaveAttribute("aria-checked", "false");
    expect(document.activeElement).toBe(word("First"));
    fireEvent.keyDown(word("First"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(row(PATH_ROW.choose));
    fireEvent.click(row(PATH_ROW.choose));
    fireEvent.click(word("Second"));
    await waitFor(() => expect(word("Second")).toHaveAttribute("aria-checked", "true"));
    expect(paths()[1].stops.map((s) => s.id)).toContain("rec-1");
  });

  it("a row that cannot be pressed stays in reach of the keys and says why", async () => {
    await make("Short", ["rec-1", "x-1"]);
    open();
    mount();
    const out = row(PATH_ROW.outOf("Short"));
    expect(out).toHaveAttribute("aria-disabled", "true");
    expect(out).not.toBeDisabled();
    expect(out.getAttribute("data-tip")).toBe(PATH_WHY.two);
    fireEvent.click(out);
    await act(async () => {});
    expect(paths()[0].stops).toHaveLength(2);
  });

  it("a refused write says why in the row's tooltip and in the hidden status", async () => {
    await make("Pump to Lekki", ["rec-0", "x-1"]);
    const marks = useMarksStore.getState().backing as MarksBacking;
    useMarksStore.getState().setBacking({
      ...marks,
      updatePath: async () => {
        throw new Error("down");
      },
    });
    open();
    mount();
    fireEvent.click(row(PATH_ROW.addTo("Pump to Lekki")));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(statusWord("backing_failed")));
    expect(row(PATH_ROW.addTo("Pump to Lekki")).getAttribute("data-tip")).toContain(statusWord("backing_failed"));
  });
});

describe("TagMenu: Write a note and All fields", () => {
  it("Write a note's tooltip is the sentence and the record's time; for an untimed record it is the playhead's", () => {
    open();
    mount();
    expect(row(WRITE_ROW.first).getAttribute("data-tip")).toBe([WRITE_TIP, timeLine(moment(NOTE_TIME))].join("\n"));
    cleanupMenu();
    open(UNTIMED);
    mount();
    expect(row(WRITE_ROW.first).getAttribute("data-tip")).toBe([WRITE_TIP, timeLine(moment(PLAY))].join("\n"));
  });

  it("closes the menu and calls writeAbout with the record, the lookup, the menu's spot and the opener", () => {
    const opener = open();
    mount();
    const box = { left: 100, top: 300, right: 308, bottom: 450 };
    menu().getBoundingClientRect = () => ({ ...box, x: box.left, y: box.top, width: 208, height: 150, toJSON: () => ({}) });
    fireEvent.click(row(WRITE_ROW.first));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(writeAbout).toHaveBeenCalledWith(REC, lookup, { at: placeNoteWindow(box, "over"), opener });
  });

  it("All fields closes the menu and shows the record's fields, and moves neither the clock nor the selection", () => {
    open();
    mount();
    fireEvent.click(row(FIELDS_ROW));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(showAllFields).toHaveBeenCalledWith(lookup(REC)?.match);
    expect(usePlayhead.getState().playhead).toBe(PLAY);
    expect(useSelection.getState().selected).toBeNull();
  });
});

describe("TagMenu: keys, leaving, closing", () => {
  it("takes its first focus on Write a note, with its tooltip side already set", () => {
    let side: string | null = "unset";
    vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement) {
      side = this.closest("[data-tip-beside]")?.getAttribute("data-tip-beside") ?? null;
    });
    open();
    mount();
    expect(side === "left" || side === "right").toBe(true);
  });

  it("starts on Write a note, and the arrows walk the rows and wrap, Home and End go to the ends", () => {
    open();
    mount();
    expect(document.activeElement).toBe(row(WRITE_ROW.first));
    const all = items();
    expect(names()).toEqual(["Pass", "Fail", "Waiting", WRITE_ROW.first, PATH_ROW.start, "Pin", FIELDS_ROW]);
    fireEvent.keyDown(all[3], { key: "ArrowDown" });
    expect(document.activeElement).toBe(all[4]);
    all[6].focus();
    fireEvent.keyDown(all[6], { key: "ArrowDown" });
    expect(document.activeElement).toBe(all[0]);
    fireEvent.keyDown(all[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(all[6]);
    fireEvent.keyDown(all[6], { key: "Home" });
    expect(document.activeElement).toBe(all[0]);
    fireEvent.keyDown(all[0], { key: "End" });
    expect(document.activeElement).toBe(all[6]);
  });

  it("walks through rows that cannot be pressed too", () => {
    open(UNTIMED);
    mount();
    const all = items();
    all[5].focus();
    fireEvent.keyDown(all[5], { key: "ArrowUp" });
    expect(document.activeElement).toBe(all[4]);
    expect(all[4]).toHaveAttribute("aria-disabled", "true");
  });

  it("Enter and Space are left to the native buttons (not held back)", () => {
    open();
    mount();
    for (const el of items()) {
      expect(el.tagName).toBe("BUTTON");
      expect(fireEvent.keyDown(el, { key: "Enter" })).toBe(true);
      expect(fireEvent.keyDown(el, { key: " " })).toBe(true);
    }
  });

  it("Tab closes the menu and focuses the opener, with the default prevented", () => {
    const opener = open();
    mount();
    expect(fireEvent.keyDown(row(WRITE_ROW.first), { key: "Tab" })).toBe(false);
    expect(useTagMenu.getState().req).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("Escape closes the menu and focuses the opener; with none it focuses the Inspector", () => {
    const opener = open();
    mount();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(useTagMenu.getState().req).toBeNull();
    expect(document.activeElement).toBe(opener);
    const aside = document.createElement("aside");
    aside.setAttribute("aria-label", "Inspector");
    aside.tabIndex = -1;
    document.body.appendChild(aside);
    open(REC, { opener: null });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(aside);
  });

  it("with the opener gone, as the row of a stop just taken out, the focus goes to the list it stood in, else the map", () => {
    const canvas = document.body.appendChild(Object.assign(document.createElement("canvas"), { className: "maplibregl-canvas", tabIndex: 0 }));
    const list = document.createElement("div");
    list.setAttribute("data-yours-list", "");
    list.innerHTML = '<button data-head tabindex="-1">one</button><button data-head tabindex="0">two</button>';
    document.body.appendChild(list);
    mount();
    const leaveFrom = () => {
      act(() => void open(REC).remove());
      fireEvent.keyDown(document.body, { key: "Escape" });
      return document.activeElement;
    };
    expect(leaveFrom()?.textContent).toBe("two");
    list.remove();
    expect(leaveFrom()).toBe(canvas);
    canvas.remove();
  });

  it("Escape leaves the note window and the record window open", () => {
    usePivotStore.getState().openNote({ seed: { scenario: SCENARIO, time: NOTE_TIME, link: null } });
    usePivotStore.getState().openRecord(REC, { lngLat: null, pinned: true });
    open();
    mount();
    const before = usePivotStore.getState().windows.map((w) => w.kind).sort();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(usePivotStore.getState().windows.map((w) => w.kind).sort()).toEqual(before);
    expect(before).toEqual(["note", "record"]);
  });

  it("a press outside closes it with no focus move and is not prevented; one inside or on the tooltip keeps it", () => {
    open();
    mount();
    const layer = document.createElement("div");
    layer.setAttribute("data-tip-layer", "");
    document.body.appendChild(layer);
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    fireEvent.pointerDown(menu());
    fireEvent.pointerDown(layer);
    expect(useTagMenu.getState().req).not.toBeNull();
    const elsewhere = document.createElement("div");
    document.body.appendChild(elsewhere);
    expect(fireEvent.pointerDown(elsewhere)).toBe(true);
    expect(useTagMenu.getState().req).toBeNull();
    // Nothing handed the focus anywhere: the press went where the person aimed it.
    expect(focus).not.toHaveBeenCalled();
    layer.remove();
    elsewhere.remove();
  });

  it("a wheel turn outside closes it; one inside keeps it", () => {
    open();
    mount();
    fireEvent.wheel(menu());
    expect(useTagMenu.getState().req).not.toBeNull();
    fireEvent.wheel(document.body);
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("a change of story closes it", () => {
    open();
    mount();
    act(() => useNotesStore.setState({ scenario: "key-many-networks" }));
    expect(useTagMenu.getState().req).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens no menu while the marks story is not the notes story (the event's own default stays prevented by the door)", () => {
    mount();
    act(() => useMarksStore.getState().clear());
    open();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("a door's event is still prevented while the story differs, and no menu is left in the page", () => {
    mount();
    act(() => useNotesStore.setState({ scenario: "key-many-networks" }));
    const preventDefault = vi.fn();
    act(() => openTagMenuFrom({ preventDefault, clientX: 5, clientY: 6, currentTarget: null }, [REC], "inspector"));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("an opener that has left the page hands the focus to the Inspector", () => {
    const aside = document.createElement("aside");
    aside.setAttribute("aria-label", "Inspector");
    aside.tabIndex = -1;
    document.body.appendChild(aside);
    const opener = open();
    mount();
    opener.remove();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(aside);
  });

  it("opens no menu for a record the lookup does not hold", async () => {
    mount();
    open(GONE);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useTagMenu.getState().req).toBeNull();
  });

  it("a map move a person made closes it, one without an original event keeps it, and a drag closes it; the listeners go with the menu", () => {
    const handlers = new Map<string, (e?: unknown) => void>();
    const map = {
      on: vi.fn((name: string, fn: (e?: unknown) => void) => void handlers.set(name, fn)),
      off: vi.fn((name: string) => void handlers.delete(name)),
    };
    open();
    mount(map);
    expect(handlers.has("movestart")).toBe(true);
    act(() => handlers.get("movestart")?.({}));
    expect(useTagMenu.getState().req).not.toBeNull();
    act(() => handlers.get("movestart")?.({ originalEvent: new Event("wheel") }));
    expect(useTagMenu.getState().req).toBeNull();
    expect(map.off).toHaveBeenCalledWith("movestart", expect.any(Function));
    open();
    act(() => handlers.get("dragstart")?.());
    expect(useTagMenu.getState().req).toBeNull();
    expect(map.off).toHaveBeenCalledWith("dragstart", expect.any(Function));
  });

  it("unmounting clears the request, and a context menu event inside the menu is prevented", () => {
    open();
    const { unmount } = mount();
    expect(fireEvent.contextMenu(menu())).toBe(false);
    unmount();
    expect(useTagMenu.getState().req).toBeNull();
  });
});

describe("TagMenu: a menu picked from the list", () => {
  /** The list of two records, and the menu of the one in the given row: the latest, REC, is row 0. */
  const pickRow = (i: number) => fireEvent.click(within(menu()).getAllByRole("menuitem")[i]);
  const openPicked = () => {
    open(REC, { records: [REC, UNTIMED] });
    mount();
    pickRow(0);
  };
  const goBack = () => fireEvent.click(row(BACK_ROW));
  const leftOn = (el: HTMLElement, mod: object = {}) => fireEvent.keyDown(el, { key: "ArrowLeft", ...mod });
  const stillOn = () => expect(menu()).toHaveAccessibleName(MENU_NAME("Corner Store"));

  describe("the left arrow", () => {
    const openField = async () => {
      openPicked();
      await pressFail();
      fireEvent.click(row(TYPE_ROW.name));
      const field = within(menu()).getByRole("textbox", { name: REASON_ADD.field });
      fireEvent.change(field, { target: { value: "Shared key" } });
      return field;
    };

    it("stays the field's own inside the field", async () => {
      const field = await openField();
      expect(leftOn(field)).toBe(true);
      stillOn();
    });

    it.each(["Add", "Cancel", FIELDS_ROW])("keeps the typed words on %s while the field is open", async (name) => {
      const field = await openField();
      row(name).focus();
      leftOn(row(name));
      stillOn();
      expect(field).toHaveValue("Shared key");
    });

    it.each(["altKey", "ctrlKey", "metaKey"])("with %s is not the menu's", (mod) => {
      openPicked();
      expect(leftOn(row(WRITE_ROW.first), { [mod]: true })).toBe(true);
      stillOn();
    });

    it.each(["Pass", "Fail", "Waiting"])("does not leave the menu from %s, which stands beside the others", (name) => {
      openPicked();
      leftOn(word(name));
      stillOn();
    });
  });

  describe("a refusal that comes after another record was picked", () => {
    const PATH = "Pump to Lekki";
    /** Holds every write of a record or a path, and refuses it on release. */
    const refuseLate = (): (() => void) => {
      const marks = useMarksStore.getState().backing as MarksBacking;
      const { wait, release } = gate();
      const late = async (): Promise<never> => {
        await wait;
        throw new Error("down");
      };
      useMarksStore.getState().setBacking({ ...marks, putNode: late, updatePath: late });
      return release;
    };

    it.each([
      ["a decision", () => word("Fail")],
      ["the pin", () => word("Pin")],
      ["a path row", () => row(PATH_ROW.addTo(PATH))],
    ])("on %s: nothing on the other record, and the words are there on returning", async (_what, pressed) => {
      await act(async () => void (await useMarksStore.getState().createPath([{ kind: "stop", id: "x-1" }, { kind: "stop", id: "x-2" }], PATH)));
      const release = refuseLate();
      // The tooltip layer keeps what an earlier test left showing until a press.
      render(<TipLayer />);
      fireEvent.pointerDown(document.body);
      openPicked();
      const words = statusWord("backing_failed");
      fireEvent.click(pressed());
      goBack();
      pickRow(1);
      expect(menu()).toHaveAccessibleName(MENU_NAME("Depot"));
      const tooltip = () => screen.queryByRole("tooltip")?.textContent ?? "";
      const before = tooltip();
      await act(async () => release());
      await waitFor(() => expect(word("Pin")).not.toHaveAttribute("aria-disabled"));
      expect(screen.getByRole("status").textContent).toBe("");
      expect(pressed().getAttribute("data-tip")).not.toContain(words);
      // Nor does the answer move the tooltip to a row of the other record.
      expect(tooltip()).toBe(before);
      goBack();
      expect(screen.getByRole("status").textContent).toBe("");
      pickRow(0);
      expect(pressed().getAttribute("data-tip")).toContain(words);
      expect(screen.getByRole("status").textContent).toBe(words);
      // From the refused record straight back to the list: the list says nothing of it.
      goBack();
      expect(screen.getByRole("status").textContent).toBe("");
    });
  });
});

describe("TagMenu: a list whose press goes to the record", () => {
  it("opens on the list, even of one, and a press calls pick, closes and opens no menu", () => {
    for (const records of [[REC, UNTIMED], [REC]]) {
      const pick = vi.fn();
      const opener = open(REC, { records, door: "globe", pick });
      mount();
      const found = within(screen.getByRole("group")).getAllByRole("menuitem");
      expect(found).toHaveLength(records.length);
      fireEvent.click(found[0]);
      expect(pick).toHaveBeenCalledWith(REC);
      expect(screen.queryByRole("menu")).toBeNull();
      expect(useTagMenu.getState().req).toBeNull();
      expect(document.activeElement).toBe(opener);
      cleanup();
    }
  });
});
