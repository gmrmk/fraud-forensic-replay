/**
 * Your paths, the investigator's saved paths on the Paths side of the left list: the rows, an open row,
 * Rename and Remove. Paths are made through the real marks store and
 * the memory backing; records are entities the real case lookup finds through the pivot data. A refusal is
 * made by replacing one store action with a function that answers it, never by a mock of the whole store.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { YourPaths } from "./YourPaths";
import { usePathSession } from "./path-session";
import { NOTE_TIME, SCENARIO } from "../notes/test-support";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import { resetUnsaved } from "../../lib/notes-io/unsaved";
import type { Entity } from "../../lib/entity";
import type { CustomPath, RecordRef } from "../../lib/marks/types";
import type { ScenarioNode } from "../../lib/scenarios";
import { fail, type Check } from "../../lib/notes/types";
import { PATH_WORDS } from "../../lib/tooltip-words/paths";
import { TipLayer, showTipAt } from "../ui/Tip";
import { useMarksStore } from "../../store/marks";
import { useNotesStore } from "../../store/notes";
import { usePivotData } from "../../store/pivot-data";
import { useSchema } from "../../store/schema";

const entity = (id: string, name: string, i: number, placed: boolean): Entity => ({
  id,
  kind: "stop",
  timestamp: NOTE_TIME + i * 60_000,
  coords: placed ? { lat: i < 3 ? 29.76 : 6.45, lng: i < 3 ? -95.37 : 3.47 } : null,
  fields: { land: i < 3 ? "US" : "NG" },
  displayMetadata: { primaryLabel: name, secondaryLabel: "", paletteKind: "stop", pivotableFields: [] },
});

/** Twelve records: three in one country, then nine in another, of which the fifth has no place. */
const ENTITIES: Entity[] = Array.from({ length: 12 }, (_, i) => entity(`rec-${i + 1}`, `Stop ${i + 1} name`, i, i !== 4));
const SCHEMA_NODE: ScenarioNode = { kind: "stop", label: "Stop", palette: "stop", source: "stop", country: "land" };
const ref = (n: number): RecordRef => ({ kind: "stop", id: `rec-${n}` });
const refs = (...ns: number[]): RecordRef[] => ns.map(ref);

async function makePath(stops: RecordRef[], name?: string): Promise<CustomPath> {
  const made = await act(async () => useMarksStore.getState().createPath(stops, name));
  if (!made.ok) throw new Error(`seed refused: ${made.code}`);
  return made.value;
}

/** Two saved paths: Path 1 of four stops, Path 2 of two. */
async function seedTwo(): Promise<{ one: CustomPath; two: CustomPath }> {
  const one = await makePath(refs(1, 2, 3, 4), "Path 1");
  const two = await makePath(refs(5, 6), "Path 2");
  return { one, two };
}

// The store actions a test replaces with a spy or a refusal, kept here so each test starts with the real ones.
const REAL_MARKS = {
  createPath: useMarksStore.getState().createPath,
  updatePath: useMarksStore.getState().updatePath,
  removePath: useMarksStore.getState().removePath,
};
const REAL_FORGET = usePathSession.getState().forget;

beforeEach(async () => {
  useMarksStore.setState(REAL_MARKS);
  usePathSession.setState({ forget: REAL_FORGET });
  resetNotesTransport();
  resetUnsaved();
  useNotesStore.getState().setBacking(null);
  useNotesStore.getState().clear();
  useMarksStore.getState().setBacking(null);
  useMarksStore.getState().clear();
  usePathSession.setState({ draft: null, hidden: [], chosen: null, shown: null, picked: null });
  usePivotData.setState({ entities: ENTITIES });
  useSchema.setState({ nodes: [SCHEMA_NODE] });
  startNotesTransport(true);
  await useNotesStore.getState().load(SCENARIO);
  await useMarksStore.getState().load(SCENARIO);
});

afterEach(() => {
  usePivotData.setState({ entities: [] });
  useSchema.setState({ nodes: [] });
});

const switchOf = (name: string) => screen.getByRole("button", { name: `Line of ${name}` });
const names = () => [...document.querySelectorAll("[data-path-row] [data-path-name]")].map((n) => n.textContent);
const rowOf = (name: string) => [...document.querySelectorAll<HTMLElement>("[data-path-row]")].find((r) => r.querySelector("[data-path-name]")?.textContent === name) as HTMLElement;

describe("YourPaths rows", () => {
  it("draws nothing when the scenario holds no saved path", () => {
    const { container } = render(<YourPaths />);
    expect(container.innerHTML).toBe("");
  });

  it("has one row and one square for each path, in seq order, and no heading and no lens", async () => {
    await seedTwo();
    const { container } = render(<YourPaths />);
    expect(names()).toEqual(["Path 1", "Path 2"]);
    const squares = screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed"));
    expect(squares.map((b) => b.getAttribute("aria-label"))).toEqual(["Line of Path 1", "Line of Path 2"]);
    expect(squares.every((b) => b.getAttribute("aria-pressed") === "true")).toBe(true);
    expect(squares.every((b) => (b.firstElementChild as HTMLElement).style.backgroundColor === "var(--text)")).toBe(true);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector('[data-glyph="lens"]')).toBeNull();
  });

  it("a row shows the countries of the stops, none twice in a row, and the miles of the legs that can be measured", async () => {
    await seedTwo();
    render(<YourPaths />);
    const part = (name: string, what: string) => rowOf(name).querySelector(`[data-${what}]`)?.textContent;
    expect(part("Path 1", "countries")).toBe("US, NG");
    expect(part("Path 1", "miles")).toBe("6,523 mi");
    // Its first stop has no place, so its one leg has no length.
    expect(part("Path 2", "countries")).toBe("NG");
    expect(part("Path 2", "miles")).toBe("");
  });

  it("a stop whose record is not in the data gives no country and no miles", async () => {
    await makePath([ref(1), { kind: "stop", id: "rec-gone" }], "Path 1");
    render(<YourPaths />);
    expect(rowOf("Path 1").querySelector("[data-countries]")?.textContent).toBe("US");
    expect(rowOf("Path 1").querySelector("[data-miles]")?.textContent).toBe("");
  });

  it("a press on a square hides that path for this visit, and a second press shows it again", async () => {
    const { one } = await seedTwo();
    render(<YourPaths />);
    fireEvent.click(switchOf("Path 1"));
    expect(usePathSession.getState().hidden).toEqual([one.id]);
    expect(switchOf("Path 1").getAttribute("aria-pressed")).toBe("false");
    expect(switchOf("Path 2").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(switchOf("Path 1"));
    expect(usePathSession.getState().hidden).toEqual([]);
  });

  it("the pointer or the focus on a row chooses that path, and leaving it or blurring chooses none", async () => {
    const { one, two } = await seedTwo();
    render(<YourPaths />);
    const line = rowOf("Path 1").parentElement as HTMLElement;
    fireEvent.pointerEnter(line);
    expect(usePathSession.getState().chosen).toBe(one.id);
    fireEvent.pointerLeave(line);
    expect(usePathSession.getState().chosen).toBeNull();
    fireEvent.focus(switchOf("Path 2"));
    expect(usePathSession.getState().chosen).toBe(two.id);
    fireEvent.blur(switchOf("Path 2"), { relatedTarget: document.body });
    expect(usePathSession.getState().chosen).toBeNull();
  });

  it("a side that goes while the pointer is on a row leaves no path chosen", async () => {
    const { one } = await seedTwo();
    const { unmount } = render(<YourPaths />);
    fireEvent.pointerEnter(rowOf("Path 1").parentElement as HTMLElement);
    expect(usePathSession.getState().chosen).toBe(one.id);
    unmount();
    expect(usePathSession.getState().chosen).toBeNull();
  });

  it("a row's tooltip says whose the path is", async () => {
    await seedTwo();
    render(<YourPaths />);
    expect(rowOf("Path 1").getAttribute("data-tip")).toBe("Path 1\nYour path, 4 stops.\nUS, NG\nPress to show its stops here and on the map.");
  });
});

describe("YourPaths, an open row", () => {
  it("is closed at first, and a press picks the path, turns it on and shows Rename, Remove and then its stops", async () => {
    const { one } = await seedTwo();
    usePathSession.setState({ hidden: [one.id] });
    render(<YourPaths />);
    expect(rowOf("Path 1").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    fireEvent.click(rowOf("Path 1"));
    expect(rowOf("Path 1").getAttribute("aria-expanded")).toBe("true");
    expect(usePathSession.getState()).toMatchObject({ picked: one.id, hidden: [] });
    const stops = [...document.querySelectorAll("li[data-block]")];
    expect(stops.map((li) => li.querySelector("[data-name]")?.textContent)).toEqual(["Stop 1 name", "Stop 2 name", "Stop 3 name", "Stop 4 name"]);
    expect(screen.getByRole("button", { name: "Remove" }).compareDocumentPosition(stops[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(rowOf("Path 1"));
    expect(usePathSession.getState().picked).toBeNull();
    expect(document.querySelector("li[data-block]")).toBeNull();
    expect(usePathSession.getState().hidden).toEqual([]);
  });

  it("is the path the side Yours shows too, and still is once it is closed", async () => {
    const { two } = await seedTwo();
    render(<YourPaths />);
    fireEvent.click(rowOf("Path 2"));
    expect(usePathSession.getState().shown).toBe(two.id);
    fireEvent.click(rowOf("Path 2"));
    expect(usePathSession.getState()).toMatchObject({ picked: null, shown: two.id });
  });

  // No leg of it can be measured, and its second stop still has its circle on the map.
  it("says the map also where the path has no miles", async () => {
    await seedTwo();
    render(<YourPaths />);
    expect(rowOf("Path 2").getAttribute("data-tip")).toContain("on the map.");
    expect(switchOf("Path 2").getAttribute("data-tip")).toContain("the map.");
  });

  it("says so where a stop's record is not in the data", async () => {
    await makePath([ref(1), { kind: "stop", id: "rec-gone" }], "Path 1");
    render(<YourPaths />);
    fireEvent.click(rowOf("Path 1"));
    expect([...document.querySelectorAll("li[data-block] [data-name]")].map((n) => n.textContent)).toEqual(["Stop 1 name", "Record not found"]);
  });

  it("a rename goes on while another path is opened", async () => {
    await seedTwo();
    render(<YourPaths />);
    fireEvent.click(rowOf("Path 1"));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Path name" }), { target: { value: "Half typed" } });
    fireEvent.click(rowOf("Path 2"));
    expect((screen.getByRole("textbox", { name: "Path name" }) as HTMLInputElement).value).toBe("Half typed");
  });
});

describe("YourPaths Rename", () => {
  async function openRename(): Promise<CustomPath> {
    const { one } = await seedTwo();
    render(<YourPaths />);
    fireEvent.click(rowOf("Path 1"));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    return one;
  }
  const field = () => screen.getByRole("textbox", { name: "Path name" }) as HTMLInputElement;
  const type = (v: string) => fireEvent.change(field(), { target: { value: v } });
  const save = () => screen.getByRole("button", { name: "Save" });

  it("Rename turns the name into a field named Path name that holds the name, with Save and Cancel in place of the two buttons", async () => {
    await openRename();
    expect(field().value).toBe("Path 1");
    expect(field().getAttribute("data-tip")).toBe(PATH_WORDS.tips.pathName);
    expect(document.activeElement).toBe(field());
    expect(save()).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("Save is disabled with an empty field, and the tooltip says why", async () => {
    await openRename();
    type("   ");
    expect(save().getAttribute("aria-disabled")).toBe("true");
    expect(save().getAttribute("data-tip")).toBe(PATH_WORDS.tips.nameEmpty);
    expect(save().style.color).toBe("var(--text-faint)");
  });

  it("Save is disabled for another path's name in other case, and a path may keep its own name", async () => {
    await openRename();
    type("pATh 2");
    expect(save().getAttribute("aria-disabled")).toBe("true");
    expect(save().getAttribute("data-tip")).toBe(PATH_WORDS.tips.nameTaken);
    type("PATH 1");
    expect(save().getAttribute("aria-disabled")).toBe("false");
    expect(save().getAttribute("data-tip")).toBe(PATH_WORDS.tips.save);
  });

  it("Enter saves through updatePath with the name made NFC and trimmed and the stops kept, and the row shows the new name", async () => {
    const one = await openRename();
    const real = useMarksStore.getState().updatePath;
    const spy = vi.fn(real);
    useMarksStore.setState({ updatePath: spy });
    // "Cafe" and a combining acute accent, padded: NFC makes it one letter, trim drops the padding.
    type(`  Caf${String.fromCodePoint(0x65, 0x301)}  `);
    await act(async () => {
      fireEvent.keyDown(field(), { key: "Enter" });
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(one.id, expect.any(Function));
    expect(spy.mock.calls[0][1](one)).toEqual({ name: `Caf${String.fromCodePoint(0xe9)}`, stops: one.stops });
    expect(useMarksStore.getState().paths[0].name).toBe(`Caf${String.fromCodePoint(0xe9)}`);
    expect(screen.queryByRole("textbox", { name: "Path name" })).toBeNull();
    expect(names()).toEqual([`Caf${String.fromCodePoint(0xe9)}`, "Path 2"]);
  });

  it("a save clears the chosen path: the field leaves with the focus in it, so no blur reaches the row", async () => {
    const one = await openRename();
    fireEvent.focus(field());
    expect(usePathSession.getState().chosen).toBe(one.id);
    type("Renamed");
    await act(async () => {
      fireEvent.keyDown(field(), { key: "Enter" });
    });
    expect(usePathSession.getState().chosen).toBeNull();
  });

  it("Enter does nothing while Save is disabled", async () => {
    await openRename();
    const spy = vi.fn(useMarksStore.getState().updatePath);
    useMarksStore.setState({ updatePath: spy });
    type("");
    await act(async () => {
      fireEvent.keyDown(field(), { key: "Enter" });
    });
    expect(spy).not.toHaveBeenCalled();
    expect(field()).toBeTruthy();
  });

  it("a refusal keeps the field and shows Not saved, its tooltip naming the reason", async () => {
    await openRename();
    const cases: [Parameters<typeof fail>[0], string][] = [
      ["card_number", PATH_WORDS.tips.cardNumber],
      ["too_long", PATH_WORDS.tips.nameTooLong],
      ["backing_failed", PATH_WORDS.tips.nameOther],
    ];
    for (const [code, words] of cases) {
      useMarksStore.setState({ updatePath: async (): Promise<Check<CustomPath>> => fail(code, "name") });
      type("Another");
      await act(async () => {
        fireEvent.click(save());
      });
      const line = screen.getByText("Not saved");
      expect(line.closest("[data-tip]")?.getAttribute("data-tip"), code).toBe(words);
      expect(field().value).toBe("Another");
    }
  });

  it("Cancel restores the row with the old name and puts the focus back on Rename", async () => {
    await openRename();
    type("Changed");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Path name" })).toBeNull();
    expect(rowOf("Path 1")).toBeTruthy();
    expect(useMarksStore.getState().paths[0].name).toBe("Path 1");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename" }));
  });
});

// The tooltip layer reads a control's words once, on the pointer's arrival. Save takes the place Rename stood,
// so a pointer that rests there meets Save with no new arrival, and its words must follow the field at once.
describe("YourPaths Save's tooltip follows the field", () => {
  async function openRename(): Promise<void> {
    await seedTwo();
    render(
      <>
        <YourPaths />
        <TipLayer />
      </>,
    );
    fireEvent.click(rowOf("Path 1"));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    // The stores load on real timers above; the tooltip's delays run on these.
    vi.useFakeTimers();
  }
  const field = () => screen.getByRole("textbox", { name: "Path name" }) as HTMLInputElement;
  const type = (v: string) => fireEvent.change(field(), { target: { value: v } });
  const save = () => screen.getByRole("button", { name: "Save" });
  const said = (): string | null => screen.queryByRole("tooltip")?.textContent ?? null;
  const settle = () =>
    act(() => {
      vi.advanceTimersByTime(300);
    });

  afterEach(() => {
    act(() => {
      // The map can hide only its own.
      showTipAt({ x: 0, y: 0 }, ["Reset"]);
      showTipAt(null);
    });
    vi.useRealTimers();
  });

  it("with the pointer resting on Save, emptying the field shows the reason at once, with no pointer event", async () => {
    await openRename();
    fireEvent.pointerOver(save());
    settle();
    expect(said()).toBe(PATH_WORDS.tips.save);
    type("");
    expect(said()).toBe(PATH_WORDS.tips.nameEmpty);
  });

  it("with the pointer on Save, another path's name and then a free name each show their words", async () => {
    await openRename();
    fireEvent.pointerOver(save());
    settle();
    type("pATh 2");
    expect(said()).toBe(PATH_WORDS.tips.nameTaken);
    type("A free name");
    expect(said()).toBe(PATH_WORDS.tips.save);
  });

  it("with the pointer never on Save, emptying the field opens no tooltip", async () => {
    await openRename();
    type("");
    settle();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("with the pointer gone from Save, a later change opens no tooltip", async () => {
    await openRename();
    fireEvent.pointerOver(save());
    settle();
    fireEvent.pointerOut(save(), { relatedTarget: document.body });
    fireEvent.pointerOver(document.body);
    settle();
    type("");
    settle();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("after Cancel and Rename again, the pointer is not taken to be on the new Save", async () => {
    await openRename();
    fireEvent.pointerOver(save());
    settle();
    // A press takes an open tooltip away (the layer hides on pointer down), as a real press would.
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Rename" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    type("");
    settle();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("YourPaths Remove", () => {
  async function openDetails(): Promise<CustomPath> {
    const { one } = await seedTwo();
    render(<YourPaths />);
    fireEvent.click(rowOf("Path 1"));
    return one;
  }

  it("Remove asks Remove this path? with Remove and Keep in place of the two buttons", async () => {
    await openDetails();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByText("Remove this path?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" }).getAttribute("data-tip")).toBe(PATH_WORDS.tips.removeConfirm);
    expect(screen.getByRole("button", { name: "Keep" }).getAttribute("data-tip")).toBe(PATH_WORDS.tips.keep);
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
  });

  it("the question stands on its own line, before the buttons, and not in their row", async () => {
    await openDetails();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const q = screen.getByText("Remove this path?");
    const confirm = screen.getByRole("button", { name: "Remove" });
    expect(q.parentElement).not.toBe(confirm.parentElement);
    expect(q.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(confirm.parentElement?.contains(screen.getByRole("button", { name: "Keep" }))).toBe(true);
  });

  it("the second Remove removes the path from the store, then the session forgets it, and the row goes", async () => {
    const one = await openDetails();
    fireEvent.click(switchOf("Path 1"));
    expect(usePathSession.getState().hidden).toEqual([one.id]);
    const forget = vi.fn(usePathSession.getState().forget);
    usePathSession.setState({ forget });
    const removed = vi.fn(useMarksStore.getState().removePath);
    useMarksStore.setState({ removePath: removed });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    });
    expect(removed).toHaveBeenCalledWith(one.id);
    expect(forget).toHaveBeenCalledWith(one.id);
    expect(removed.mock.invocationCallOrder[0]).toBeLessThan(forget.mock.invocationCallOrder[0]);
    expect(useMarksStore.getState().paths.map((p) => p.name)).toEqual(["Path 2"]);
    expect(usePathSession.getState().hidden).toEqual([]);
    expect(names()).not.toContain("Path 1");
  });

  it("after a confirmed Remove the focus goes to the side Paths, not to the page", async () => {
    await seedTwo();
    render(
      <div data-paths-side role="group" aria-label="Paths" tabIndex={-1}>
        <YourPaths />
      </div>,
    );
    fireEvent.click(rowOf("Path 1"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const confirm = screen.getByRole("button", { name: "Remove" });
    act(() => confirm.focus());
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(names()).not.toContain("Path 1");
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Paths" }));
  });

  it("Keep puts the two buttons back and removes nothing", async () => {
    await openDetails();
    const removed = vi.fn(useMarksStore.getState().removePath);
    useMarksStore.setState({ removePath: removed });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(removed).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Rename" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(screen.queryByText("Remove this path?")).toBeNull();
  });

  it("a refusal keeps the question and shows Not removed with its tooltip, and the session forgets nothing", async () => {
    const one = await openDetails();
    const forget = vi.fn(usePathSession.getState().forget);
    usePathSession.setState({ forget });
    useMarksStore.setState({ removePath: async (): Promise<Check<string>> => fail("backing_failed", "path") });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    });
    expect(screen.getByText("Remove this path?")).toBeTruthy();
    expect(screen.getByText("Not removed").closest("[data-tip]")?.getAttribute("data-tip")).toBe(PATH_WORDS.tips.notRemoved);
    expect(forget).not.toHaveBeenCalled();
    expect(useMarksStore.getState().paths.some((p) => p.id === one.id)).toBe(true);
  });
});

describe("YourPaths Rename of a path that another window has removed", () => {
  it("keeps the row, the typed name and Not saved, and Cancel takes the row away", async () => {
    const one = await makePath(refs(1, 2), "Path 1");
    render(
      <div data-paths-side role="group" tabIndex={-1} aria-label="Paths">
        <YourPaths />
      </div>,
    );
    fireEvent.click(rowOf("Path 1"));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Path name" }), { target: { value: "Lagos ring" } });
    await useMarksStore.getState().backing!.removePath(one.id);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(useMarksStore.getState().paths).toEqual([]);
    expect((screen.getByRole("textbox", { name: "Path name" }) as HTMLInputElement).value).toBe("Lagos ring");
    expect(screen.getByRole("status").textContent).toBe("Not saved");
    expect(screen.getByRole("status").getAttribute("data-tip")).toBe("Another window removed this path.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Path name" })).toBeNull();
    expect(names()).not.toContain("Path 1");
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Paths" }));
  });
});

describe("YourPaths Rename and the stops another window added", () => {
  it("Save writes the stops as they are stored, not as the row drew them", async () => {
    const one = await makePath(refs(1, 2), "Path 1");
    render(<YourPaths />);
    fireEvent.click(rowOf("Path 1"));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Path name" }), { target: { value: "Lagos ring" } });
    await useMarksStore.getState().backing!.updatePath(one.id, { name: "Path 1", stops: refs(1, 2, 3) });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(useMarksStore.getState().paths).toMatchObject([{ name: "Lagos ring", stops: refs(1, 2, 3) }]);
  });
});
