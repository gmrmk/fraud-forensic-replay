/** The day's figures beside the fold button. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@testing-library/react";
import { DayTotals } from "./DayTotals";

describe("DayTotals", () => {
  it("prints each number under its name, in the order given", () => {
    const { container } = render(<DayTotals figures={[{ name: "Events", value: 14 }, { name: "Amount", value: "$1,204.00" }]} />);
    expect([...container.querySelectorAll("dt")].map((e) => e.textContent)).toEqual(["Events", "Amount"]);
    expect([...container.querySelectorAll("dd")].map((e) => e.textContent)).toEqual(["14", "$1,204.00"]);
  });

  it("draws no frame with no figures", () => {
    expect(render(<DayTotals figures={[]} />).container.innerHTML).toBe("");
  });

  it("reads no clock", () => {
    const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "DayTotals.tsx"), "utf8");
    expect(source).not.toMatch(/Date\.now|new Date|performance\.now|\.format\(\)/);
  });
});
