import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FieldRow } from "./FieldRow";

describe("FieldRow", () => {
  it("renders label and value", () => {
    render(<FieldRow label="Amount" value="$1,200" />);
    expect(screen.getByText("Amount")).toBeInTheDocument();
    expect(screen.getByText("$1,200")).toBeInTheDocument();
  });

  it("renders ReactNode label and value", () => {
    render(<FieldRow label={<em>Geo</em>} value={<b>Tokyo</b>} />);
    expect(screen.getByText("Geo")).toBeInTheDocument();
    expect(screen.getByText("Tokyo")).toBeInTheDocument();
  });

  it("sets the value in the mono face", () => {
    render(<FieldRow label="L" value="42" />);
    expect(screen.getByText("42").style.fontFamily).toBe("var(--mono)");
  });

  it("applies valueTone as the value color", () => {
    render(<FieldRow label="L" value="hot" valueTone="var(--alarm)" />);
    const valueEl = screen.getByText("hot");
    expect(valueEl.style.color).toBe("var(--alarm)");
  });
});
