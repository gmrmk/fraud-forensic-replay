import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DispositionButtons } from "./DispositionButtons";
import { GROUP, heldTip, pressTip } from "../../lib/tooltip-words/record-window";

function renderButtons(over: Partial<Parameters<typeof DispositionButtons>[0]> = {}) {
  const onPress = vi.fn();
  render(<DispositionButtons value="none" busy={false} onPress={onPress} {...over} />);
  return onPress;
}

describe("DispositionButtons", () => {
  it("is a group named Your mark with the three buttons Pass, Fail, Waiting in that order, each with one hidden drawing", () => {
    renderButtons();
    const group = screen.getByRole("group", { name: GROUP.name });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Pass", "Fail", "Waiting"]);
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Pass", "Fail", "Waiting"]);
    for (const b of buttons) {
      const svgs = b.querySelectorAll("svg");
      expect(svgs).toHaveLength(1);
      expect(svgs[0].getAttribute("aria-hidden")).toBe("true");
    }
    expect(group.getAttribute("data-tip")).toBe(GROUP.tip);
  });

  it("the held button is pressed, in its tone with a brighter border; the others are not", () => {
    renderButtons({ value: "fail" });
    expect(screen.getByRole("button", { name: "Fail" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Pass" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Waiting" })).toHaveAttribute("aria-pressed", "false");
    const held = screen.getByRole("button", { name: "Fail" });
    expect(held.style.borderColor).toBe("var(--text)");
    expect(held.style.color).toBe("var(--alarm-on-panel)");
    expect(screen.getByRole("button", { name: "Pass" }).style.color).toBe("");
  });

  it("Pass and Waiting are each held in their own tone", () => {
    const { unmount } = render(<DispositionButtons value="pass" busy={false} onPress={() => {}} />);
    expect(screen.getByRole("button", { name: "Pass" }).style.color).toBe("var(--verdict-pass-on-panel)");
    unmount();
    render(<DispositionButtons value="wait" busy={false} onPress={() => {}} />);
    expect(screen.getByRole("button", { name: "Waiting" }).style.color).toBe("var(--verdict-wait-on-panel)");
  });

  it("a press calls onPress with pass, fail or wait", () => {
    const onPress = renderButtons();
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    fireEvent.click(screen.getByRole("button", { name: "Fail" }));
    fireEvent.click(screen.getByRole("button", { name: "Waiting" }));
    expect(onPress.mock.calls.map((c) => c[0])).toEqual(["pass", "fail", "wait"]);
  });

  it("an unheld button's tooltip is pressTip, the held one's is heldTip", () => {
    renderButtons({ value: "pass" });
    expect(screen.getByRole("button", { name: "Pass" }).getAttribute("data-tip")).toBe(heldTip("Pass"));
    expect(screen.getByRole("button", { name: "Fail" }).getAttribute("data-tip")).toBe(pressTip("Fail"));
    expect(screen.getByRole("button", { name: "Waiting" }).getAttribute("data-tip")).toBe(pressTip("Waiting"));
  });

  it("with busy every button is disabled and a press does nothing", () => {
    const onPress = renderButtons({ busy: true });
    for (const b of screen.getAllByRole("button")) expect(b).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    expect(onPress).not.toHaveBeenCalled();
  });

  it("every button carries data-disposition, and with no new prop the markup is today's (no aria-disabled, aria-pressed, role button)", () => {
    renderButtons();
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("data-disposition"))).toEqual(["pass", "fail", "wait"]);
    for (const b of buttons) {
      expect(b.hasAttribute("aria-disabled")).toBe(false);
      expect(b.hasAttribute("aria-checked")).toBe(false);
      expect(b.hasAttribute("aria-pressed")).toBe(true);
      expect(b.hasAttribute("role")).toBe(false);
      expect(b.hasAttribute("disabled")).toBe(false);
    }
  });

  it("no button is rounded and each is 9 px mono, 22 px tall", () => {
    renderButtons();
    for (const b of screen.getAllByRole("button")) {
      expect(b.className).not.toMatch(/rounded/);
      expect(b.className).toContain("text-[9px]");
      expect(b.className).toContain("h-[22px]");
      expect(b.className).toContain("font-mono");
    }
  });
});

// The menu's use of the same buttons: menu roles, a busy state that keeps the focus, and a refusal's line in
// one button's tooltip.
describe("DispositionButtons in a menu", () => {
  const buttonsOf = () => screen.getAllByRole("menuitemcheckbox");

  it("menuItems: each button is a menuitemcheckbox, checked on the held one, with no aria-pressed", () => {
    renderButtons({ value: "fail", menuItems: true });
    const bs = buttonsOf();
    expect(bs.map((b) => b.textContent)).toEqual(["Pass", "Fail", "Waiting"]);
    expect(bs.map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    for (const b of bs) {
      expect(b.hasAttribute("aria-pressed")).toBe(false);
      expect(b.hasAttribute("aria-disabled")).toBe(false);
    }
  });

  it("menuItems: a press calls onPress", () => {
    const onPress = renderButtons({ menuItems: true });
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Fail" }));
    expect(onPress).toHaveBeenCalledWith("fail");
  });

  it("menuItems and busy: every button is aria-disabled, not disabled, keeps its focus, and a press does nothing", () => {
    const onPress = renderButtons({ menuItems: true, busy: true });
    const pressed = screen.getByRole("menuitemcheckbox", { name: "Pass" });
    pressed.focus();
    for (const b of buttonsOf()) {
      expect(b.getAttribute("aria-disabled")).toBe("true");
      expect(b.hasAttribute("disabled")).toBe(false);
      expect(b.className).toContain("aria-disabled:opacity-40");
      fireEvent.click(b);
    }
    expect(onPress).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(pressed);
  });

  it("without menuItems, busy still disables (today's record window)", () => {
    renderButtons({ busy: true });
    for (const b of screen.getAllByRole("button")) {
      expect(b.hasAttribute("disabled")).toBe(true);
      expect(b.hasAttribute("aria-disabled")).toBe(false);
    }
  });

  it("refused: that button's tooltip holds its own tip, then the line; the others are unchanged", () => {
    renderButtons({ value: "none", refused: { d: "fail", line: "R" } });
    expect(screen.getByRole("button", { name: "Fail" }).getAttribute("data-tip")).toBe(`${pressTip("Fail")}\nR`);
    expect(screen.getByRole("button", { name: "Pass" }).getAttribute("data-tip")).toBe(pressTip("Pass"));
    expect(screen.getByRole("button", { name: "Waiting" }).getAttribute("data-tip")).toBe(pressTip("Waiting"));
  });

  it("refused: null changes nothing", () => {
    renderButtons({ refused: null });
    expect(screen.getByRole("button", { name: "Fail" }).getAttribute("data-tip")).toBe(pressTip("Fail"));
  });
});
