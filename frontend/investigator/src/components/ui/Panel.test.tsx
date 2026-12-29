import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Panel } from "./Panel";

describe("Panel", () => {
  it("defaults to the instrument material on a div", () => {
    const { container } = render(<Panel>body</Panel>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.tagName).toBe("DIV");
    expect(el.className).toContain("instrument");
    expect(el.className).not.toContain("glass");
  });

  it("emits the glass material class", () => {
    const { container } = render(<Panel material="glass">body</Panel>);
    expect((container.firstElementChild as HTMLElement).className).toContain("glass");
  });

  it("emits no elevation class for the ambient default", () => {
    const { container } = render(<Panel>body</Panel>);
    const cls = (container.firstElementChild as HTMLElement).className;
    expect(cls).not.toContain("elev-raised");
    expect(cls).not.toContain("elev-focal");
  });

  it("emits elev-raised / elev-focal for raised / focal", () => {
    const { container: raised } = render(<Panel elevation="raised">b</Panel>);
    expect((raised.firstElementChild as HTMLElement).className).toContain("elev-raised");
    const { container: focal } = render(<Panel elevation="focal">b</Panel>);
    expect((focal.firstElementChild as HTMLElement).className).toContain("elev-focal");
  });

  it("does NOT emit a border-radius when radius is omitted (inherits material default)", () => {
    const { container } = render(<Panel>body</Panel>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.borderRadius).toBe("");
  });

  it("maps the radius prop to a var(--radius-*) inline style, never a Tailwind rounded class", () => {
    const { container } = render(<Panel radius="sm">body</Panel>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.borderRadius).toBe("var(--radius-sm)");
    expect(el.className).not.toMatch(/\brounded-(sm|md|lg)\b/);
  });

  it("maps radius md and lg to the matching vars", () => {
    const { container: md } = render(<Panel radius="md">b</Panel>);
    expect((md.firstElementChild as HTMLElement).style.borderRadius).toBe("var(--radius-md)");
    const { container: lg } = render(<Panel radius="lg">b</Panel>);
    expect((lg.firstElementChild as HTMLElement).style.borderRadius).toBe("var(--radius-lg)");
  });

  it("sets the --panel-accent custom property from the accent prop", () => {
    const { container } = render(<Panel accent="#ff5ce8">body</Panel>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.getPropertyValue("--panel-accent")).toBe("#ff5ce8");
  });

  it("does not set --panel-accent when accent is omitted", () => {
    const { container } = render(<Panel>body</Panel>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.getPropertyValue("--panel-accent")).toBe("");
  });

  it("supports the 'as' polymorphism (section / aside)", () => {
    const { container: section } = render(<Panel as="section">b</Panel>);
    expect((section.firstElementChild as HTMLElement).tagName).toBe("SECTION");
    const { container: aside } = render(<Panel as="aside">b</Panel>);
    expect((aside.firstElementChild as HTMLElement).tagName).toBe("ASIDE");
  });

  it("forwards role and aria-label", () => {
    render(
      <Panel role="region" aria-label="Inspector">
        body
      </Panel>,
    );
    const el = screen.getByRole("region", { name: "Inspector" });
    expect(el).toBeInTheDocument();
  });

  // happy-dom does not apply index.css, so the flat panel is pinned by reading the source.
  it("index.css holds the flat panel: one opaque fill and the ambient elevation, no edge line and no grain", () => {
    const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../index.css");
    const css = readFileSync(cssPath, "utf8");
    const start = css.indexOf(".glass {");
    expect(start).toBeGreaterThanOrEqual(0);
    const block = css.slice(start, css.indexOf("}", start));
    expect(block).not.toContain("linear-gradient");
    expect(block).toContain("rgb(var(--panel-base))");
    expect(block).toContain("var(--elev-ambient)");
    expect(block).not.toContain("inset");
    expect(css).not.toContain("grain");
  });

  it("renders its children", () => {
    render(<Panel>hello world</Panel>);
    expect(screen.getByText("hello world")).toBeInTheDocument();
  });

  it("merges a positioning className", () => {
    const { container } = render(<Panel className="absolute inset-0">b</Panel>);
    const cls = (container.firstElementChild as HTMLElement).className;
    expect(cls).toContain("absolute");
    expect(cls).toContain("inset-0");
  });

  it("forwards a data-testid so a surface can BE the Panel without a wrapper div", () => {
    const { container } = render(<Panel data-testid="queue-chrome">b</Panel>);
    expect((container.firstElementChild as HTMLElement).getAttribute("data-testid")).toBe(
      "queue-chrome",
    );
  });

  it("sets no data-testid attribute when the prop is omitted", () => {
    const { container } = render(<Panel>b</Panel>);
    expect((container.firstElementChild as HTMLElement).hasAttribute("data-testid")).toBe(false);
  });

});
