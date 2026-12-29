/** The list's sheet: each selector starts at the root. The fold is told by the list's own state, in every sheet. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sheet = (path: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../..", path), "utf8");
const css = sheet("theme/quiet-yours.css");
const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim());

describe("quiet-yours.css", () => {
  it("has every rule under the root", () => {
    expect(selectors.length).toBeGreaterThan(10);
    expect(selectors.filter((s) => !s.startsWith(":root[data-color]"))).toEqual([]);
  });

  it("folds the list and holds the drawing strip clear of it by its state, never by the button's words", () => {
    const quiet = sheet("theme/quiet.css");
    for (const part of ['aside[data-list="folded"] { clip-path', ':has(aside[data-list="open"]) .path-strip-band']) expect(quiet).toContain(part);
    for (const s of [css, quiet, sheet("index.css")]) expect(s).not.toMatch(/aria-label[$^*]?="[^"]*the (list|narrative)"/);
  });
});
