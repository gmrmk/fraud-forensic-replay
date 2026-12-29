/**
 * The resolver of a story's own kinds (theme/kind-ink.ts). The expected marks (kind-ink.expected.ts) come
 * from a run of the designer's engine, not from the port, and the port must equal them to the hex.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ScenarioNode } from "../lib/scenarios";
import { COLOR_MODES, THEMES, type ColorMode, type Theme } from "./axes";
import { KIND_SLOT } from "./entity-mapping";
import { inkDistance, inkKindsOf, storyInk, type InkNode } from "./kind-ink";
import { EXPECTED } from "./kind-ink.expected";
import { contrastRatio } from "./legibility";
import { hexToRgb01 } from "./to-rgb";

const rawManifests = import.meta.glob<string>("../../../../backend/scenarios/*.scenario.json", {
  query: "?raw",
  import: "default",
  eager: true,
});
interface ManifestShape {
  id: string;
  nodes: ScenarioNode[];
}
const manifests = Object.values(rawManifests).map((raw) => JSON.parse(raw) as ManifestShape);
const manifestById = (id: string): ManifestShape => {
  const found = manifests.find((m) => m.id === id);
  if (!found) throw new Error(`no scenario file with id ${id} under backend/scenarios`);
  return found;
};

const marksOf = (nodes: readonly InkNode[], theme: Theme, color: ColorMode): [string, string][] =>
  Array.from(storyInk(nodes, theme, color), ([kind, ink]) => [kind, ink.mark]);

const isOwnInk = (n: ScenarioNode): boolean =>
  !Object.prototype.hasOwnProperty.call(KIND_SLOT, n.kind) && /^#[0-9a-f]{6}$/i.test(n.palette);

describe("the pinned marks", () => {
  it("storyInk of the manifest's own nodes gives them in every cell: every kind, in manifest order", () => {
    for (const [story, cells] of Object.entries(EXPECTED)) {
      const nodes = manifestById(story).nodes;
      for (const theme of THEMES) for (const color of COLOR_MODES) {
        expect(marksOf(nodes, theme, color), `${story} ${theme} ${color}`).toEqual(Object.entries(cells[theme][color]));
      }
    }
  });

  it("protanopia takes deuteranopia's colours, in every story", () => {
    for (const m of manifests) for (const theme of THEMES) {
      expect(marksOf(m.nodes, theme, "protanopia"), `${m.id} ${theme}`).toEqual(marksOf(m.nodes, theme, "deuteranopia"));
    }
  });
});

describe("in dark, neon and the default carry the manifest colour", () => {
  it.each(["neon", "quiet"] as const)("%s: every own kind of every manifest keeps its palette, lower-cased, as its mark", (color) => {
    let checked = 0;
    for (const m of manifests) {
      const own = m.nodes.filter(isOwnInk);
      const ink = storyInk(m.nodes, "dark", color);
      expect([...ink.keys()], m.id).toEqual(own.map((n) => n.kind));
      for (const n of own) {
        expect(ink.get(n.kind)?.mark, `${m.id} ${n.kind}`).toBe(n.palette.toLowerCase());
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("a kind that lies close to an earlier one is not stepped in dark, and is stepped on in light", () => {
    const near: InkNode[] = [
      { kind: "a", palette: "#ff6b6b" },
      { kind: "b", palette: "#ff6c6c" },
    ];
    const dark = storyInk(near, "dark", "neon");
    expect(dark.get("a")?.mark).toBe("#ff6b6b");
    expect(dark.get("b")?.mark).toBe("#ff6c6c");
    const light = storyInk(near, "light", "neon");
    expect(light.get("b")?.mark).not.toBe(light.get("a")?.mark);
  });
});

// The panel and its floor, and the engine's own surface, which is further from a mark's end than both.
const SURFACES: Record<Theme, string[]> = { dark: ["#26272a", "#1b1c1f", "#222a36"], light: ["#ffffff", "#f1f2f4", "#d0d3d8"] };

it("in every manifest, theme and mode a mark reads 3 to 1 on its surfaces and a text 4.5 on the panel and its floor", () => {
  let checked = 0;
  for (const m of manifests) for (const theme of THEMES) for (const color of COLOR_MODES) {
    for (const [kind, { mark, text }] of storyInk(m.nodes, theme, color)) {
      const where = `${m.id} ${theme} ${color} ${kind} ${mark} ${text}`;
      const on = (hex: string) => SURFACES[theme].map((s) => contrastRatio(hexToRgb01(hex), hexToRgb01(s)));
      expect(Math.min(...on(mark)), where).toBeGreaterThanOrEqual(3);
      expect(Math.min(...on(text).slice(0, 2)), where).toBeGreaterThanOrEqual(4.5);
      expect(mark + text, where).toMatch(/^(#[0-9a-f]{6}){2}$/);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(400);
});

describe("a slot kind and a colour that is not #rrggbb never enter the rule", () => {
  it("card-fraud and priya-ato hold exactly one key, decision, in every cell", () => {
    for (const id of ["card-fraud", "priya-ato"]) {
      const nodes = manifestById(id).nodes;
      for (const theme of THEMES) {
        for (const color of COLOR_MODES) {
          expect([...storyInk(nodes, theme, color).keys()], `${id} ${theme} ${color}`).toEqual(["decision"]);
        }
      }
    }
  });

  it("a node with a palette that is not six hex digits has no entry, and inkKindsOf reads the rest in manifest order", () => {
    const nodes: InkNode[] = [
      { kind: "x", palette: "rebeccapurple" },
      { kind: "y", palette: "#ABCDEF" },
      { kind: "fraud", palette: "#ff3d2e" },
      { kind: "z", palette: "#123", decision: {} as unknown as ScenarioNode["decision"] },
      { kind: "constructor", palette: "#00ff00" },
    ];
    expect(storyInk(nodes, "dark", "neon").has("x")).toBe(false);
    expect(inkKindsOf(nodes)).toEqual([
      { kind: "y", hex: "#abcdef", decision: false },
      { kind: "constructor", hex: "#00ff00", decision: false },
    ]);
    expect(storyInk(nodes, "dark", "neon").has("fraud")).toBe(false);
  });

  it("a decision node of a story is flagged so, and takes the alarm outside neon", () => {
    const nodes = manifestById("card-fraud").nodes;
    expect(inkKindsOf(nodes)).toEqual([{ kind: "decision", hex: "#ff6b6b", decision: true }]);
    expect(storyInk(nodes, "dark", "deuteranopia").get("decision")?.mark).toBe("#ff6b35");
    expect(storyInk(nodes, "dark", "monochrome").get("decision")?.mark).toBe("#ffffff");
  });
});

describe("the distance and the memo", () => {
  it("inkDistance: the contrast ratio in monochrome, one distance for protanopia and deuteranopia, OKLab otherwise", () => {
    const a = "#4da3ff";
    const b = "#f5a623";
    expect(inkDistance(a, b, "monochrome")).toBeCloseTo(contrastRatio(hexToRgb01(a), hexToRgb01(b)), 10);
    expect(inkDistance(a, b, "protanopia")).toBe(inkDistance(a, b, "deuteranopia"));
    expect(inkDistance(a, b, "neon")).toBe(inkDistance(a, b, "rainbow"));
    expect(inkDistance(a, b, "neon")).toBe(inkDistance(a, b, "tritanopia"));
    expect(inkDistance(a, a, "neon")).toBe(0);
    expect(inkDistance(a, b, "deuteranopia")).toBeLessThanOrEqual(inkDistance(a, b, "neon") + 1e-9);
  });

  it("storyInk of one manifest array is one answer: the same array gives the same map", () => {
    const nodes = manifestById("platform-access").nodes;
    expect(storyInk(nodes, "dark", "neon")).toBe(storyInk(nodes, "dark", "neon"));
    expect(storyInk(nodes, "dark", "neon")).not.toBe(storyInk(nodes, "light", "neon"));
    expect(storyInk([...nodes], "dark", "neon")).not.toBe(storyInk(nodes, "dark", "neon"));
  });
});

// The source scan: the resolver and its hook hold no wall clock, no random source, no browser
// store and no HTML sink. The twelve patterns are those of the paths piece's scan, built from parts so
// that this file holds none of the words; that file is read by nobody here. A scan that finds nothing in
// clean files is green from its first run, so each pattern is also shown to bite on a sample.
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const w = (...parts: string[]) => parts.join("");
const PATTERNS: [string, RegExp][] = [
  [w("Date", ".now"), new RegExp(`\\b${w("Date")}\\s*\\.\\s*${w("now")}\\b`)],
  [w("new ", "Date"), new RegExp(`\\b${w("new")}\\s+${w("Da", "te")}\\b`)],
  [w("performance", ".now"), new RegExp(`\\b${w("performance")}\\s*\\.\\s*${w("now")}\\b`)],
  [w("Math", ".random"), new RegExp(`\\b${w("Math")}\\s*\\.\\s*${w("random")}\\b`)],
  [w("crypto", ".random"), new RegExp(`\\b${w("crypto")}\\s*\\.\\s*${w("random")}`)],
  [w("local", "Storage"), new RegExp(`\\b${w("local", "Storage")}\\b`)],
  [w("session", "Storage"), new RegExp(`\\b${w("session", "Storage")}\\b`)],
  [w("indexed", "DB"), new RegExp(`\\b${w("indexed", "DB")}\\b`, "i")],
  [w("inner", "HTML"), new RegExp(`\\b${w("inner", "HTML")}\\b`)],
  [w("outer", "HTML"), new RegExp(`\\b${w("outer", "HTML")}\\b`)],
  [w("insertAdjacent", "HTML"), new RegExp(`\\b${w("insertAdjacent", "HTML")}\\b`)],
  [w("dangerously", "SetInnerHTML"), new RegExp(`\\b${w("dangerously", "SetInnerHTML")}\\b`)],
];
const found = (text: string): string[] => PATTERNS.filter(([, re]) => re.test(text)).map(([name]) => name);

describe("the resolver and its hook hold no clock, no random source, no browser store and no HTML sink", () => {
  it("neither source file holds a forbidden word, comments included", () => {
    for (const file of ["theme/kind-ink.ts", "store/kind-ink.ts"]) {
      const text = readFileSync(join(SRC, file), "utf8");
      expect(text.length, file).toBeGreaterThan(200);
      expect(found(text), file).toEqual([]);
    }
  });

  it("each pattern bites: a sample built from parts is found, and clean text is not", () => {
    const samples: Record<string, string> = {
      [w("Date", ".now")]: w("const t = Da", "te.no", "w();"),
      [w("new ", "Date")]: w("const d = new", " Da", "te();"),
      [w("performance", ".now")]: w("performance", ".no", "w()"),
      [w("Math", ".random")]: w("Ma", "th.ran", "dom()"),
      [w("crypto", ".random")]: w("crypto.", "randomUU", "ID()"),
      [w("local", "Storage")]: w("window.local", "Stor", "age.getItem(k)"),
      [w("session", "Storage")]: w("session", "Stor", "age.setItem(k, v)"),
      [w("indexed", "DB")]: w("window.indexed", "DB.open(n)"),
      [w("inner", "HTML")]: w("el.inner", "HT", "ML = s"),
      [w("outer", "HTML")]: w("el.outer", "HT", "ML = s"),
      [w("insertAdjacent", "HTML")]: w("el.insertAdjacent", "HT", "ML(p, s)"),
      [w("dangerously", "SetInnerHTML")]: w("{ dangerously", "SetInner", "HTML: x }"),
    };
    expect(Object.keys(samples).sort()).toEqual(PATTERNS.map(([name]) => name).sort());
    for (const [name, text] of Object.entries(samples)) expect(found(text), name).toContain(name);
    for (const clean of ["const stamp = playhead;", "const updated = nodes.map(f);", "element.textContent = s;", "store.getState().nodes"]) {
      expect(found(clean), clean).toEqual([]);
    }
  });
});
