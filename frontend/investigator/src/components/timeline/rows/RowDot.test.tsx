/**
 * A row's dot: the track's own node, drawn again on its row. A copy is out of the Tab order and out
 * of the screen reader's list, and carries the same words as its original.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lookupFromContext } from "../../notes/record-lookup";
import { recordKey } from "../../../lib/marks/types";
import type { RowTick } from "../../../lib/row-ticks";
import { DOOR_CASES, listsOf } from "../../../lib/tag-menu/test-support";
import { useTagMenu } from "../../../store/tag-menu";
import { RowDot } from "./RowDot";

const T = Date.parse("2026-06-08T17:00:00-05:00");
const tick = (extra: Partial<RowTick> = {}): RowTick => ({
  id: "e1",
  kind: "stop",
  label: "Alpha",
  secondary: "Second line",
  facts: [],
  t: T,
  challengeVar: null,
  newDevice: false,
  blocked: false,
  ...extra,
});

function dot(props: { mirror: boolean; tick?: RowTick; form?: "12h" | "24h"; litKeys?: ReadonlySet<string> | null; onActivate?: (id: string) => void }) {
  return (
    <div style={{ position: "relative" }}>
      <RowDot
        tick={props.tick ?? tick()}
        left={40}
        prominence={0.5}
        mirror={props.mirror}
        onPanel={(k) => `var(--${k}-on-panel)`}
        kindFor={(k) => k}
        kindLabel={(k) => (k === "stop" ? "Stop" : k)}
        litKeys={props.litKeys ?? null}
        form={props.form ?? "12h"}
        onActivate={props.onActivate ?? (() => {})}
      />
    </div>
  );
}

describe("RowDot", () => {
  it("is an original that a keyboard reaches: a named button in the Tab order", () => {
    const { container } = render(dot({ mirror: false }));
    const button = container.querySelector("button[data-row-dot]") as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).toBe("Jump to Stop: Alpha, Mon, Jun 8 at 5:00 PM");
    expect(button.getAttribute("aria-hidden")).toBeNull();
    expect(button.hasAttribute("tabindex")).toBe(false);
  });

  it("is a copy that is tabindex -1 and aria-hidden, with no name of its own", () => {
    const { container } = render(dot({ mirror: true }));
    const button = container.querySelector("button[data-row-dot]") as HTMLButtonElement;
    expect(button.getAttribute("tabindex")).toBe("-1");
    expect(button.getAttribute("aria-hidden")).toBe("true");
    expect(button.getAttribute("aria-label")).toBeNull();
  });

  // C0: the dot carries its record's own kind, an original and a copy alike, so a reader of the page
  // can tell a decision's dot from another.
  it("carries its record's kind, as the record has it", () => {
    for (const mirror of [false, true]) {
      const { container } = render(dot({ mirror, tick: tick({ kind: "ruling" }) }));
      expect(container.querySelector("button[data-row-dot]")?.getAttribute("data-node-kind")).toBe("ruling");
    }
  });

  it("gives a copy the same words as its original, so the original is found by them", () => {
    const a = render(dot({ mirror: false })).container.querySelector("button[data-row-dot]") as HTMLElement;
    const b = render(dot({ mirror: true })).container.querySelector("button[data-row-dot]") as HTMLElement;
    expect(b.getAttribute("data-tip")).toBe(a.getAttribute("data-tip"));
    expect(b.getAttribute("data-tip-node")).toBe(a.getAttribute("data-tip-node"));
    expect(a.getAttribute("data-tip")?.split("\n")).toEqual(["Stop", "Alpha", "Second line", "Mon, Jun 8 at 5:00 PM"]);
  });

  it("writes the time in the clock's form, in the words and in the name", () => {
    const { container } = render(dot({ mirror: false, form: "24h" }));
    const button = container.querySelector("button[data-row-dot]") as HTMLElement;
    expect(button.getAttribute("data-tip")).toContain("Mon, Jun 8 at 17:00");
    expect(button.getAttribute("aria-label")).toContain("17:00");
  });

  it("keeps a ring word out of the name and puts the field line in the words", () => {
    const { container } = render(dot({ mirror: false, tick: tick({ newDevice: true, facts: ["Device trust: new"] }) }));
    const button = container.querySelector("button[data-row-dot]") as HTMLElement;
    expect(button.getAttribute("aria-label")).not.toMatch(/new device|challenge|blocked/i);
    expect(button.getAttribute("data-tip")).toContain("Device trust: new");
  });

  it("presses through to the record and does not press the plot under it", () => {
    const onActivate = vi.fn();
    const plotDown = vi.fn();
    const { container } = render(
      <div onMouseDown={plotDown}>{dot({ mirror: true, onActivate })}</div>,
    );
    const button = container.querySelector("button[data-row-dot]") as HTMLElement;
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(onActivate).toHaveBeenCalledWith("e1");
    expect(plotDown).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<RowTick>]>([["new device", { newDevice: true }], ["challenge", { challengeVar: "r3" }]])("keeps its %s ring and its place on top while its record is lit, and loses both outside the set", (_, ring) => {
    const draw = (litKeys: ReadonlySet<string>) =>
      render(dot({ mirror: true, tick: tick(ring), litKeys })).container.querySelector("button[data-row-dot]") as HTMLElement;
    const lit = draw(new Set(["stop:e1"]));
    expect(lit.hasAttribute("data-unlit")).toBe(false);
    expect(lit).toHaveClass("z-[3]");
    expect(lit.children).toHaveLength(2);
    const dim = draw(new Set(["stop:e2"]));
    expect(dim.hasAttribute("data-unlit")).toBe(true);
    expect(dim).toHaveClass("z-[2]");
    expect(dim.children).toHaveLength(1);
  });

  it("says at a blocked transfer's amount that it was blocked, as its original does, and not in the name", () => {
    const { container } = render(dot({ mirror: false, tick: tick({ label: "wire $5,000.00", blocked: true }) }));
    const button = container.querySelector("button[data-row-dot]") as HTMLElement;
    expect(button.getAttribute("data-tip-node")).toBe("wire $5,000.00 blocked, Mon, Jun 8 at 5:00 PM");
    expect(button.getAttribute("aria-label")).toBe("Jump to Stop: wire $5,000.00, Mon, Jun 8 at 5:00 PM");
  });

  it("draws a blocked transfer as a hollow mark", () => {
    const { container } = render(dot({ mirror: true, tick: tick({ blocked: true, facts: ["Status: blocked"] }) }));
    const mark = container.querySelector("button[data-row-dot] > span[aria-hidden]") as HTMLElement;
    expect(mark.style.background).toBe("transparent");
  });
});

// The right-click door (PLAN-tag-menu C2.1): the request holds the record as the door opens it (its kind
// made canonical), found by the real lookup; a copy's opener is the track's own node for the record
// (the copy is out of the Tab order), an original's is the dot itself.
describe("the dot's right-click door", () => {
  beforeEach(() => {
    useTagMenu.setState({ req: null, seq: 0 });
  });

  for (const c of DOOR_CASES) {
    it(`opens the menu for ${c.name}: a copy's opener is the track's node, an original's the dot`, () => {
      const track = document.createElement("button");
      track.setAttribute("data-tag-key", recordKey({ kind: c.kind, id: c.id }));
      document.body.appendChild(track);
      const l = listsOf(c);
      const lookup = lookupFromContext({ transactions: l.transactions, logins: l.logins, places: [], accountEvents: l.accountEvents, transfers: l.transfers, entities: l.genericEntities });
      for (const mirror of [true, false]) {
        const onActivate = vi.fn();
        const { container, unmount } = render(dot({ mirror, tick: tick({ id: c.id, kind: c.tickKind }), onActivate }));
        const button = container.querySelector("button[data-row-dot]") as HTMLButtonElement;
        // happy-dom reports tabIndex -1 for a bare button (a browser says 0): the markup says it.
        if (!mirror) button.setAttribute("tabindex", "0");
        // fireEvent answers false when the event was default-prevented.
        expect(fireEvent.contextMenu(button, { clientX: 50, clientY: 60 })).toBe(false);
        const req = useTagMenu.getState().req;
        expect(req?.records).toEqual([{ kind: c.kind, id: c.id }]);
        expect(req?.door).toBe("row");
        expect(req?.opener).toBe(mirror ? track : button);
        expect(req?.rect).toBeNull();
        expect(lookup(req!.records[0])).not.toBeNull();
        expect(onActivate).not.toHaveBeenCalled();
        useTagMenu.getState().close();
        unmount();
      }
      track.remove();
    });
  }

  it("a copy whose node is not on the track opens the menu with no opener", () => {
    const { container } = render(dot({ mirror: true }));
    fireEvent.contextMenu(container.querySelector("button[data-row-dot]") as HTMLElement);
    expect(useTagMenu.getState().req?.opener).toBeNull();
  });
});

// The en and em dash, built from their code points.
const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

describe("the rows' files", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const lib = resolve(here, "../../../lib");
  const sources = [
    ...readdirSync(here).filter((f) => /\.tsx?$/.test(f)).map((f) => join(here, f)),
    ...["row-ticks.ts", "row-ticks.test.ts", "tooltip-words/solo.ts", "tooltip-words/solo.test.ts"].map((f) => join(lib, f)),
  ];
  const code = sources.filter((f) => !/\.test\./.test(f));

  it("holds each new file under 400 lines", () => {
    for (const f of sources) expect(readFileSync(f, "utf8").split("\n").length, f).toBeLessThan(400);
  });

  it("reads no clock, sets no timer and has no motion, so a reduced-motion branch has nothing to guard", () => {
    for (const f of code) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/Date\.now|setInterval|setTimeout|requestAnimationFrame|transition|animate|America\/Chicago/);
    }
  });

  it("names no pack field or word, and holds no colour literal outside a token lookup or a dash", () => {
    for (const f of code) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/org_id|org_name|merchant_name|credential_id|API key|Organisation|Merchant|network/);
      expect(text, f).not.toMatch(/rgb\((?!var\()/);
      expect(text, f).not.toMatch(DASHES);
    }
  });
});
