import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { DataErrors } from "./DataErrors";

describe("DataErrors", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing when nothing failed", () => {
    const { container } = render(<DataErrors failed={{ Transfers: null, "Scenario data": null }} />);
    expect(container.firstChild).toBeNull();
  });

  it("says in plain words what did not load and sends the cause to the console", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<DataErrors failed={{ "Scenario data": "transactions HTTP 500", Transfers: null, "Risk indicators": "decisions 503" }} />);
    const text = screen.getByRole("alert").textContent;
    expect(screen.getByText("Scenario data did not load.")).toBeTruthy();
    expect(screen.getByText("Risk indicators did not load.")).toBeTruthy();
    expect(text).not.toMatch(/HTTP|500|503|load error|Transfers/);
    expect(log.mock.calls.flat().join("\n")).toContain("transactions HTTP 500");
    expect(log.mock.calls.flat().join("\n")).toContain("decisions 503");
  });
});
