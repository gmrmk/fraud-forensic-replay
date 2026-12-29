import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PivotBadge } from "./PivotBadge";
import { usePivotStore } from "../../store/pivot";
import { useSelection } from "../../store/selection";
import type { EntityMatch } from "../../lib/matches";
import type { Transaction } from "../../types";

// Seven other values, once each: 3 of 10 is under a third and more than twice any of them.
const ONES = [1, 1, 1, 1, 1, 1, 1];

const tx = {
  id: "t1",
  merchant_name: "Mall · cash-out",
  merchant_lat: 6.43,
  merchant_lng: 3.42,
  is_fraud: 1,
} as Transaction;
const fraudEntity: EntityMatch = { kind: "fraud", tx };

describe("PivotBadge color rule", () => {
  beforeEach(() => {
    usePivotStore.setState({ windows: [], nextZ: 20 });
  });

  it("renders cyan when the value is a third or more of all events", () => {
    const { container } = render(
      <PivotBadge entity={fraudEntity} field="mcc" value="5411" count={15} others={[14, 14]} />
    );
    const badge = container.querySelector("[data-badge]");
    expect(badge?.getAttribute("data-tone")).toBe("cyan");
  });

  it("renders red when the value runs ahead of every other value", () => {
    const { container } = render(
      <PivotBadge entity={fraudEntity} field="merchant_country" value="NG" count={3} others={ONES} />
    );
    const badge = container.querySelector("[data-badge]");
    expect(badge?.getAttribute("data-tone")).toBe("red");
  });

  it("renders red when the value comes up far more often than any other", () => {
    const { container } = render(
      <PivotBadge entity={fraudEntity} field="mcc" value="5814" count={30} others={[5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]} />
    );
    const badge = container.querySelector("[data-badge]");
    expect(badge?.getAttribute("data-tone")).toBe("red");
  });

  it("renders the ×N text with the count", () => {
    render(
      <PivotBadge entity={fraudEntity} field="acquirer" value="Zamberi Pay" count={3} others={ONES} />
    );
    expect(screen.getByText(/×3/)).toBeInTheDocument();
  });

  it("does not render when count is 0", () => {
    const { container } = render(
      <PivotBadge entity={fraudEntity} field="acquirer" value="Ladleton Pay" count={0} others={[]} />
    );
    expect(container.querySelector("[data-badge]")).toBeNull();
  });
});

describe("PivotBadge click behavior", () => {
  beforeEach(() => {
    usePivotStore.setState({ windows: [], nextZ: 20 });
    useSelection.setState({ selected: null });
  });

  it("click opens a glance for the row entity WITHOUT changing selection", () => {
    render(
      <PivotBadge entity={fraudEntity} field="mcc" value="6011" count={6} others={[1]} />
    );
    fireEvent.click(screen.getByRole("button"));
    const ws = usePivotStore.getState().windows;
    expect(ws).toHaveLength(1);
    expect(ws[0].kind).toBe("detail");
    if (ws[0].kind === "detail") {
      expect(ws[0].entity).toEqual(fraudEntity);
    }
    expect(useSelection.getState().selected).toBeNull();
  });
});
