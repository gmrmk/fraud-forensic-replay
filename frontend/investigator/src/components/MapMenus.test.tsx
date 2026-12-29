import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MapMenus } from "./MapMenus";
import { ThemeSwitcher } from "./ThemeSwitcher";
import type { LoginEvent, Place, Transaction, Transfer } from "../types";
import { usePathSession } from "./paths/path-session";
import { useLayers } from "../store/layers";
import { useMarksStore } from "../store/marks";
import { useSchema } from "../store/schema";
import { usePlayhead } from "../store/playhead";

// The map menu the top bar mounts in a case, and the strip of a path that is being drawn. The layer rows are
// tested where they live (LayerPanels); this file holds that the button is always drawn, that no Paths button
// stands beside it (the paths are a side of the left list), and where the focus goes when a draft ends.
type Props = ComponentProps<typeof MapMenus>;

const NO_DATA: Props = {
  transactions: [],
  logins: [],
  places: [],
  transfers: [],
  visibleTransactions: [],
  visibleLogins: [],
};

// One fraud authorization, one login, one place: every layer has data.
const CARD_CASE: Props = {
  ...NO_DATA,
  transactions: [{ is_fraud: 1 } as unknown as Transaction],
  logins: [{ outcome: "success" } as unknown as LoginEvent],
  places: [{} as unknown as Place],
  transfers: [] as Transfer[],
};

const RESET = {
  showAuths: true,
  showLogins: true,
  showPlaces: false,
  showTimezone: false,
  pathKinds: { fraud: true, auth: false, login: false, transfer: false },
};
const playheadAtStart = usePlayhead.getState();

afterEach(() => {
  useMarksStore.getState().clear();
  usePathSession.setState({ draft: null, hidden: [], chosen: null });
  useLayers.setState(RESET);
  useSchema.setState({ nodes: [] });
  usePlayhead.setState(playheadAtStart);
});

const layersButton = () => screen.getByRole("button", { name: "Layers" });

describe("MapMenus", () => {
  it("draws the Layers button and no Paths button, with data and with none", () => {
    const { rerender } = render(<MapMenus {...CARD_CASE} />);
    expect(layersButton()).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Paths" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<MapMenus {...NO_DATA} transactions={null} logins={null} places={null} />);
    expect(layersButton()).toBeTruthy();
  });

  it("opens the Layers menu as a dialog named Layers holding the layer rows", () => {
    render(<MapMenus {...CARD_CASE} />);
    fireEvent.click(layersButton());
    const dialog = screen.getByRole("dialog", { name: "Layers" });
    // A layer switch is the button that carries a pressed state.
    const rows = within(dialog)
      .getAllByRole("button")
      .filter((b) => b.hasAttribute("aria-pressed"))
      .map((b) => b.textContent ?? "");
    for (const label of ["Authorizations", "Logins", "Places"]) {
      expect(rows.some((t) => t.startsWith(label)), label).toBe(true);
    }
  });

  it("opening Layers by keyboard while the gear menu is open leaves only Layers open", () => {
    render(
      <>
        <MapMenus {...CARD_CASE} />
        <ThemeSwitcher />
      </>,
    );
    const gear = screen.getByRole("button", { name: "Appearance" });
    fireEvent.click(gear);
    expect(screen.getByRole("dialog", { name: "Appearance" })).toBeTruthy();

    // A keyboard activation: focus moves to the Layers trigger, then a click with no pointerdown.
    act(() => layersButton().focus());
    fireEvent.click(layersButton());

    const dialogs = screen.getAllByRole("dialog");
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].getAttribute("aria-label")).toBe("Layers");
    expect(gear.getAttribute("aria-expanded")).toBe("false");
  });

  it("the Layers panel is 256px wide, and its scroller shows the foot shade", () => {
    render(<MapMenus {...CARD_CASE} />);
    fireEvent.click(layersButton());
    const dialog = screen.getByRole("dialog", { name: "Layers" });
    expect((dialog.firstElementChild as HTMLElement).classList.contains("w-[256px]")).toBe(true);
    expect((dialog.querySelector(".overflow-y-auto") as HTMLElement).classList.contains("foot-cue")).toBe(true);
  });
});

// Drawing mode: the strip is mounted beside the Layers menu, whether or not a draft is open.
describe("MapMenus: drawing mode", () => {
  const strip = () => screen.getByRole("group", { name: "Drawing Path 1" });
  const begin = () => act(() => usePathSession.getState().start("Path 1"));
  const cancel = () => fireEvent.click(within(strip()).getByRole("button", { name: "Cancel" }));
  /** The left list as far as the focus needs it: its fold button, and New path while its side is Paths. */
  const list = (withNewPath: boolean) => (
    <aside data-list="open">
      <button type="button" aria-expanded="true">fold</button>
      {withNewPath ? <button type="button" data-new-path>New path</button> : null}
    </aside>
  );

  it("with no draft there is no strip", () => {
    render(<MapMenus {...CARD_CASE} />);
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("a draft shows the strip and puts the focus inside it", () => {
    render(<MapMenus {...CARD_CASE} />);
    begin();
    expect(strip().contains(document.activeElement)).toBe(true);
  });

  it("Cancel with no stop removes the strip and puts the focus on New path", () => {
    render(<>{list(true)}<MapMenus {...CARD_CASE} /></>);
    begin();
    cancel();
    expect(screen.queryByRole("group")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New path" }));
  });

  it("Discard after Cancel with stops also puts the focus on New path", () => {
    render(<>{list(true)}<MapMenus {...CARD_CASE} /></>);
    begin();
    act(() => void usePathSession.getState().addStop({ kind: "stop", id: "rec-1" }));
    cancel();
    fireEvent.click(within(strip()).getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("group")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New path" }));
  });

  it("with no New path on screen the focus goes to the button that folds the list", () => {
    render(<>{list(false)}<MapMenus {...CARD_CASE} /></>);
    begin();
    cancel();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "fold" }));
  });

  it("the strip shows again after the menus unmount and mount, since the draft is session state", () => {
    const first = render(<MapMenus {...CARD_CASE} />);
    begin();
    first.unmount();
    expect(screen.queryByRole("group")).toBeNull();
    render(<MapMenus {...CARD_CASE} />);
    expect(strip()).toBeTruthy();
  });

  it("the strip's band and its group are children of the element the menus mount in, the band first (the menu group in the app)", () => {
    const { container } = render(<MapMenus {...CARD_CASE} />);
    begin();
    const band = container.querySelector<HTMLElement>("[data-path-strip-band]");
    expect(band).not.toBeNull();
    expect(band?.parentElement).toBe(container);
    expect(strip().parentElement).toBe(container);
    expect(band?.nextElementSibling).toBe(strip());
  });
});
