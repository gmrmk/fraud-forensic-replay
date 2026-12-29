import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DetailWindow } from "./DetailWindow";
import { usePivotStore, type DetailWindowState } from "../../store/pivot";
import { useSelection } from "../../store/selection";
import { useSchema } from "../../store/schema";
import type { Entity } from "../../lib/entity";
import type { ScenarioNode } from "../../lib/scenarios";

const signInNode: ScenarioNode = {
  kind: "signin", label: "Portal sign-in", palette: "#7ee787", source: "json",
  coords: { lat: "lat", lng: "lng" }, timestamp: "timestamp", pivotable: ["device_id", "ip_asn"],
  sections: [{ id: "sign-in", label: "Sign-in", fields: ["device_id", "ip_asn", "ip_type"] }],
};
const signIn: Entity = {
  id: "si-0628", kind: "signin", timestamp: 0, coords: { lat: 52.3676, lng: 4.9041 },
  fields: { id: "si-0628", device_id: "QX4T7N2RB9KM", ip_asn: "AS64511 Cloud host", ip_type: "datacenter" },
  displayMetadata: { primaryLabel: "Dana Whitlow, 203.0.113.66", secondaryLabel: "", paletteKind: "signin", pivotableFields: ["device_id", "ip_asn"] },
};

beforeEach(() => {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSelection.setState({ selected: null });
  useSchema.setState({ nodes: [signInNode] });
});

const held = () => usePivotStore.getState().windows[0] as DetailWindowState;

function show(entity = signIn, over: Partial<Parameters<typeof DetailWindow>[0]> = {}) {
  usePivotStore.getState().openPopout(entity, { sectionId: "sign-in", label: "Sign-in" });
  return render(<DetailWindow window={held()} {...over} />);
}
const headOf = (c: HTMLElement) => ["name", "sub"].map((k) => c.querySelector(`[data-window-${k}]`)?.textContent);

describe("DetailWindow: one section of a record", () => {
  it("renders the section's fields under the section's name and the record's words; the dialog's name leads with the id", () => {
    const { container } = show();
    expect(screen.getByRole("dialog", { name: "si-0628, Sign-in, Dana Whitlow, 203.0.113.66" })).toBeInTheDocument();
    expect(headOf(container)).toEqual(["Sign-in", "Dana Whitlow, 203.0.113.66"]);
    expect(screen.getByText("QX4T7N2RB9KM")).toBeInTheDocument();
    expect(screen.getByText("Device ID")).toBeInTheDocument(); // labelled from the key, the way the inspector labels it
    expect(screen.getByText("Datacenter")).toBeInTheDocument();
  });

  it("drops the id from a headline that already leads with it", () => {
    const { container } = show({ ...signIn, displayMetadata: { ...signIn.displayMetadata, primaryLabel: "si-0628, RETURN" } });
    expect(screen.getByRole("dialog", { name: "si-0628, Sign-in, RETURN" })).toBeInTheDocument();
    expect(headOf(container)).toEqual(["Sign-in", "RETURN"]);
  });

  it("draws the Inspector's rows with their icons", () => {
    show();
    const iconOf = (label: string | RegExp) => {
      // An attribute that has Matches carries its icon inside a button.
      const head = (screen.getByText(label).parentElement as HTMLElement).firstElementChild as Element;
      return (head.matches("button") ? (head.firstElementChild as Element) : head).getAttribute("class") ?? "";
    };
    expect(iconOf("Device ID")).toContain("lucide-smartphone");
    expect(iconOf(/ASN$/)).toContain("lucide-router");
  });

  it("a section the active pack no longer declares says so instead of rendering fields", () => {
    useSchema.setState({ nodes: [] });
    show();
    expect(screen.getByText("This scenario has no such section.")).toBeInTheDocument();
    expect(screen.queryByText("QX4T7N2RB9KM")).toBeNull();
  });

  it("Open in Inspector shows the record there, and the window stays", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Open in Inspector" }));
    expect(useSelection.getState().selected).toEqual({ kind: "entity", entity: signIn });
    expect(usePivotStore.getState().windows).toHaveLength(1);
  });

  it("its pin says what a press does: filled while the window is tied to its place, empty once it was let go", () => {
    const onTogglePin = vi.fn();
    const { rerender } = show(signIn, { onTogglePin });
    const pin = screen.getByRole("button", { name: "Unpin the window" });
    expect(pin.querySelector("svg")!.getAttribute("fill")).toBe("currentColor");
    fireEvent.click(pin);
    expect(onTogglePin).toHaveBeenCalledTimes(1);
    usePivotStore.getState().unflag(held().id, { x: 40, y: 40 });
    rerender(<DetailWindow window={held()} onTogglePin={onTogglePin} />);
    expect(screen.getByRole("button", { name: "Pin the window to its place" }).querySelector("svg")!.getAttribute("fill")).toBe("none");
  });
});
