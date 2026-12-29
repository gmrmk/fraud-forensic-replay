import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { NarrativeLog } from "./NarrativeLog";
import { useLayers } from "../store/layers";
import { usePlayhead } from "../store/playhead";
import { usePivotData } from "../store/pivot-data";
import { usePivotStore } from "../store/pivot";
import { useSelection } from "../store/selection";
import { useTagMenu } from "../store/tag-menu";
import { useSolo } from "../store/solo";
import { useSchema } from "../store/schema";
import { relatedEntities } from "../lib/matches";
import type { AccountEvent, Transaction, Transfer } from "../types";
import { useClockForm } from "../store/clock-form";
import { useLeftList } from "../store/left-list";
import { useMatches } from "../store/matches";
import { usePathSession } from "./paths/path-session";
import { PATH_WORDS } from "../lib/tooltip-words/paths";
import { useMarksStore } from "../store/marks";
import { useNotesStore } from "../store/notes";
import { MARK_LIMITS, type CustomPath } from "../lib/marks/types";

vi.mock("../lib/matches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/matches")>();
  return { ...actual, relatedEntities: vi.fn(actual.relatedEntities) };
});

function tx(id: string, iso: string, fraud = 0): Transaction {
  return {
    id, timestamp: iso, is_fraud: fraud, amount: 50, merchant_name: `M-${id}`,
    merchant_country: "US", mcc: "5411", merchant_lat: 29.7, merchant_lng: -95.4,
    card_id: "c1", account_id: "a1", category: "grocery", is_card_present: 1,
    balance_after: 0, auth_response_code: "00", pos_entry_mode: "05",
    network_ref_number: "n", terminal_id: "t", acquirer: "acq",
    auth_source: "card_present", risk_score: 100, is_3ds: 0, currency: "USD",
  };
}

const T0 = Date.parse("2026-05-14T20:00:00Z");

beforeEach(() => {
  useLeftList.setState({ side: null, folded: false });
  useMatches.setState({ active: null });
  usePathSession.setState({ draft: null });
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSelection.setState({ selected: null });
  const txs = Array.from({ length: 10 }, (_, i) =>
    tx(`t${i}`, new Date(T0 + i * 60_000).toISOString(), i === 9 ? 1 : 0)
  );
  usePivotData.getState().setPivotData({
    transactions: txs, logins: [], accountEvents: [], transfers: [], entities: [],
  });
  usePlayhead.setState({
    playhead: T0 + 8 * 60_000, minTime: T0, maxTime: T0 + 9 * 60_000, isPlaying: true,
  });
});

describe("NarrativeLog rail", () => {
  it("shows at most the last 8 events at or before the playhead", () => {
    render(<NarrativeLog lookup={() => null} />);
    // events t0..t8 are <= playhead (9 events) → only the latest 8 render;
    // t9 (after playhead) and t0 (9th-newest) do not.
    expect(screen.queryByText(/M-t9/)).toBeNull();
    expect(screen.queryByText(/M-t0/)).toBeNull();
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });

  it("keeps the visible rows and count work stable until the playhead crosses an event", () => {
    render(<NarrativeLog lookup={() => null} />);
    const initialLabels = screen.getAllByText(/M-t\d/).map((node) => node.textContent);
    const relatedEntitiesMock = vi.mocked(relatedEntities);
    relatedEntitiesMock.mockClear();

    act(() => {
      usePlayhead.setState({ playhead: T0 + 8 * 60_000 + 30_000 });
    });

    expect(screen.getAllByText(/M-t\d/).map((node) => node.textContent)).toEqual(initialLabels);
    expect(relatedEntitiesMock).not.toHaveBeenCalled();

    act(() => {
      usePlayhead.setState({ playhead: T0 + 9 * 60_000 });
    });

    expect(screen.getByText(/M-t9/)).toBeInTheDocument();
    expect(screen.queryByText(/M-t1/)).toBeNull();
    expect(relatedEntitiesMock).toHaveBeenCalled();
  });

  it("row click pauses playback and selects the entity", () => {
    render(<NarrativeLog lookup={() => null} />);
    fireEvent.click(screen.getByText(/M-t8/));
    expect(usePlayhead.getState().isPlaying).toBe(false);
    expect(useSelection.getState().selected?.kind).toBe("auth");
  });

  it("collapse control folds the rail", () => {
    render(<NarrativeLog lookup={() => null} />);
    fireEvent.click(screen.getByLabelText("Fold the list"));
    expect(screen.queryByText(/M-t8/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Open the list"));
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });

  // Every fixture swipe has mcc 5411, so that count is of every event and is not red.
  const COUNT = /Open matches for mcc=5411/;
  const point = () => fireEvent.mouseEnter(screen.getByText(/M-t8/).closest('[role="button"]') as HTMLElement);

  it("every row shows its counts, and the pointer adds none", () => {
    render(<NarrativeLog lookup={() => null} />);
    expect(screen.getAllByLabelText(COUNT)).toHaveLength(8);
    for (const count of screen.getAllByLabelText(COUNT)) expect(count).toHaveAttribute("data-tone", "cyan");
    point();
    expect(screen.getAllByLabelText(COUNT)).toHaveLength(8);
  });

  it("a fraud row says the story's word for it in the alarm's colour, and an ordinary purchase says nothing", () => {
    useSchema.getState().setNodes([{ kind: "fraud", label: "Fraud" }] as never);
    usePlayhead.setState({ playhead: T0 + 9 * 60_000 });
    render(<NarrativeLog lookup={() => null} />);
    const stateOf = (text: RegExp) => screen.getByText(text).closest('[role="button"]')!.querySelector("[data-state]")!;
    expect(stateOf(/M-t9/).textContent).toBe("Fraud");
    expect(stateOf(/M-t9/).className).toContain("--alarm-on-panel");
    expect(stateOf(/M-t8/).textContent).toBe("");
    useSchema.getState().setNodes([]);
  });
});

// The Layers switches (C3 c, C5 b): the rows follow the one function, so a switched-off kind leaves the
// rail.
describe("NarrativeLog: a count of a row", () => {
  const countOf = (row: RegExp, field: string) =>
    within(screen.getByText(row).closest<HTMLElement>('[role="button"]')!).getByLabelText(new RegExp(`^Open matches for ${field}=`));

  it("opens the Matches of its value, no window, and selects no row", () => {
    render(<NarrativeLog lookup={() => null} />);
    fireEvent.click(countOf(/M-t6/, "mcc"));
    expect(useMatches.getState().active).toEqual({ mode: "field", field: "mcc", value: "5411" });
    expect(usePivotStore.getState().windows).toEqual([]);
    expect(useSelection.getState().selected).toBeNull();
  });

  it("says how many rows its Matches lists, with the story's own records that hold the value", () => {
    const own = {
      id: "k1", kind: "ticket", timestamp: T0, coords: null, fields: { mcc: "5411" },
      displayMetadata: { primaryLabel: "k1", secondaryLabel: "", pivotableFields: ["mcc"] },
    };
    usePivotData.setState({ entities: [own as never] });
    render(<NarrativeLog lookup={() => null} />);
    expect(countOf(/M-t6/, "mcc")).toHaveTextContent("×11");
    fireEvent.click(countOf(/M-t6/, "mcc"));
    expect(screen.getByText("11 matches")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-match-key]")).toHaveLength(11);
  });

  it("takes the focus back when its Matches closes, and the list stands where it stood", () => {
    const { container } = render(<NarrativeLog lookup={() => null} />);
    const list = () => container.querySelector<HTMLElement>("[data-narrative-columns]")!;
    list().scrollTop = 40;
    countOf(/M-t3/, "merchant_country").focus();
    fireEvent.click(countOf(/M-t3/, "merchant_country"));
    expect(document.activeElement).toBe(container.querySelector("[data-match-list] [data-close]"));
    fireEvent.click(document.activeElement!);
    expect(list().scrollTop).toBe(40);
    expect(document.activeElement).toBe(countOf(/M-t3/, "merchant_country"));
  });

  it("gives the focus to no count of an earlier opening, in a browser that gives a pressed button none", () => {
    render(<NarrativeLog lookup={() => null} />);
    const cross = () => document.querySelector("[data-match-list] [data-close]")!;
    fireEvent.click(countOf(/M-t3/, "merchant_country"));
    fireEvent.click(cross());
    expect(document.activeElement).toBe(countOf(/M-t3/, "merchant_country"));
    act(() => (document.activeElement as HTMLElement).blur());
    act(() => useMatches.getState().open("mcc", "5411"));
    fireEvent.click(cross());
    expect(document.activeElement).toBe(document.querySelector('aside [role="button"][tabindex="0"]'));
  });

  it("leaves the list at its top when the clock has moved to other rows since", () => {
    const { container } = render(<NarrativeLog lookup={() => null} />);
    const list = () => container.querySelector<HTMLElement>("[data-narrative-columns]")!;
    list().scrollTop = 40;
    fireEvent.click(countOf(/M-t3/, "mcc"));
    act(() => usePlayhead.setState({ playhead: T0 + 5 * 60_000 }));
    act(() => useMatches.getState().close());
    expect(list().scrollTop).toBe(0);
  });
});

describe("NarrativeLog: the Layers switches", () => {
  const SIGN_INS = [{ id: "l1", timestamp: new Date(T0 + 2 * 60_000).toISOString(), device_fp: "dev-visible", session_id: "S1", account_id: "a1", ip_lat: 1, ip_lng: 2, outcome: "success" }];

  beforeEach(() => {
    useLayers.setState({ showAuths: true, showLogins: true, hiddenKinds: [], hiddenValues: {} });
    useSelection.setState({ selected: null });
  });
  afterEach(() => {
    useLayers.setState({ showAuths: true, showLogins: true, hiddenKinds: [], hiddenValues: {} });
  });

  it("draws the rail with every switch on", () => {
    render(<NarrativeLog lookup={() => null} />);
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });

  it("keeps the list, with no row, while Authorizations is off and every row is a transaction", () => {
    useLayers.setState({ showAuths: false });
    const { container } = render(<NarrativeLog lookup={() => null} />);
    expect(container.querySelector("aside")).not.toBeNull();
    expect(screen.queryByText(/M-t8/)).toBeNull();
  });

  it("leaves the sign-in rows out while Logins is off, and keeps the transaction rows", () => {
    usePivotData.getState().setPivotData({
      transactions: Array.from({ length: 10 }, (_, i) => tx(`t${i}`, new Date(T0 + i * 60_000).toISOString(), i === 9 ? 1 : 0)),
      logins: SIGN_INS as never, accountEvents: [], transfers: [], entities: [],
    });
    const { unmount } = render(<NarrativeLog lookup={() => null} />);
    expect(screen.getByText("dev-visible")).toBeInTheDocument();
    unmount();
    useLayers.setState({ showLogins: false });
    render(<NarrativeLog lookup={() => null} />);
    expect(screen.queryByText("dev-visible")).toBeNull();
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });

  it("gives the rows back when the switch is turned on again", () => {
    useLayers.setState({ showAuths: false });
    const { rerender } = render(<NarrativeLog lookup={() => null} />);
    expect(screen.queryByText(/M-t8/)).toBeNull();
    act(() => useLayers.setState({ showAuths: true }));
    rerender(<NarrativeLog lookup={() => null} />);
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });
});

describe("NarrativeLog time words", () => {
  // Five instants in Houston time: just after midnight, morning, noon, afternoon, late evening.
  const INSTANTS = [
    "2026-05-15T05:05:00Z", // 12:05 AM
    "2026-05-15T14:07:00Z", // 9:07 AM
    "2026-05-15T17:00:00Z", // 12:00 PM
    "2026-05-15T20:30:00Z", // 3:30 PM
    "2026-05-16T04:59:00Z", // 11:59 PM
  ];

  function setUpFive() {
    const txs = INSTANTS.map((iso, i) => tx(`w${i}`, iso));
    usePivotData.getState().setPivotData({
      transactions: txs, logins: [], accountEvents: [], transfers: [], entities: [],
    });
    usePlayhead.setState({
      playhead: Date.parse(INSTANTS[4]) + 1000,
      minTime: Date.parse(INSTANTS[0]),
      maxTime: Date.parse(INSTANTS[4]) + 60_000,
      isPlaying: false,
    });
  }

  // The words the log printed before the formatter was built once: `toLocaleTimeString` called
  // at every row. Computed here, before the render, with the old call.
  function oldWords(iso: string): string {
    return new Date(iso).toLocaleTimeString("en-US", {
      timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", hour12: true,
    });
  }

  it("prints the same words as the per-row toLocaleTimeString call for five instants", () => {
    setUpFive();
    const want = INSTANTS.map(oldWords);
    const { container } = render(<NarrativeLog lookup={() => null} />);
    const printed = Array.from(container.querySelectorAll("[data-time]")).map((el) => el.textContent);
    // Newest first: the log lists the last events at or before the playhead, latest on top.
    expect(printed).toEqual([...want].reverse());
  });

  it("calls no toLocaleTimeString while it renders its rows", () => {
    setUpFive();
    const spy = vi.spyOn(Date.prototype, "toLocaleTimeString");
    render(<NarrativeLog lookup={() => null} />);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("NarrativeLog height", () => {
  // The log's cap follows the bar: it keeps today's 60vh and subtracts the bottom stack the way
  // the Inspector does (Inspector.tsx:47-49). 87 px is the log's 12 px top offset, its 68 px
  // margin and a 7 px gap, where the Inspector's 19 px is 12 and 7. The window's height and the
  // stack go through the text-size scale: 0.6 of --vh-c is 60vh and --vh-c less --bottom-stack-c
  // is the window less the stack, both at 100 percent.
  it("caps its height at 60vh and at the window less the bottom stack", () => {
    const { container } = render(<NarrativeLog lookup={() => null} />);
    const aside = container.querySelector("aside");
    expect(aside).not.toBeNull();
    expect(aside!.className).toContain(
      "max-h-[min(calc(var(--vh-c)_*_0.6),calc(var(--vh-c)_-_var(--bottom-stack-c)_-_87px))]",
    );
    // Neither cap may stand alone: a bare 60vh or 0.6 of the window ignores the stack.
    expect(aside!.className).not.toContain("max-h-[60vh]");
    expect(aside!.className).not.toContain("max-h-[calc(var(--vh-c)_*_0.6)]");
  });
});

describe("NarrativeLog refused money", () => {
  function renderOne(code: string) {
    usePivotData.getState().setPivotData({
      transactions: [{ ...tx("x", new Date(T0).toISOString()), amount: 1580.4, auth_response_code: code }],
      logins: [], accountEvents: [], transfers: [], entities: [],
    });
    return render(<NarrativeLog lookup={() => null} />).container;
  }

  it("strikes a declined amount and says declined", () => {
    const container = renderOne("05");
    expect(container.querySelector("[data-amount] s")?.textContent).toBe("$1,580.40");
    expect(container.querySelector("[data-state]")?.textContent).toBe("Declined");
  });

  it("names the merchant in full and says declined in the row's hover text", () => {
    const row = renderOne("05").querySelector('[role="button"]');
    expect(row?.getAttribute("data-tip")).toBe("M-x\n$1,580.40 declined");
  });

  it("leaves an approved amount unmarked", () => {
    const container = renderOne("00");
    expect(container.querySelector("s")).toBeNull();
    expect(container.querySelector("[data-amount]")?.textContent).toBe("$1,580.40");
    expect(container.querySelector("[data-state]")?.textContent).toBe("");
  });
});

describe("NarrativeLog: a right press on a row", () => {
  it("opens the menu on the row's record", () => {
    useTagMenu.setState({ req: null });
    render(<NarrativeLog lookup={() => null} />);
    const row = screen.getByText(/M-t8/).closest('[role="button"]') as HTMLElement;
    // false: the browser's own menu is held back. The keyboard's menu key sends the same event.
    expect(fireEvent.contextMenu(row)).toBe(false);
    const req = useTagMenu.getState().req;
    expect(req?.records).toEqual([{ kind: "auth", id: "t8" }]);
    expect(req?.door).toBe("row");
    expect(req?.opener === row).toBe(true);
    // A purchase that the story marks as fraud is the same kind of record.
    act(() => usePlayhead.setState({ playhead: T0 + 9 * 60_000 }));
    fireEvent.contextMenu(screen.getByText(/M-t9/).closest('[role="button"]') as HTMLElement);
    expect(useTagMenu.getState().req?.records).toEqual([{ kind: "auth", id: "t9" }]);
  });
});

describe("NarrativeLog: one row of the bar alone", () => {
  afterEach(() => act(() => useSolo.getState().clear()));

  it("lists that row's events only, and all again when the row is let go", () => {
    render(<NarrativeLog lookup={() => null} />);
    act(() => useSolo.getState().toggle("merchant_name", "M-t3"));
    expect(screen.getAllByText(/M-t\d/)).toHaveLength(1);
    expect(screen.getByText(/M-t3/)).toBeInTheDocument();
    act(() => useSolo.getState().clear());
    expect(screen.getAllByText(/M-t\d/)).toHaveLength(8);
  });

  it("has no row while nothing of that row has happened yet", () => {
    act(() => useSolo.getState().toggle("merchant_name", "M-t9"));
    const { container } = render(<NarrativeLog lookup={() => null} />);
    expect(container.querySelector("aside")).not.toBeNull();
    expect(screen.queryAllByText(/M-t\d/)).toHaveLength(0);
  });
});

// The head holds the sides, the fold, and New path while the side is Paths. The list stands in every story.
describe("NarrativeLog: the sides of the list", () => {
  const names = () => [...document.querySelectorAll("[data-sides] button")].map((b) => b.textContent);
  const pressed = () => document.querySelector("[data-sides] [aria-pressed='true']")?.textContent;
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const newPath = () => document.querySelector<HTMLButtonElement>("[data-new-path]");
  const noHistory = () => act(() => usePivotData.getState().setPivotData({ transactions: [], logins: [], accountEvents: [], transfers: [], entities: [] }));

  it("names Activity history, Paths and Yours, and opens on Activity history where the story has events of that list", () => {
    render(<NarrativeLog lookup={() => null} />);
    expect(names()).toEqual(["Activity History", "Paths", "Yours"]);
    expect(pressed()).toBe("Activity History");
    expect(newPath()).toBeNull();
  });

  it("in a story without them names Paths and Yours and opens on Paths", () => {
    noHistory();
    render(<NarrativeLog lookup={() => null} />);
    expect(names()).toEqual(["Paths", "Yours"]);
    expect(pressed()).toBe("Paths");
    expect(screen.queryByText("Activity History")).toBeNull();
  });

  it("keeps Activity history while the playhead stands before the first event", () => {
    act(() => usePlayhead.setState({ playhead: T0 - 1 }));
    render(<NarrativeLog lookup={() => null} />);
    expect(pressed()).toBe("Activity History");
  });

  it("draws New path on the line of the sides while the side is Paths, and on no other side", () => {
    render(<NarrativeLog lookup={() => null} />);
    press("Paths");
    expect(useLeftList.getState().side).toBe("paths");
    // The side under the head is the only way to the path switches.
    expect(document.querySelector("[data-paths-side]")).not.toBeNull();
    expect(newPath()?.textContent).toBe("New path");
    expect(newPath()?.parentElement?.parentElement).toBe(document.querySelector("[data-sides]")?.parentElement);
    expect(screen.queryByText(/M-t8/)).toBeNull();
    press("Yours");
    expect(useLeftList.getState().side).toBe("yours");
    expect(newPath()).toBeNull();
    press("Activity History");
    expect(useLeftList.getState().side).toBe("story");
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });

  it("offers a first note while Yours is empty: at the clock's time, about the selected record", () => {
    useNotesStore.setState({ scenario: "card-fraud", notes: [] });
    useSelection.setState({ selected: { kind: "auth", tx: tx("t3", new Date(T0).toISOString()) } });
    render(<NarrativeLog lookup={() => null} />);
    press("Yours");
    press("Add a note at the playhead.");
    expect(usePivotStore.getState().windows).toMatchObject([
      { kind: "note", noteId: null, seed: { scenario: "card-fraud", time: T0 + 8 * 60_000, link: { kind: "auth", id: "t3" } } },
    ]);
    act(() => useNotesStore.setState({ scenario: null }));
    expect(screen.getByRole("button", { name: "Add a note at the playhead." })).toBeDisabled();
  });

  it("starts a draft at New path, and says why it cannot while one is open", () => {
    render(<NarrativeLog lookup={() => null} />);
    press("Paths");
    fireEvent.click(newPath()!);
    expect(usePathSession.getState().draft?.name).toBe("Path 1");
    expect(newPath()).toHaveAttribute("aria-disabled", "true");
    expect(newPath()?.getAttribute("data-tip")).toBe(PATH_WORDS.tips.drawingBusy);
  });

  it("starts no draft at New path when the saved paths are at their limit, and says why", () => {
    const paths = Array.from({ length: MARK_LIMITS.pathsPerScenario }, (_, i): CustomPath => ({ id: `p${i}`, scenario: "s", name: `Kept ${i}`, seq: i + 1, stops: [] }));
    useMarksStore.setState({ paths });
    render(<NarrativeLog lookup={() => null} />);
    press("Paths");
    fireEvent.click(newPath()!);
    expect(usePathSession.getState().draft).toBeNull();
    expect(newPath()).toHaveAttribute("aria-disabled", "true");
    expect(newPath()?.getAttribute("data-tip")).toBe(PATH_WORDS.tips.limit);
    act(() => useMarksStore.setState({ paths: [] }));
  });

  // The heading ink is white and large. A button under it that cannot be pressed would be drawn as one that can.
  it("keeps the heading ink, inside the list, to your own list", () => {
    const sheet = (name: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../theme", name), "utf8");
    const reached = sheet("quiet.css").match(/aside\[data-tip-beside\][^,)]*\.uppercase/)![0];
    render(<NarrativeLog lookup={() => null} />);
    press("Paths");
    expect(document.querySelectorAll(reached)).toHaveLength(0);
    act(() => useMatches.getState().open("mcc", "5411"));
    expect(document.querySelectorAll(reached)).toHaveLength(0);
    expect(sheet("quiet-yours.css")).toContain("[data-new-path] { font-size: 13.5px; font-weight: 600; }");
  });

  it("folds by the store alone, and its button says whether the list is open", () => {
    render(<NarrativeLog lookup={() => null} />);
    const aside = () => document.querySelector("aside")!;
    const button = () => screen.getByRole("button", { name: /the list$/ });
    expect(button()).toHaveAttribute("aria-expanded", "true");
    expect(aside()).toHaveAttribute("data-list", "open");
    fireEvent.click(button());
    expect(useLeftList.getState().folded).toBe(true);
    expect(button()).toHaveAttribute("aria-expanded", "false");
    expect(button()).toHaveAccessibleName("Open the list");
    expect(aside()).toHaveAttribute("data-list", "folded");
    act(() => useLeftList.getState().setFolded(false));
    expect(screen.getByText(/M-t8/)).toBeInTheDocument();
  });

  const REGION = { name: "MCC 5411" };

  it("shows an open Matches in the place of the sides and the fold button, and gives the side back when it closes", () => {
    render(<NarrativeLog lookup={() => null} />);
    press("Paths");
    act(() => useMatches.getState().open("mcc", "5411"));
    const region = screen.getByRole("region", REGION);
    expect(document.querySelector("aside")!.firstElementChild).toBe(region);
    expect(document.querySelector("[data-sides]")).toBeNull();
    expect(screen.queryByRole("button", { name: /the list$/ })).toBeNull();
    expect(newPath()).toBeNull();
    act(() => useMatches.getState().close());
    expect(screen.queryByRole("region", REGION)).toBeNull();
    expect(pressed()).toBe("Paths");
  });

  it("an open Matches unfolds a folded list", () => {
    render(<NarrativeLog lookup={() => null} />);
    fireEvent.click(screen.getByLabelText("Fold the list"));
    act(() => useMatches.getState().open("mcc", "5411"));
    expect(screen.getByRole("region", REGION)).toBeInTheDocument();
    expect(document.querySelector("aside")).toHaveAttribute("data-list", "open");
  });

  // With no fold button to press, a list folded behind an open Matches could not be opened again.
  it("is never folded while Matches is open", () => {
    render(<NarrativeLog lookup={() => null} />);
    act(() => useMatches.getState().open("mcc", "5411"));
    act(() => useLeftList.setState({ folded: true }));
    expect(screen.getByRole("region", REGION)).toBeInTheDocument();
    expect(document.querySelector("aside")).toHaveAttribute("data-list", "open");
  });

  it("keeps the sides while the open rule is one no decision has", () => {
    render(<NarrativeLog lookup={() => null} />);
    act(() => useMatches.getState().openRule("gone"));
    expect(document.querySelector("[data-sides]")).not.toBeNull();
    act(() => useMatches.getState().close());
  });

  it("keeps a least height while a match or a path is open in it, and none else", () => {
    render(<NarrativeLog lookup={() => null} />);
    const tall = () => document.querySelector("aside")!.className.includes("min-h-[120px]");
    expect(tall()).toBe(false);
    act(() => useMatches.getState().open("mcc", "5411"));
    expect(tall()).toBe(true);
    act(() => useMatches.getState().close());
    expect(tall()).toBe(false);
    useMarksStore.setState({ paths: [{ id: "p1", scenario: "s", name: "Kept", seq: 1, stops: [] }] });
    act(() => usePathSession.getState().pick("p1"));
    press("Paths");
    expect(tall()).toBe(true);
    act(() => {
      usePathSession.getState().pick(null);
      useMarksStore.setState({ paths: [] });
    });
    expect(tall()).toBe(false);
  });

  it("gives the focus back to the button that opened it", () => {
    render(
      <>
        <button type="button">count</button>
        <NarrativeLog lookup={() => null} />
      </>,
    );
    const count = screen.getByRole("button", { name: "count" });
    act(() => count.focus());
    act(() => useMatches.getState().open("mcc", "5411"));
    const cross = screen.getByRole("button", { name: "Close MCC 5411" });
    act(() => cross.focus());
    fireEvent.click(cross);
    expect(document.activeElement).toBe(count);
  });

  it("gives the focus to the list's row when that button is gone from the page", () => {
    const { rerender } = render(
      <>
        <button type="button">count</button>
        <NarrativeLog lookup={() => null} />
      </>,
    );
    act(() => screen.getByRole("button", { name: "count" }).focus());
    act(() => useMatches.getState().open("mcc", "5411"));
    rerender(
      <>
        {null}
        <NarrativeLog lookup={() => null} />
      </>,
    );
    const cross = screen.getByRole("button", { name: "Close MCC 5411" });
    act(() => cross.focus());
    fireEvent.click(cross);
    expect(document.activeElement).toBe(document.querySelector('aside [role="button"][tabindex="0"]'));
  });

  it("takes no focus at its first draw, nor from a press elsewhere that closes it", () => {
    render(
      <>
        <button type="button">other</button>
        <NarrativeLog lookup={() => null} />
      </>,
    );
    expect(document.activeElement).toBe(document.body);
    act(() => useMatches.getState().open("mcc", "5411"));
    const other = screen.getByRole("button", { name: "other" });
    act(() => other.focus());
    act(() => useMatches.getState().close());
    expect(document.activeElement).toBe(other);
  });

  it("a press on the globe that closes it moves no focus, where nothing had it", () => {
    render(<NarrativeLog lookup={() => null} />);
    act(() => useMatches.getState().openTag(["d1", "d2"]));
    act(() => useMatches.getState().open("mcc", "5411"));
    fireEvent.click(document.querySelector("[data-match-key]")!);
    act(() => (document.activeElement as HTMLElement).blur());
    act(() => useMatches.getState().close());
    expect(document.activeElement).toBe(document.body);
  });
});

describe("NarrativeLog: account changes and transfers", () => {
  const at = (m: number) => new Date(T0 + m * 60_000).toISOString();
  const change = (id: string, m: number, kind: AccountEvent["kind"], field: string | null): AccountEvent => ({
    id, account_id: "a1", timestamp: at(m), kind, field, old_value: null, new_value: null, payee_id: null, session_id: "s1", is_fraud: 1,
  });
  const wire = (id: string, m: number, amount: number, status: Transfer["status"]): Transfer => ({
    id, account_id: "a1", timestamp: at(m), amount, payee_id: "p1", rail: "wire", status,
    decline_reason: status === "blocked" ? "velocity" : null, session_id: "s1", is_fraud: 1,
  });
  const node = (kind: string, label: string, primary: string, secondary: string) =>
    ({ kind, label, primary, secondary, palette: "#000000", source: "sql", timestamp: "timestamp", pivotable: [] });

  beforeEach(() => {
    useSchema.setState({
      nodes: [
        node("account_event", "Account event", "${kind}", "${field}"),
        node("transfer", "Transfer", "${rail} $${amount}", "${status}"),
      ],
    });
    usePivotData.getState().setPivotData({
      transactions: [], logins: [], entities: [],
      accountEvents: [change("ae-email", 0, "profile_change", "email"), change("ae-payee", 1, "payee_add", null)],
      transfers: [wire("tr-sent", 2, 4200, "sent"), wire("tr-stop", 3, 3800, "blocked")],
    });
  });
  afterEach(() => act(() => useSchema.setState({ nodes: [] })));

  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="button"][tabindex="0"]')];

  it("lists them newest first: what, the state and the amount", () => {
    render(<NarrativeLog lookup={() => null} />);
    const cells = rows().map((r) => ["place", "state", "amount"].map((c) => r.querySelector(`[data-${c}]`)?.textContent));
    expect(cells).toEqual([
      ["Wire", "Blocked", "$3,800.00"],
      ["Wire", "Transfer", "$4,200.00"],
      ["Payee added", "", ""],
      ["Email changed", "", ""],
    ]);
    expect(rows()[0].querySelector("[data-amount] s")).not.toBeNull();
    // Neither kind has a place, so no row offers to go to one.
    expect(screen.queryByLabelText("Go to this event on the map")).toBeNull();
  });

  it("a press selects the record and a right press opens its menu", () => {
    useTagMenu.setState({ req: null });
    render(<NarrativeLog lookup={() => null} />);
    fireEvent.click(rows()[0]);
    expect(useSelection.getState().selected?.kind).toBe("transfer");
    fireEvent.click(rows()[2]);
    expect(useSelection.getState().selected?.kind).toBe("account_event");
    expect(rows()[2]).toHaveAttribute("aria-current", "true");
    fireEvent.contextMenu(rows()[0]);
    expect(useTagMenu.getState().req?.records).toEqual([{ kind: "transfer", id: "tr-stop" }]);
  });
});

describe("NarrativeLog under the clock's switch", () => {
  it("writes the times in 24 hour form", () => {
    usePivotData.getState().setPivotData({ transactions: [tx("h1", "2026-05-15T05:05:00Z")], logins: [], accountEvents: [], transfers: [], entities: [] });
    const at = Date.parse("2026-05-15T05:05:00Z");
    usePlayhead.setState({ playhead: at + 1000, minTime: at, maxTime: at + 60_000, isPlaying: false });
    const { container } = render(<NarrativeLog lookup={() => null} />);
    const time = () => container.querySelector("[data-time]")?.textContent;
    expect(time()).toBe("12:05 AM");
    act(() => useClockForm.setState({ h24: true }));
    expect(time()).toBe("00:05");
    act(() => useClockForm.setState({ h24: false }));
  });
});

describe("NarrativeLog: Show more", () => {
  const more = () => screen.queryByRole("button", { name: "Show more" });
  const shops = () => screen.queryAllByText(/M-t\d+$/).map((node) => node.textContent?.match(/M-t\d+$/)?.[0]);
  const newest = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => `M-t${from - i}`);

  beforeEach(() => {
    const transactions = Array.from({ length: 20 }, (_, i) => tx(`t${i}`, new Date(T0 + i * 60_000).toISOString()));
    usePivotData.getState().setPivotData({ transactions, logins: [], accountEvents: [], transfers: [], entities: [] });
    usePlayhead.setState({ playhead: T0 + 17 * 60_000, minTime: T0, maxTime: T0 + 19 * 60_000 });
  });

  it("brings the earlier events, eight at a press, newest first", () => {
    render(<NarrativeLog lookup={() => null} />);
    expect(shops()).toEqual(newest(17, 10));
    fireEvent.click(more() as HTMLElement);
    expect(shops()).toEqual(newest(17, 2));
    fireEvent.click(more() as HTMLElement);
    expect(shops()).toEqual(newest(17, 0));
    expect(more()).toBeNull();
  });

  // The frame in which the list is moved, after the press has drawn the earlier rows. No test leaves one to the next.
  const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  afterEach(frame);
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="button"][tabindex="0"]')];
  // happy-dom lays nothing out: the stub moves the list as far as `lies` says the row is.
  const layOut = (lies: () => number) => {
    const list = (more() as HTMLElement).previousElementSibling as HTMLElement;
    Object.defineProperty(list, "clientHeight", { value: 100 });
    const seen: Element[] = [];
    const into = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (this: HTMLElement) {
      seen.push(this);
      list.scrollTop = lies();
    });
    return { list, seen, into };
  };

  it("brings the first earlier event into sight, at most one list height on", async () => {
    // Enough events that the button stays after two presses.
    const transactions = Array.from({ length: 40 }, (_, i) => tx(`t${i}`, new Date(T0 + i * 60_000).toISOString()));
    usePivotData.getState().setPivotData({ transactions, logins: [], accountEvents: [], transfers: [], entities: [] });
    usePlayhead.setState({ playhead: T0 + 39 * 60_000, maxTime: T0 + 39 * 60_000 });
    render(<NarrativeLog lookup={() => null} />);
    let lies = 90;
    const { list, seen, into } = layOut(() => lies);
    list.scrollTop = 20;
    fireEvent.click(more() as HTMLElement);
    await frame();
    expect(seen).toEqual([rows()[8]]);
    expect(list.scrollTop).toBe(90);
    // Farther than one height, it would pass rows that were never in sight.
    lies = 500;
    list.scrollTop = 20;
    fireEvent.click(more() as HTMLElement);
    await frame();
    expect(list.scrollTop).toBe(120);
    into.mockRestore();
  });

  it("keeps the keyboard in the list, on a row in sight, when the last press takes the button away", async () => {
    render(<NarrativeLog lookup={() => null} />);
    const { list, into } = layOut(() => 500);
    (more() as HTMLElement).focus();
    fireEvent.click(more() as HTMLElement);
    await frame();
    expect(document.activeElement).toBe(more());
    fireEvent.click(more() as HTMLElement);
    await frame();
    expect(more()).toBeNull();
    expect(document.activeElement).toBe(rows()[16]);
    // The row with the focus must be in sight, however far the reader was behind it.
    expect(list.scrollTop).toBe(500);
    into.mockRestore();
  });

  it("draws the button's focus ring inside it, where the panel does not clip it", () => {
    render(<NarrativeLog lookup={() => null} />);
    expect((more() as HTMLElement).className).toContain("focus-visible:![outline-offset:-2px]");
  });

  it("is not there when no earlier event exists, or when the list is folded", () => {
    usePlayhead.setState({ playhead: T0 + 7 * 60_000 });
    render(<NarrativeLog lookup={() => null} />);
    expect(more()).toBeNull();
    act(() => usePlayhead.setState({ playhead: T0 + 8 * 60_000 }));
    expect(more()).not.toBeNull();
    fireEvent.click(screen.getByLabelText("Fold the list"));
    expect(more()).toBeNull();
  });
});
