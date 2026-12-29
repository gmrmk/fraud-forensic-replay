import { StrictMode } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen, act } from "@testing-library/react";
import { WindowFrame, type WindowPin } from "./WindowFrame";
import { usePivotStore } from "../../store/pivot";
import { popoutOpened } from "../../lib/window-focus";
import type { Entity } from "../../lib/entity";
import { readFileSync } from "node:fs";

const indexCss = readFileSync("src/index.css", "utf8"); // tests run from frontend/investigator

const signIn: Entity = {
  id: "si-0628", kind: "signin", timestamp: 0, coords: { lat: 52.3676, lng: 4.9041 }, fields: { id: "si-0628" },
  displayMetadata: { primaryLabel: "Dana Whitlow", secondaryLabel: "", paletteKind: "signin", pivotableFields: [] },
};
const FULL = "si-0628, Sign-in, Dana Whitlow";

beforeEach(() => {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  const id = usePivotStore.getState().openPopout(signIn, { sectionId: "sign-in", label: "Sign-in" })!;
  usePivotStore.getState().unflag(id, { x: 100, y: 100 });
});

const win = () => usePivotStore.getState().windows[0];

function frame(overrides: Partial<Parameters<typeof WindowFrame>[0]> = {}) {
  const w = win();
  return (
    <WindowFrame id={w.id} title={FULL} heading="Sign-in" sub="Dana Whitlow" anchorScreen={{ x: 100, y: 100 }} z={w.z} collapsed={w.collapsed} {...overrides}>
      <div>body content</div>
    </WindowFrame>
  );
}
const renderFrame = (overrides: Parameters<typeof frame>[0] = {}) => render(frame(overrides));

const bodyOf = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-window-body]")!;
const headerOf = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-window-header]")!;

describe("WindowFrame - owner laws + controls", () => {
  it("does NOT close on Escape (no-Esc-close law)", () => {
    const { container } = renderFrame();
    fireEvent.keyDown(container.querySelector('[role="dialog"]')!, { key: "Escape" });
    expect(usePivotStore.getState().windows).toHaveLength(1);
  });

  it("close button removes the window from the store", () => {
    renderFrame();
    fireEvent.click(screen.getByLabelText("Close window"));
    expect(usePivotStore.getState().windows).toHaveLength(0);
  });

  it("collapse control toggles the store's collapsed state", () => {
    renderFrame();
    fireEvent.click(screen.getByLabelText("Fold the window"));
    expect(win().collapsed).toBe(true);
  });

  it("bounds the body to the viewport and scrolls it, leaving the header chrome outside the scroller", () => {
    const { container } = renderFrame({ anchorScreen: { x: 100, y: 300 } });
    const body = bodyOf(container);
    expect(body.classList.contains("overflow-y-auto")).toBe(true);
    // top edge (300) + header (72) + bottom margin (12) comes off the window's height (--vh-c, the
    // chrome's own pixels; 100vh at 100 percent), floored at 96 px. The whole value is pinned: a
    // partial match would pass with the floor removed.
    expect(body.style.maxHeight).toBe("max(96px, calc(var(--vh-c) - 384px))");
    expect(headerOf(container).closest("[data-window-body]")).toBeNull();
    expect(body.contains(headerOf(container))).toBe(false);
  });

  it("never lets the body bound collapse below a readable floor, or exceed the viewport for off-screen anchors", () => {
    const low = renderFrame({ anchorScreen: { x: 100, y: 5000 } });
    expect(bodyOf(low.container).style.maxHeight).toMatch(/^max\(\d+px, /);
    low.unmount();
    // an anchor above the window counts as 0: only the header (72) and margin (12) come off
    const above = renderFrame({ anchorScreen: { x: 100, y: -400 } });
    expect(bodyOf(above.container).style.maxHeight).toBe("max(96px, calc(var(--vh-c) - 84px))");
  });

  it("dragging the header updates the store position (pointer capture math)", () => {
    const { container } = renderFrame();
    const header = headerOf(container);
    // happy-dom lacks setPointerCapture - polyfill as no-op for the test.
    (header as HTMLElement & { setPointerCapture: (id: number) => void }).setPointerCapture = () => {};
    (header as HTMLElement & { releasePointerCapture: (id: number) => void }).releasePointerCapture = () => {};
    fireEvent.pointerDown(header, { clientX: 110, clientY: 110, pointerId: 1 });
    fireEvent.pointerMove(header, { clientX: 160, clientY: 90, pointerId: 1 });
    fireEvent.pointerUp(header, { pointerId: 1 });
    const a = win().anchor;
    expect(a.type === "screen" && a.x).toBe(150); // 100 + (160-110)
    expect(a.type === "screen" && a.y).toBe(80);  // 100 + (90-110)
  });
});

describe("WindowFrame's corner: one row of even signs", () => {
  const pin = (over: Partial<WindowPin> = {}): WindowPin => ({ on: false, name: "Pin it", tip: "Pin it to its place.", onPress: () => {}, ...over });
  const button = (name: string) => screen.getByRole("button", { name });
  const drawingOf = (name: string) => button(name).querySelector("svg")!;
  const signs = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-window-corner] button")];

  it("pin, fold and close are each a 28 px square around one 16 px drawing, and print no text", () => {
    const { container } = renderFrame({ pin: pin() });
    expect(signs(container).map((b) => b.getAttribute("aria-label"))).toEqual(["Pin it", "Fold the window", "Close window"]);
    for (const b of signs(container)) {
      const name = b.getAttribute("aria-label")!;
      // Read the classes through classList: happy-dom mishandles bracket attribute selectors.
      expect(["h-7", "w-7"].every((n) => b.classList.contains(n)), name).toBe(true);
      expect(b.textContent, name).toBe("");
      const drawings = b.querySelectorAll("svg");
      expect(drawings, name).toHaveLength(1);
      expect(["width", "height", "aria-hidden"].map((a) => drawings[0].getAttribute(a)), name).toEqual(["16", "16", "true"]);
    }
  });

  it("a window whose caller gives no pin has the fold and the close alone", () => {
    const { container } = renderFrame();
    expect(signs(container).map((b) => b.getAttribute("aria-label"))).toEqual(["Fold the window", "Close window"]);
  });

  it("the pin is filled while it holds, and only then", () => {
    const { rerender } = renderFrame({ pin: pin() });
    expect(drawingOf("Pin it").getAttribute("fill")).toBe("none");
    rerender(frame({ pin: pin({ on: true, name: "Let it go" }) }));
    expect(drawingOf("Let it go").getAttribute("fill")).toBe("currentColor");
  });

  it("the fold points the way it goes: up while the window is open, down while it is folded", () => {
    const { rerender } = renderFrame();
    expect(drawingOf("Fold the window").getAttribute("class")).toContain("lucide-chevron-up");
    rerender(frame({ collapsed: true }));
    expect(drawingOf("Open the window").getAttribute("class")).toContain("lucide-chevron-down");
  });

  it("a sign's tooltip is its name, and the pin's is the words its caller gave", () => {
    const { container } = renderFrame({ pin: pin() });
    expect(signs(container).map((b) => b.getAttribute("data-tip"))).toEqual(["Pin it to its place.", "Fold the window", "Close window"]);
    expect(signs(container).some((b) => b.hasAttribute("title"))).toBe(false);
  });

  it("nothing in the window's head has a colour of its own, and no mark stands there but the signs", () => {
    const { container } = renderFrame({ pin: pin({ on: true }) });
    const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
    for (const el of [dialog, headerOf(container), ...headerOf(container).querySelectorAll<HTMLElement>("*")]) {
      expect([el.style.color, el.style.background, el.style.backgroundColor, el.style.borderColor, el.style.outlineColor].join(""), el.outerHTML.slice(0, 80)).toBe("");
      expect(el.getAttribute("class") ?? "").not.toMatch(/accent|alarm|verdict|r\d-on-panel/);
    }
    expect(headerOf(container).querySelectorAll("svg")).toHaveLength(signs(container).length);
    expect([...headerOf(container).children].map((el) => Object.keys((el as HTMLElement).dataset)[0])).toEqual(["windowCorner", "windowName", "windowSub"]);
  });

  // The press test swaps the store's actions for spies; every test gets the real ones back.
  const { toggleCollapsed, closeWindow } = usePivotStore.getState();
  afterEach(() => usePivotStore.setState({ toggleCollapsed, closeWindow }));

  it("a press on each sign calls its own action once, open and folded", () => {
    const spies = { toggleCollapsed: vi.fn(), closeWindow: vi.fn() };
    usePivotStore.setState(spies);
    const onPress = vi.fn();
    const { rerender } = renderFrame({ pin: pin({ onPress }) });
    fireEvent.click(button("Pin it"));
    expect(onPress).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Fold the window"));
    expect(spies.toggleCollapsed.mock.calls).toEqual([[win().id]]);
    rerender(frame({ collapsed: true, pin: pin({ onPress }) }));
    fireEvent.click(button("Open the window"));
    expect(spies.toggleCollapsed).toHaveBeenCalledTimes(2);
    fireEvent.click(button("Close window"));
    expect(spies.closeWindow.mock.calls).toEqual([[win().id]]);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("WindowFrame's name", () => {
  const nameOf = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-window-name]")!;

  it("draws the heading and one quiet line under it; the window's full name is the dialog's, and the heading's tooltip", () => {
    const { container } = renderFrame();
    expect(screen.getByRole("dialog", { name: FULL })).toBeInTheDocument();
    expect(nameOf(container).textContent).toBe("Sign-in");
    expect(nameOf(container).getAttribute("data-tip")).toBe(FULL);
    expect(container.querySelector("[data-window-sub]")!.textContent).toBe("Dana Whitlow");
  });

  it("a heading that is the whole name has no tooltip, and a window without a second line draws none", () => {
    const { container } = renderFrame({ title: "Note", heading: "Note", sub: undefined });
    expect(nameOf(container).hasAttribute("data-tip")).toBe(false);
    expect(container.querySelector("[data-window-sub]")).toBeNull();
  });

  it("folded, the name keeps one line and the second line is gone", () => {
    const { container, rerender } = renderFrame();
    expect(nameOf(container).classList.contains("line-clamp-1")).toBe(false);
    rerender(frame({ collapsed: true }));
    expect(nameOf(container).classList.contains("line-clamp-1")).toBe(true);
    expect(container.querySelector("[data-window-sub]")).toBeNull();
  });
});

describe("WindowFrame popout focus", () => {
  it("takes focus once when its opener asked for it", () => {
    popoutOpened(win().id, document.createElement("button"));
    const { container, rerender } = renderFrame();
    const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(document.activeElement).toBe(dialog);
    dialog.blur();
    rerender(frame({ title: "t" }));
    expect(document.activeElement).not.toBe(dialog);
  });

  it("keeps the focus it took through StrictMode's rehearsal unmount (the app renders in StrictMode)", async () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    popoutOpened(win().id, opener);
    render(<StrictMode>{frame()}</StrictMode>);
    await act(async () => {}); // let the hidden-window check's microtask run
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    opener.remove();
  });

  it("closing returns focus to the control that opened it", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    popoutOpened(win().id, opener);
    renderFrame();
    fireEvent.click(screen.getByLabelText("Close window"));
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("closing after the opener left the page moves focus to the front-most other window", () => {
    popoutOpened(win().id, document.createElement("button")); // the inspector moved on: never attached
    render(
      <>
        {frame({ id: "back", title: "back", z: 5 })}
        {frame({ id: "front", title: "front", z: 9 })}
        {frame({ title: "closing", z: 30 })}
      </>,
    );
    const closing = screen.getByRole("dialog", { name: "closing" });
    fireEvent.click(closing.querySelector('[aria-label="Close window"]')!);
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "front" }));
  });

  it("closing after the opener left the page, with no other window, moves focus to the Inspector", () => {
    const inspector = document.createElement("aside");
    inspector.setAttribute("aria-label", "Inspector");
    inspector.tabIndex = -1;
    document.body.appendChild(inspector);
    popoutOpened(win().id, document.createElement("button"));
    renderFrame();
    fireEvent.click(screen.getByLabelText("Close window"));
    expect(document.activeElement).toBe(inspector);
    inspector.remove();
  });
});

describe("WindowFrame's box", () => {
  it("every window is 196 to 300 px wide with corners of 14 px, open and folded", () => {
    for (const collapsed of [false, true]) {
      const { container, unmount } = renderFrame({ collapsed });
      const chrome = container.querySelector<HTMLElement>(".chrome-zoom")!;
      expect(chrome.style.width).toBe("");
      for (const name of ["min-w-[196px]", "max-w-[300px]", "rounded-[14px]"]) expect(chrome.classList.contains(name), name).toBe(true);
      expect(container.querySelector('[role="dialog"]')!.classList.contains("rounded-[14px]")).toBe(true);
      expect(chrome.getAttribute("style")).toMatch(/round 14px/);
      unmount();
    }
  });

  it("draws no foot cue by default: no hook and no background layers", () => {
    const { container } = renderFrame();
    expect(bodyOf(container).hasAttribute("data-foot-cue")).toBe(false);
    expect(bodyOf(container).className).not.toMatch(/foot-cue/);
  });

  it("with a foot cue it carries the hook, and a shade that stays with the frame (scroll) under a cover that moves with the content (local)", () => {
    const { container } = renderFrame({ footCue: true });
    expect(bodyOf(container).hasAttribute("data-foot-cue")).toBe(true);
    expect(bodyOf(container).className).toMatch(/\bfoot-cue\b/);
    // the rule itself (the test DOM loads no stylesheet): the cover is the first (top) layer, the shade the second
    const rule = /\.foot-cue\s*\{([^}]*)\}/.exec(indexCss)![1];
    expect(rule.match(/linear-gradient/g)).toHaveLength(2);
    expect(rule).toMatch(/\blocal\b/);
    expect(rule).toMatch(/\bscroll\b/);
    expect(rule.indexOf("local")).toBeLessThan(rule.indexOf("scroll"));
    expect(rule).toMatch(/rgb\(var\(--panel-base\)/); // the cover is the panel's own colour
  });
});
