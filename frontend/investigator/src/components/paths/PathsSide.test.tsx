/**
 * The Paths side of the left list: the paths of the data by kind, the squares that switch their lines, a path
 * opened to its stops, and below them the investigator's own. The stores are the real ones. Nothing is laid out
 * here, so what scrolls and what an ellipsis cuts is seen in the built app only.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { PathsSide } from "./PathsSide";
import { usePathSession } from "./path-session";
import { dataPathId, type DataPath } from "../../lib/data-paths";
import type { Entity } from "../../lib/entity";
import { kindOnPanelVar } from "../../lib/entity-palette";
import { makePath } from "../../lib/notes/test-fixtures";
import type { ScenarioNode } from "../../lib/scenarios";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useMarksStore } from "../../store/marks";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTheme } from "../../store/theme";
import { COLOR_MODES, THEMES } from "../../theme/axes";
import { contrastRatio } from "../../theme/legibility";
import { resolvePalette } from "../../theme/resolve";

const T0 = Date.UTC(2026, 5, 1);
const KINDS = { fraud: true, auth: false, login: false, transfer: false };
const savedTheme = { theme: useTheme.getState().theme, color: useTheme.getState().color };

const event = (i: number): Entity => ({
  id: `e${i}`, kind: "console_signin", timestamp: T0 + i * 60_000, coords: { lat: 41.88, lng: -87.63 }, fields: {},
  displayMetadata: { primaryLabel: `Event ${i}`, secondaryLabel: "", paletteKind: "console_signin", pivotableFields: [] },
});

/** A path of the data; `name` is the value of its kind's field, "" for a kind that has one path. */
const dataPath = (kind: string, name: string, o: Partial<DataPath> & { stopCount?: number } = {}): DataPath => ({
  id: dataPathId(kind, name),
  scenario: "s",
  seq: 0,
  name: name || kind,
  stops: Array.from({ length: o.stopCount ?? 2 }, (_, i) => ({ kind: "console_signin", id: `e${i + 1}` })),
  kind,
  countries: o.countries ?? [],
  miles: o.miles === undefined ? 0 : o.miles,
});
const seats = (n: number): DataPath[] => Array.from({ length: n }, (_, i) => dataPath("console_signin", `seat-${i + 1}`));
const node = (kind: string, label: string, palette = "#7ee787"): ScenarioNode => ({ kind, label, palette, source: "sql" }) as ScenarioNode;

/** The list as App gives it: what a filter has left in, and the whole story's. */
const hold = (paths: DataPath[], all = paths) => useDataPaths.setState({ paths, all });
const on = (...kinds: string[]) => useLayers.setState({ pathKinds: { ...KINDS, fraud: false, ...Object.fromEntries(kinds.map((k) => [k, true])) } });

beforeEach(() => {
  usePathSession.setState({ draft: null, hidden: [], chosen: null, shown: null, picked: null, pointed: null });
  useMarksStore.setState({ paths: [], nodes: [], scenario: "s" });
  useSelection.setState({ selected: null });
  usePlayhead.setState({ playhead: T0 + 1_000 * 60_000, minTime: T0, maxTime: T0 + 1_000 * 60_000, isPlaying: false });
  usePivotData.getState().setPivotData({ transactions: [], logins: [], accountEvents: [], transfers: [], entities: Array.from({ length: 140 }, (_, i) => event(i + 1)) });
  useSchema.setState({ nodes: [node("console_signin", "Console login")] });
  useLayers.setState({ pathKinds: KINDS });
  hold([]);
});
afterEach(() => {
  act(() => useTheme.setState(savedTheme));
  useSchema.setState({ nodes: [] });
  useMarksStore.getState().clear();
});

const rows = () => [...document.querySelectorAll<HTMLButtonElement>("[data-path-row]")];
const row = (name: string) => rows().find((r) => r.querySelector("[data-path-name]")?.textContent === name) as HTMLButtonElement;
const names = () => rows().map((r) => r.querySelector("[data-path-name]")?.textContent);
const squares = () => [...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")];
const square = (name: string) => screen.getByRole("button", { name });
const pressed = (name: string) => square(name).getAttribute("aria-pressed");
const lit = () => {
  const { pathKinds } = useLayers.getState();
  const { hidden } = usePathSession.getState();
  return useDataPaths.getState().all.filter((p) => pathKinds[p.kind] && !hidden.includes(p.id)).map((p) => p.name);
};
const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("a row", () => {
  it("shows the name, the countries and the miles, whole in its tooltip, and nothing for a kind without places", () => {
    const long = "seat-with-a-name-that-is-far-longer-than-the-list-is-wide-0123456789";
    hold([dataPath("console_signin", long, { countries: ["JP", "NL", "JP"], miles: 11_549.6 }), dataPath("transfer", "", { miles: null })]);
    render(<PathsSide />);
    const one = row(long);
    expect(one.querySelector("[data-countries]")?.textContent).toBe("JP, NL, JP");
    expect(one.querySelector("[data-miles]")?.textContent).toBe("11,550 mi");
    expect(one.getAttribute("data-tip")).toBe(`${long}\n2 stops.\nJP, NL, JP\nPress to show its stops here and on the map.`);
    expect(one.getAttribute("aria-label")).toBe(`${long}, JP, NL, JP, 11,550 mi`);
    for (const part of ["[data-path-name]", "[data-countries]"]) expect(one.querySelector(part)?.classList.contains("truncate"), part).toBe(true);
    expect(row("transfer").querySelector("[data-miles]")?.textContent).toBe("");
  });

  it("says 0 mi for a path that never moves", () => {
    hold([dataPath("console_signin", "seat-1", { countries: ["US"], miles: 0 })]);
    render(<PathsSide />);
    expect(row("seat-1").querySelector("[data-miles]")?.textContent).toBe("0 mi");
  });

  it("opens to its stops on a press, turns its line on, and lets go on a second press", () => {
    on();
    hold([dataPath("auth", "")]);
    render(<PathsSide />);
    expect(row("auth").getAttribute("aria-expanded")).toBe("false");
    expect(row("auth").querySelector("[data-fold-mark]")?.getAttribute("data-fold-mark")).toBe("closed");
    fireEvent.click(row("auth"));
    expect(row("auth").getAttribute("aria-expanded")).toBe("true");
    expect(row("auth").querySelector("[data-fold-mark]")?.getAttribute("data-fold-mark")).toBe("open");
    expect(usePathSession.getState().picked).toBe("data:auth:");
    expect(lit()).toEqual(["auth"]);
    expect([...document.querySelectorAll("li[data-block] [data-name]")].map((n) => n.textContent)).toEqual(["Event 1", "Event 2"]);
    fireEvent.click(row("auth"));
    expect(usePathSession.getState().picked).toBeNull();
    expect(document.querySelectorAll("li[data-block]")).toHaveLength(0);
    expect(lit()).toEqual(["auth"]);
  });

  it("keeps one path open at a time, one of the investigator's included", () => {
    useMarksStore.setState({ paths: [makePath({ id: "p1", name: "Path 1", stops: [{ kind: "console_signin", id: "e1" }, { kind: "console_signin", id: "e2" }] })] });
    hold([dataPath("auth", ""), dataPath("login", "")]);
    render(<PathsSide />);
    const open = () => rows().filter((r) => r.getAttribute("aria-expanded") === "true").map((r) => r.querySelector("[data-path-name]")?.textContent);
    for (const name of ["auth", "login", "Path 1"]) {
      fireEvent.click(row(name));
      expect(open()).toEqual([name]);
    }
  });

  it("stays open while its square is off, so the square can turn the line on again", () => {
    on("auth");
    hold([dataPath("auth", "")]);
    render(<PathsSide />);
    fireEvent.click(row("auth"));
    fireEvent.click(square("Line of auth"));
    expect(lit()).toEqual([]);
    expect(row("auth").getAttribute("aria-expanded")).toBe("true");
  });

  it("opens the path that is picked elsewhere", () => {
    hold([dataPath("auth", "")]);
    render(<PathsSide />);
    act(() => usePathSession.getState().pick("data:auth:"));
    expect(row("auth").getAttribute("aria-expanded")).toBe("true");
  });
});

describe("the squares", () => {
  it("a kind with one path of its own name has one square, on the row, and no line above it", () => {
    on("auth");
    hold([dataPath("auth", "")]);
    render(<PathsSide />);
    expect(squares().map((s) => s.getAttribute("aria-label"))).toEqual(["Line of auth"]);
    expect(document.querySelector("[data-path-group]")).toBeNull();
    expect(pressed("Line of auth")).toBe("true");
    fireEvent.click(square("Line of auth"));
    expect(useLayers.getState().pathKinds.auth).toBe(false);
    expect(pressed("Line of auth")).toBe("false");
  });

  it("one path that is named after its value stands under its kind's name, whose square is the only one", () => {
    hold([dataPath("console_signin", "network-1")]);
    useSchema.setState({ nodes: [node("console_signin", "Network seen")] });
    render(<PathsSide />);
    expect(document.querySelector("[data-path-group]")?.textContent).toBe("Network Seen");
    expect(squares().map((s) => s.getAttribute("aria-label"))).toEqual(["Lines of Network seen"]);
  });

  it("a kind of two has a square for each, and the one above them is neither on nor off while one is off", () => {
    on("console_signin");
    hold(seats(2));
    render(<PathsSide />);
    expect(squares().map((s) => s.getAttribute("aria-label"))).toEqual(["Lines of Console login", "Line of seat-1", "Line of seat-2"]);
    fireEvent.click(square("Line of seat-1"));
    expect(lit()).toEqual(["seat-2"]);
    expect(pressed("Lines of Console login")).toBe("mixed");
    fireEvent.click(square("Lines of Console login"));
    expect(lit()).toEqual(["seat-1", "seat-2"]);
    expect(pressed("Lines of Console login")).toBe("true");
    fireEvent.click(square("Lines of Console login"));
    expect(lit()).toEqual([]);
    expect(pressed("Lines of Console login")).toBe("false");
  });

  it("a press on one line of a kind that is off brings no other line of it on", () => {
    on();
    hold(seats(3));
    render(<PathsSide />);
    fireEvent.click(square("Line of seat-2"));
    expect(lit()).toEqual(["seat-2"]);
  });

  // A row alone narrows what the globe can draw to one path. The kind's other paths come back when it ends.
  it("a path opened while its kind is narrowed to it brings no other line on when the filter goes", () => {
    on();
    const all = seats(3);
    hold([all[1]], all);
    render(<PathsSide />);
    expect(names()).toEqual(["seat-2"]);
    fireEvent.click(row("seat-2"));
    act(() => hold(all));
    expect(lit()).toEqual(["seat-2"]);
    expect(pressed("Line of seat-1")).toBe("false");
  });

  it("a kind narrowed under nine keeps the one square of its whole number", () => {
    on("console_signin");
    const all = seats(12);
    hold(all.slice(0, 2), all);
    render(<PathsSide />);
    expect(squares().map((s) => s.getAttribute("aria-label"))).toEqual(["Lines of Console login"]);
  });

  it("each says what it is and what a press does", () => {
    on("auth");
    hold([dataPath("auth", ""), dataPath("login", "")]);
    render(<PathsSide />);
    expect(square("Line of auth").getAttribute("data-tip")).toBe("Line of auth\nPress to hide from the map.");
    expect(square("Line of login").getAttribute("data-tip")).toBe("Line of login\nPress to show on the map.");
  });
});

describe("a path without a place", () => {
  it("is said to stand on the Timeline, by its row, its square and the square over its kind", () => {
    on();
    hold([dataPath("transfer", "", { miles: null }), dataPath("auth", "")]);
    render(<PathsSide />);
    expect(row("transfer").getAttribute("data-tip")).toBe("transfer\n2 stops.\nPress to show its stops here and on the Timeline.");
    expect(square("Line of transfer").getAttribute("data-tip")).toBe("Line of transfer\nPress to show on the Timeline.");
    expect(row("auth").getAttribute("data-tip")).toBe("auth\n2 stops.\nPress to show its stops here and on the map.");
    act(() => hold([dataPath("transfer", "a", { miles: null }), dataPath("transfer", "b", { miles: null })]));
    expect(square("Lines of transfer").getAttribute("data-tip")).toBe("Lines of transfer\nPress to show on the Timeline.");
  });
});

describe("a kind with more than eight paths", () => {
  it("shows its name with one square, eight rows without one, and Show 77 more, which shows all", () => {
    on("console_signin");
    hold(seats(85));
    render(<PathsSide />);
    expect(rows()).toHaveLength(8);
    expect(squares()).toHaveLength(1);
    const more = screen.getByRole("button", { name: "Show 77 more" });
    act(() => more.focus());
    fireEvent.click(more);
    expect(rows()).toHaveLength(85);
    expect(screen.queryByRole("button", { name: /^Show/ })).toBeNull();
    expect(document.activeElement).toBe(row("seat-9"));
  });

  it("eight paths have no such button", () => {
    hold(seats(8));
    render(<PathsSide />);
    expect(rows()).toHaveLength(8);
    expect(screen.queryByRole("button", { name: /^Show/ })).toBeNull();
  });

  it("shows all when the picked path stands under the eighth, and still does once it is let go", () => {
    hold(seats(12));
    usePathSession.setState({ picked: dataPathId("console_signin", "seat-11") });
    render(<PathsSide />);
    expect(row("seat-11").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(row("seat-11"));
    expect(rows()).toHaveLength(12);
  });
});

describe("the stops of a long path", () => {
  const stops = () => [...document.querySelectorAll<HTMLElement>("li[data-block]")].map((li) => li.querySelector("[data-name]")?.textContent);
  const at = (n: number) => act(() => usePlayhead.setState({ playhead: T0 + n * 60_000 }));

  it("begin two before the one the clock stands on, with a button at each end that brings the rest", () => {
    hold([dataPath("console_signin", "seat-1", { stopCount: 137 })]);
    at(70);
    render(<PathsSide />);
    fireEvent.click(row("seat-1"));
    expect(stops()).toHaveLength(50);
    expect([stops()[0], stops()[49]]).toEqual(["Event 68", "Event 117"]);
    // The line runs on past both ends of what is drawn.
    const rails = (i: number) => document.querySelectorAll("li[data-block]")[i].querySelectorAll("[data-yours-block] [data-rail]").length;
    expect([rails(0), rails(49)]).toEqual([2, 2]);
    fireEvent.click(screen.getByRole("button", { name: "Show 50 earlier" }));
    fireEvent.click(screen.getByRole("button", { name: "Show 17 earlier" }));
    expect(stops()[0]).toBe("Event 1");
    fireEvent.click(screen.getByRole("button", { name: "Show 20 later" }));
    expect(stops()).toHaveLength(137);
    expect(screen.queryByRole("button", { name: /^Show/ })).toBeNull();
  });

  it("say fifty while more than fifty are left, and the first new one takes the focus of a button that goes", () => {
    hold([dataPath("console_signin", "seat-1", { stopCount: 137 })]);
    at(137);
    render(<PathsSide />);
    fireEvent.click(row("seat-1"));
    expect(stops()).toEqual(["Event 135", "Event 136", "Event 137"]);
    fireEvent.click(screen.getByRole("button", { name: "Show 50 earlier" }));
    fireEvent.click(screen.getByRole("button", { name: "Show 50 earlier" }));
    const last = screen.getByRole("button", { name: "Show 34 earlier" });
    act(() => last.focus());
    fireEvent.click(last);
    expect(document.activeElement?.closest("li")?.querySelector("[data-name]")?.textContent).toBe("Event 34");
  });

  it("follow the clock and the selected record, and have one Tab stop", () => {
    hold([dataPath("console_signin", "seat-1", { stopCount: 137 })]);
    at(1);
    render(<PathsSide />);
    fireEvent.click(row("seat-1"));
    expect(stops()[49]).toBe("Event 50");
    at(60);
    expect(stops()).toContain("Event 60");
    // A press on a stop moves the clock to it as well.
    act(() => { at(130); useSelection.setState({ selected: { kind: "entity", entity: event(130) } }); });
    expect(document.querySelector('li [aria-current="true"]')?.closest("li")?.querySelector("[data-name]")?.textContent).toBe("Event 130");
    expect(document.querySelectorAll('li [data-head][tabindex="0"]')).toHaveLength(1);
  });

  it("stay round the clock when it moves on from the stop that was pressed", () => {
    hold([dataPath("console_signin", "seat-1", { stopCount: 137 })]);
    at(91);
    render(<PathsSide />);
    fireEvent.click(row("seat-1"));
    act(() => useSelection.setState({ selected: { kind: "entity", entity: event(91) } }));
    at(1);
    expect([stops()[0], stops().at(-1)]).toEqual(["Event 1", "Event 50"]);
  });

  it("do not say the name of the row again: a stop is what comes after it, and its words by hover are whole", () => {
    const named = (i: number, primaryLabel: string): Entity => ({ ...event(i), displayMetadata: { ...event(i).displayMetadata, primaryLabel } });
    usePivotData.setState({ entities: [named(1, "key-A, net-102"), named(2, "key-A"), named(3, "key-AB, net-104")] });
    hold([dataPath("console_signin", "key-A", { stopCount: 3 })]);
    render(<PathsSide />);
    fireEvent.click(row("key-A"));
    const heads = [...document.querySelectorAll("li[data-block] [data-name]")];
    expect(heads.map((n) => n.textContent)).toEqual(["net-102", "key-A", "key-AB, net-104"]);
    expect(heads[0].closest("button")?.getAttribute("data-tip")).toContain("Console login: key-A, net-102");
  });

  it("begin with the city where the manifest names the field, and drop the name of the row wherever it stands", () => {
    const { nodes } = useSchema.getState();
    useSchema.setState({ nodes: [{ kind: "console_signin", label: "Console login", palette: "#fff", source: "json", city: "city" }] });
    const placed = (i: number, primaryLabel: string, city: unknown): Entity => ({ ...event(i), fields: { city }, displayMetadata: { ...event(i).displayMetadata, primaryLabel } });
    usePivotData.setState({ entities: [placed(1, "key-A, net-102", "Frankfurt"), placed(2, "success, key-A", " Warsaw "), placed(3, "key-A, net-104", null)] });
    hold([dataPath("console_signin", "key-A", { stopCount: 3 })]);
    render(<PathsSide />);
    fireEvent.click(row("key-A"));
    expect(stops()).toEqual(["Frankfurt, net-102", "Warsaw, success", "net-104"]);
    act(() => useSchema.setState({ nodes }));
  });

  it("stand without a head of their own and without a list that scrolls inside the list", () => {
    hold([dataPath("console_signin", "seat-1")]);
    render(<PathsSide />);
    fireEvent.click(row("seat-1"));
    expect(document.querySelector("[data-yours-path], [data-yours-scroll], [data-yours-more]")).toBeNull();
  });
});

describe("the side as a whole", () => {
  it("holds the paths of the data, then the investigator's own, then Join pinned, with no heading, no line and no lens", () => {
    usePivotData.setState({ entities: [event(1), event(2)] });
    useMarksStore.setState({
      paths: [makePath({ name: "Pump to Lekki" })],
      nodes: [1, 2].map((i) => ({ scenario: "s", record: { kind: event(i).kind, id: event(i).id }, pinned: true, disposition: null })) as never,
    });
    hold([dataPath("auth", "")]);
    const { container } = render(<PathsSide />);
    expect(names()).toEqual(["auth", "Pump to Lekki"]);
    expect(after(row("Pump to Lekki"), screen.getByRole("button", { name: /^Join pinned/ }))).toBe(true);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(container.querySelector('[data-glyph="lens"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "New path" })).toBeNull();
    expect(container.textContent).not.toMatch(/case/i);
  });

  it("says No paths while there is none of either sort", () => {
    render(<PathsSide />);
    expect(screen.getByText("No paths")).toBeTruthy();
    act(() => useMarksStore.setState({ paths: [makePath()] }));
    expect(screen.queryByText("No paths")).toBeNull();
    act(() => { useMarksStore.setState({ paths: [] }); hold([dataPath("auth", "")]); });
    expect(screen.queryByText("No paths")).toBeNull();
  });

  // The list has no dialog round it, so the side itself has to be able to hold the focus.
  it("can take the focus as a whole, under the name Paths", () => {
    render(<PathsSide />);
    const side = screen.getByRole("group", { name: "Paths" });
    side.focus();
    expect(document.activeElement).toBe(side);
    // No stylesheet runs here: the ring drawn inside, which the list would else clip, and the shade at the foot.
    expect(side).toHaveClass("foot-cue", "focus-visible:![outline-offset:-2px]");
  });

  it("holds the focus after a saved path is removed, and after Cancel on one that another window removed", async () => {
    const path = { id: "p1", scenario: "s", name: "Path 1", seq: 1, stops: [] };
    const removePath = useMarksStore.getState().removePath;
    useMarksStore.setState({
      paths: [path],
      removePath: async (id) => { useMarksStore.setState({ paths: [] }); return { ok: true, value: id }; },
    });
    render(<PathsSide />);
    const side = screen.getByRole("group", { name: "Paths" });
    const press = (name: string) => fireEvent.click(within(side).getByRole("button", { name }));
    fireEvent.click(row("Path 1"));
    press("Remove");
    await act(async () => { press("Remove"); });
    expect(document.activeElement).toBe(side);
    act(() => useMarksStore.setState({ paths: [path] }));
    fireEvent.click(row("Path 1"));
    press("Rename");
    act(() => useMarksStore.setState({ paths: [] }));
    press("Cancel");
    expect(document.activeElement).toBe(side);
    useMarksStore.setState({ removePath });
  });

  it("fades nothing: a line that is off reads as off through its ring", () => {
    on();
    hold([dataPath("fraud", ""), ...seats(2)]);
    const { container } = render(<PathsSide />);
    const faded = [...container.querySelectorAll<HTMLElement>("*")].filter(
      (el) => [...el.classList].some((c) => /(^|:)opacity-/.test(c)) || el.style.opacity !== "",
    );
    expect(faded.map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
  });
});

describe("the colour of a square", () => {
  const fill = (name: string) => square(name).querySelector("[aria-hidden]") as HTMLElement;
  const story = (kind: string, label: string, palette: string) => {
    useSchema.setState({ nodes: [node(kind, label, palette)] });
    on(kind);
    hold([dataPath(kind, "", {}), dataPath(kind, "x")]);
  };
  const lines = "Lines of Console login";

  it("is the on-panel colour of a built-in kind when on, and a ring when off", () => {
    const kinds = ["fraud", "auth", "login", "transfer"];
    useSchema.setState({ nodes: [] });
    on(...kinds);
    hold(kinds.map((k) => dataPath(k, "")));
    render(<PathsSide />);
    for (const k of kinds) expect(fill(`Line of ${k}`).style.backgroundColor, k).toBe(`var(${kindOnPanelVar(k)})`);
    // The kinds do not all share one slot, so the loop above tells them apart.
    expect(new Set(kinds.map(kindOnPanelVar)).size).toBeGreaterThan(1);
    fireEvent.click(square("Line of auth"));
    expect(fill("Line of auth").classList.contains("border-dim")).toBe(true);
    expect(fill("Line of auth").style.backgroundColor).toBe("");
  });

  it("is a story's declared colour where that reads on the list", () => {
    useTheme.setState({ theme: "dark", color: "neon" });
    story("shipment", "Shipment", "#ffb347");
    render(<PathsSide />);
    expect(fill("Lines of Shipment").style.backgroundColor).toMatch(/#ffb347|rgb\(255, 179, 71\)/i);
  });

  it("steps a declared colour to 3 to 1 on the list in every theme and colour scheme", () => {
    const rgbOf = (css: string): [number, number, number] => {
      const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(css);
      const m = hex ?? /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
      if (!m) throw new Error(`unparsed colour ${css}`);
      return [1, 2, 3].map((i) => (hex ? parseInt(m[i], 16) : Number(m[i])) / 255) as [number, number, number];
    };
    const failures: string[] = [];
    story("console_signin", "Console login", "#7ee787");
    for (const theme of THEMES) {
      for (const color of COLOR_MODES) {
        useTheme.setState({ theme, color });
        const { unmount } = render(<PathsSide />);
        const css = fill(lines).style.backgroundColor;
        const surface = resolvePalette(theme, color).material.panelBase.split(/\s+/).map((n) => Number(n) / 255) as [number, number, number];
        const c = contrastRatio(rgbOf(css), surface);
        if (c < 3) failures.push(`${theme}.${color} ${css} ${c.toFixed(2)}:1`);
        unmount();
      }
    }
    expect(failures).toEqual([]);
  });

  // The manifest is the real one, so its declared colours are the ones the map draws.
  it("is a story's own mark in the live theme and scheme, and follows a switch", () => {
    const hexOf = (css: string): string => {
      if (css.startsWith("#")) return css.toLowerCase();
      const m = css.match(/\d+/g) ?? [];
      return `#${m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
    };
    const platform = Object.values(
      import.meta.glob<string>("../../../../../backend/scenarios/*.scenario.json", { query: "?raw", import: "default", eager: true }),
    )
      .map((raw) => JSON.parse(raw) as { id: string; nodes: ScenarioNode[] })
      .find((m) => m.id === "platform-access")!.nodes;
    on("console_signin");
    hold([dataPath("console_signin", "", {}), dataPath("console_signin", "x")]);
    useSchema.setState({ nodes: platform });
    useTheme.setState({ theme: "light", color: "neon" });
    render(<PathsSide />);
    const now = () => hexOf(fill(lines).style.backgroundColor);
    expect(now()).toBe("#198522");
    act(() => useTheme.setState({ theme: "light", color: "deuteranopia" }));
    expect(now()).toBe("#29250a");
    act(() => useTheme.setState({ theme: "dark", color: "neon" }));
    expect(now()).toBe("#7ee787");
  });
});
