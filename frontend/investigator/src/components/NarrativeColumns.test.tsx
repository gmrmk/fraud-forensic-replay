/** The left list: what a line says, where a day's heading stands, and what a press does. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NarrativeColumns, type NarrativeRow } from "./NarrativeColumns";
import { useSchema } from "../store/schema";
import type { LoginEvent, Transaction } from "../types";
import type { ScenarioNode } from "../lib/scenarios";

const ms = (day: string, hm: string) => Date.parse(`2026-06-${day}T${hm}:00-05:00`);
const bought = (id: string, ts: number, code: string, merchant: string): NarrativeRow => ({
  kind: "auth",
  ts,
  t: { id, merchant_name: merchant, amount: 10, auth_response_code: code, mcc: "5411", merchant_country: "US" } as unknown as Transaction,
});
const ROWS: NarrativeRow[] = [
  bought("t2", ms("09", "10:00"), "05", "Shop two"),
  { kind: "login", ts: ms("09", "09:00"), l: { id: "l1", device_fp: "Handset-1" } as unknown as LoginEvent },
  bought("t1", ms("08", "12:00"), "00", "Shop one"),
];
const onRow = vi.fn();
const onMenu = vi.fn();

function show(selectedId: string | null = null) {
  return render(
    <NarrativeColumns rows={ROWS} playhead={ms("09", "11:00")} selectedId={selectedId} badgesOf={() => null} onRow={onRow} onMenu={onMenu} />,
  );
}
const lines = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-line][role="button"]')];
const cell = (line: HTMLElement, part: string) => line.querySelector(`[data-${part}]`) as HTMLElement;

beforeEach(() => {
  onRow.mockClear();
  useSchema.setState({ nodes: [{ kind: "login", label: "Login" } as ScenarioNode] });
});

describe("NarrativeColumns", () => {
  it("a declined purchase says Declined and its amount is struck; an approved one has neither", () => {
    const [declined, , approved] = lines(show().container);
    expect(cell(declined, "state").textContent).toBe("Declined");
    expect(cell(declined, "amount").querySelector("s")?.textContent).toBe("$10.00");
    expect(cell(approved, "state").textContent).toBe("");
    expect(cell(approved, "amount").textContent).toBe("$10.00");
    expect(cell(approved, "amount").querySelector("s")).toBeNull();
  });

  it("a row whose word is red is tinted red under the pointer, and no other row is", () => {
    const red = { ...ROWS[0], kind: "fraud" } as NarrativeRow;
    const { container } = render(<NarrativeColumns rows={[red, ...ROWS.slice(1)]} playhead={ms("09", "11:00")} selectedId={null} onRow={onRow} onMenu={onMenu} />);
    expect(lines(container).map((l) => l.getAttribute("style"))).toEqual(["--tint: rgb(var(--alarm-rgb));", null, null]);
    expect(lines(container).map((l) => l.hasAttribute("data-tint"))).toEqual([true, false, false]);
  });

  it("a row's counts are a line of their own, beside the place and not in it", () => {
    const { container } = render(<NarrativeColumns rows={ROWS} playhead={ms("09", "11:00")} selectedId={null} badgesOf={() => <b>×3</b>} onRow={onRow} onMenu={onMenu} />);
    const [first] = lines(container);
    expect(cell(first, "counts").parentElement).toBe(first);
    expect(cell(first, "place").textContent).toBe("Shop two");
  });

  it("a login has no amount and is named by its kind", () => {
    const login = lines(show().container)[1];
    expect(cell(login, "state").textContent).toBe("Login");
    expect(cell(login, "amount").textContent).toBe("");
  });

  it("a day's heading stands where the day changes, and none over the playhead's own day", () => {
    const { container } = show();
    const headings = [...container.querySelectorAll("[data-day]")];
    expect(headings.map((h) => h.textContent)).toEqual(["Monday, June 8"]);
    expect(headings[0].nextElementSibling).toBe(lines(container)[2]);
  });

  it("a press and the Enter key give the row to onRow; another key does not", () => {
    const [first, second] = lines(show().container);
    fireEvent.click(first);
    expect(onRow).toHaveBeenLastCalledWith(ROWS[0]);
    fireEvent.keyDown(second, { key: "Enter" });
    expect(onRow).toHaveBeenLastCalledWith(ROWS[1]);
    fireEvent.keyDown(second, { key: "a" });
    expect(onRow).toHaveBeenCalledTimes(2);
  });

  it("a right press gives the row to onMenu", () => {
    const [first] = lines(show().container);
    fireEvent.contextMenu(first);
    expect(onMenu.mock.calls[0][1]).toBe(ROWS[0]);
  });

  it("has no column names over the rows", () => {
    const { container } = show();
    expect(container.querySelectorAll("[data-line]")).toHaveLength(ROWS.length);
    for (const name of ["Time", "Place", "State", "Amount"]) expect(screen.queryByText(name), name).toBeNull();
  });

  it("the selected row, and no other, has aria-current", () => {
    const rows = lines(show("l1").container);
    expect(rows.map((r) => r.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(screen.getByRole("button", { current: true })).toBe(rows[1]);
  });
});

describe("NarrativeColumns under the clock's switch", () => {
  it("keeps the time column as wide as a 12 hour time, so that a press on the switch moves no column", () => {
    const css = readFileSync("src/theme/quiet.css", "utf8");
    expect(css).toMatch(/\[data-line\] > \[data-time\]::after \{ content: "00:00 AM"; display: block; height: 0; visibility: hidden; \}/);
  });
});
