/**
 * The right-click menu's sources hold no HTML sink, no code runner, no browser store and no clock (the
 * playhead is the only clock), and no kind word in quotes (a kind comes from the manifest and the lookup,
 * never from a word typed in a component). The scan reads every non-test source under `components/tag-menu`
 * and the menu's store, placing and words. It also reads `App.tsx` and `components/Timeline.tsx` as text:
 * the menu is mounted once, in the App after the globe's note layer, and the Timeline does not import it.
 * Words are built from parts, so that this file does not hold them.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const w = (...parts: string[]) => parts.join("");

const WORDS: [string, RegExp][] = [
  [w("inner", "HTML"), new RegExp(`\\b${w("inner", "HTML")}\\b`)],
  [w("dangerously", "SetInnerHTML"), new RegExp(`\\b${w("dangerously", "SetInnerHTML")}\\b`)],
  [w("insertAdjacent", "HTML"), new RegExp(`\\b${w("insertAdjacent", "HTML")}\\b`)],
  [w("outer", "HTML"), new RegExp(`\\b${w("outer", "HTML")}\\b`)],
  [w("set", "HTML"), new RegExp(`\\.${w("set", "HTML")}\\s*\\(`)],
  [w("document", ".write"), new RegExp(`\\b${w("document")}\\s*\\.\\s*${w("write")}\\b`)],
  [w("ev", "al("), new RegExp(`\\b${w("ev", "al")}\\s*\\(`)],
  [w("new Fun", "ction"), new RegExp(`\\b${w("new")}\\s+${w("Fun", "ction")}\\b`)],
  [w("local", "Storage"), new RegExp(`\\b${w("local", "Storage")}\\b`)],
  [w("session", "Storage"), new RegExp(`\\b${w("session", "Storage")}\\b`)],
  [w("indexed", "DB"), new RegExp(`\\b${w("indexed", "DB")}\\b`, "i")],
  [w("get", "Tooltip"), new RegExp(`\\b${w("get", "Tooltip")}\\b`)],
  [w("Date", ".now"), new RegExp(`\\b${w("Date")}\\s*\\.\\s*${w("now")}\\b`)],
  [w("performance", ".now"), new RegExp(`\\b${w("performance")}\\s*\\.\\s*${w("now")}\\b`)],
];

/** A kind word between quotes, as a component would hard-code one. */
const KIND_WORDS = new RegExp(`["'\`](${["au" + "th", "log" + "in", "fra" + "ud", "pla" + "ce"].join("|")})["'\`]`);

function sources(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return /\.(ts|tsx)$/.test(path) && !/\.test\.(ts|tsx)$/.test(path) ? [path] : [];
  return readdirSync(path).flatMap((name) => sources(join(path, name)));
}
const rel = (f: string) => f.slice(SRC.length + 1).replaceAll("\\", "/");

const ROOTS = ["components/tag-menu", "store/tag-menu.ts", "lib/tag-menu/place.ts", "lib/tooltip-words/tag-menu.ts"];

describe("forbidden words in the tag menu's sources", () => {
  const files = ROOTS.flatMap((p) => sources(join(SRC, p)));

  it("scans the menu, its store, its placing and its words", () => {
    const names = files.map(rel);
    for (const must of ["components/tag-menu/TagMenu.tsx", "store/tag-menu.ts", "lib/tag-menu/place.ts", "lib/tooltip-words/tag-menu.ts"]) {
      expect(names, must).toContain(must);
    }
  });

  it.each(WORDS.map(([name, re]) => [name, re] as const))("no file holds %s", (name, re) => {
    for (const f of files) {
      expect(re.test(readFileSync(f, "utf8")), `${rel(f)} holds ${name}`).toBe(false);
    }
  });

  it("no file holds a kind word in quotes", () => {
    for (const f of files) {
      expect(KIND_WORDS.test(readFileSync(f, "utf8")), `${rel(f)} holds a kind word in quotes`).toBe(false);
    }
  });
});

describe("where the menu is mounted", () => {
  const app = readFileSync(join(SRC, "App.tsx"), "utf8");
  const mount = "<TagMenu lookup={noteLookup} map={mapInstance} />";

  it("App mounts it once, with the App's own lookup (the one that holds places), after the globe's note layer", () => {
    expect(app.split(mount)).toHaveLength(2);
    expect(app.indexOf(mount)).toBeGreaterThan(app.indexOf("<NoteGlobeLayer"));
    expect(app).toMatch(/import \{ TagMenu \} from "\.\/components\/tag-menu\/TagMenu"/);
  });

  it("the Timeline does not import it (the menu sits outside the Timeline's tree)", () => {
    const timeline = readFileSync(join(SRC, "components/Timeline.tsx"), "utf8");
    expect(timeline).not.toMatch(/TagMenu/);
  });
});
