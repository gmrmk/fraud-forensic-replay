import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { DetailWindow } from "./DetailWindow";
import { usePivotStore } from "../../store/pivot";
import { useSelection } from "../../store/selection";
import type { EntityMatch } from "../../lib/matches";
import type { Transaction, Transfer } from "../../types";
import { useSchema } from "../../store/schema";
import type { Entity } from "../../lib/entity";
import type { ScenarioNode } from "../../lib/scenarios";
import { manifestRowToEntity } from "../../lib/adapters/manifest-row";
import { verdictNode } from "../../lib/verdict-fixtures";

const tx = {
  id: "t1", amount: 1275.97, merchant_name: "Mall · cash-out",
  merchant_country: "NG", risk_score: 943, auth_source: "card_present",
  merchant_lat: 6.43, merchant_lng: 3.42, is_fraud: 1,
} as Transaction;
const entity: EntityMatch = { kind: "fraud", tx };

beforeEach(() => {
  usePivotStore.setState({ windows: [], nextZ: 20 });
  useSelection.setState({ selected: null });
  usePivotStore.getState().openGlance(entity, { x: 10, y: 10 });
});

describe("DetailWindow", () => {
  it("renders the fraud glance body from real fields", () => {
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    expect(screen.getByText("$1,275.97")).toBeInTheDocument();
    expect(screen.getByText(/Mall · cash-out, NG/)).toBeInTheDocument();
    expect(screen.getByText(/RISK 943/)).toBeInTheDocument();
  });

  it("full-inspect selects the entity into the docked Inspector", () => {
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    fireEvent.click(screen.getByRole("button", { name: "Open in Inspector" }));
    expect(useSelection.getState().selected?.kind).toBe("fraud");
  });
});

describe("DetailWindow refused money", () => {
  function glance(match: EntityMatch) {
    usePivotStore.setState({ windows: [], nextZ: 20 });
    usePivotStore.getState().openGlance(match, { x: 10, y: 10 });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    return render(<DetailWindow window={w} />).container;
  }
  const swipe = (code: string): EntityMatch => ({ kind: "fraud", tx: { ...tx, auth_response_code: code } });
  const wire = (status: Transfer["status"]): EntityMatch => ({
    kind: "transfer",
    transfer: {
      id: "tr1", account_id: "a", timestamp: "2026-05-25T10:36:00-05:00", amount: 3800, payee_id: "p",
      rail: "wire", status, decline_reason: null, session_id: "s", is_fraud: 1,
    },
  });

  it("strikes a declined swipe's amount and says declined", () => {
    const struck = glance(swipe("05")).ownerDocument.querySelector("s");
    expect(struck?.textContent).toBe("$1,275.97");
    expect(struck?.parentElement?.textContent).toBe("$1,275.97 declined");
  });

  it("strikes a blocked transfer's amount and leaves the word to the status line", () => {
    const struck = glance(wire("blocked")).ownerDocument.querySelector("s");
    expect(struck?.textContent).toBe("$3,800.00");
    expect(struck?.parentElement?.textContent).toBe("$3,800.00");
  });

  it("leaves an approved swipe and a sent transfer unmarked", () => {
    for (const [match, printed] of [[swipe("00"), "$1,275.97"], [wire("sent"), "$3,800.00"]] as const) {
      const container = glance(match);
      expect(container.ownerDocument.querySelector("s")).toBeNull();
      expect(screen.getByText(printed)).toBeInTheDocument();
      cleanup();
    }
  });
});

describe("DetailWindow popouts", () => {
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
    useSchema.setState({ nodes: [signInNode] });
  });

  it("a section popout renders the section's fields under a title that leads with the entity id", () => {
    usePivotStore.getState().openPopout(signIn, { type: "section", sectionId: "sign-in", label: "Sign-in" });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    // The header truncates at about 22 characters: the id and the view must come first.
    expect(screen.getByRole("dialog", { name: "si-0628, Sign-in, Dana Whitlow, 203.0.113.66" })).toBeInTheDocument();
    expect(screen.getByText("QX4T7N2RB9KM")).toBeInTheDocument();
    expect(screen.getByText("Device ID")).toBeInTheDocument(); // labelled from the key, the way the inspector labels it
    expect(screen.getByText("Datacenter")).toBeInTheDocument();
  });

  it("a section popout drops the id from a headline that already leads with it", () => {
    const led = { ...signIn, displayMetadata: { ...signIn.displayMetadata, primaryLabel: "si-0628, RETURN" } };
    usePivotStore.getState().openPopout(led, { type: "section", sectionId: "sign-in", label: "Sign-in" });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    expect(screen.getByRole("dialog", { name: "si-0628, Sign-in, RETURN" })).toBeInTheDocument();
  });

  it("a section popout draws the Inspector's rows with their icons", () => {
    usePivotStore.getState().openPopout(signIn, { type: "section", sectionId: "sign-in", label: "Sign-in" });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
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
    usePivotStore.getState().openPopout(signIn, { type: "section", sectionId: "sign-in", label: "Sign-in" });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    expect(screen.getByText("This scenario has no such section.")).toBeInTheDocument();
    expect(screen.queryByText("QX4T7N2RB9KM")).toBeNull();
  });
});

describe("DetailWindow notes and pile popouts", () => {
  const decision = manifestRowToEntity(verdictNode, {
    id: "d1", state: "FAIL", finding: "ATO", memo: "Account takeover.", who: "investigator",
    subject: "Carol · Branson, MO", acct: "a1", when: "2026-06-09T09:40:00-05:00", y: 36.6, x: -93.2,
  });

  beforeEach(() => {
    usePivotStore.setState({ windows: [], nextZ: 20 });
    useSchema.setState({ nodes: [verdictNode] });
  });

  it("a notes popout renders the decision capsule and the note", () => {
    usePivotStore.getState().openPopout(decision, { type: "notes", label: "Notes" });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    expect(screen.getByText("ATO")).toHaveAttribute("data-tone", "fail");
    expect(screen.getByText("Account takeover.")).toBeInTheDocument();
  });

  it("a notes window takes its verdict's colour, not the decision layer's", () => {
    const pass = manifestRowToEntity(verdictNode, {
      id: "d2", state: "PASS", finding: "PASSED", memo: "Her own laptop.", who: "investigator",
      subject: "Priya · Houston, TX", acct: "a2", when: "2026-05-25T11:45:00-05:00", y: 29.7, x: -95.4,
    });
    usePivotStore.getState().openPopout(pass, { type: "notes", label: "Notes" });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    expect(screen.getByRole("dialog").style.outlineColor).toBe("var(--verdict-pass-on-panel)");
  });

  it("a pile popout's title is the view label only", () => {
    usePivotStore.getState().openPopout(decision, { type: "pile", label: "2 decisions here", memberIds: ["d1"] });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} byKind={{ verdict_export: [decision] }} />);
    expect(screen.getByRole("dialog", { name: "2 decisions here" })).toBeInTheDocument();
  });
});

describe("DetailWindow payee", () => {
  function glance(match: EntityMatch): string {
    usePivotStore.setState({ windows: [], nextZ: 20 });
    usePivotStore.getState().openGlance(match, { x: 10, y: 10 });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    return render(<DetailWindow window={w} />).container.ownerDocument.body.textContent ?? "";
  }
  const row = { account_id: "a", timestamp: "2026-05-25T10:36:00-05:00", session_id: "s", is_fraud: 1, payee_id: "payee-9" };
  const wire = (payee_name?: string | null): EntityMatch => ({
    kind: "transfer",
    transfer: { ...row, id: "tr1", amount: 3800, rail: "wire", status: "sent", decline_reason: null, payee_name },
  });
  const added = (payee_name?: string | null): EntityMatch => ({
    kind: "account_event",
    event: { ...row, id: "ae1", kind: "payee_add", field: null, old_value: null, new_value: null, payee_name },
  });

  it("names the payee in a transfer's window and in its title", () => {
    const text = glance(wire("Sable Row Holdings"));
    expect(text).toContain("Detail, wire to Sable Row Holdings");
    expect(text).toContain("payee Sable Row Holdings");
    expect(text).not.toContain("payee-9");
  });

  it("names the payee in an added payee's window", () => {
    const text = glance(added("Sable Row Holdings"));
    expect(text).toContain("Sable Row Holdings");
    expect(text).not.toContain("payee-9");
  });

  it("prints the id when a row holds no name", () => {
    for (const payee_name of [undefined, null]) {
      const transfer = glance(wire(payee_name));
      expect(transfer).toContain("Detail, wire to payee-9");
      expect(transfer).toContain("payee payee-9");
      cleanup();
      expect(glance(added(payee_name))).toContain("payee-9");
      cleanup();
    }
  });
});

describe("DetailWindow with no score", () => {
  it("leaves the number and its word out, and keeps the source", () => {
    usePivotStore.setState({ windows: [], nextZ: 20 });
    usePivotStore.getState().openGlance({ kind: "fraud", tx: { ...tx, risk_score: 0 } }, { x: 10, y: 10 });
    const w = usePivotStore.getState().windows[0];
    if (w.kind !== "detail") throw new Error("expected detail window");
    render(<DetailWindow window={w} />);
    expect(screen.getByText("card_present")).toBeInTheDocument();
    expect(screen.queryByText(/RISK/)).toBeNull();
  });
});
