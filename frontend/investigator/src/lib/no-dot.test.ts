// No text the app writes joins two texts with a middle dot (U+00B7) or a bullet (U+2022). Every
// source file under src/ that is not a test is parsed, so a comment does not count, and each string,
// template part and JSX text is read, as is a dot built from its code point. A run of three dots or
// more stands for hidden characters (a card number's digits, a masked address) and is let through.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOTS = [0xb7, 0x2022];
const DOT = `[${DOTS.map((c) => String.fromCharCode(c)).join("")}]`;
const HIDDEN_RUN = new RegExp(`${DOT}{3,}`, "g");
const LONE = new RegExp(`${DOT}|&middot;|&bull;`);

const joins = (text: string): boolean => LONE.test(text.replace(HIDDEN_RUN, ""));

function dotsIn(name: string, source: string): string[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split(/\r?\n/);
  const found: string[] = [];
  const report = (node: ts.Node) => {
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line;
    found.push(`${name}: ${lines[line].trim()}`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node) || ts.isRegularExpressionLiteral(node)) {
      if (joins(node.text)) report(node);
    } else if (ts.isCallExpression(node) && /^String\.from(CharCode|CodePoint)$/.test(node.expression.getText(file))) {
      if (node.arguments.some((a) => ts.isNumericLiteral(a) && DOTS.includes(Number(a.text)))) report(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const sources = (readdirSync(SRC, { recursive: true }) as string[])
  .map((p) => relative(SRC, join(SRC, p)).replace(/\\/g, "/"))
  .filter((p) => /\.(tsx?|css)$/.test(p) && !/\.test\.tsx?$/.test(p));

describe("no dot joins two texts", () => {
  it("finds every form of the dot", () => {
    const d = String.fromCharCode(0xb7);
    const found = dotsIn(
      "x.tsx",
      [`const a = "${d}";`, "const b = `${a} " + d + " ${a}`;", `const c = <span>${d} Rule</span>;`, "const e = String.fromCharCode(0xb7);", `const f = "${d}${d}${d}${d}1234"; // 5 ${d} 6`].join("\n"),
    );
    expect(found).toHaveLength(4);
  });

  it("holds no dot in any text of the app's sources", () => {
    expect(sources.length).toBeGreaterThan(200);
    const found = sources.flatMap((p) => {
      const source = readFileSync(join(SRC, p), "utf8");
      if (p.endsWith(".css")) return joins(source.replace(/\/\*[\s\S]*?\*\//g, "")) ? [p] : [];
      return dotsIn(p, source);
    });
    expect(found).toEqual([]);
  });

  it("holds no dot in the page's title", () => {
    expect(joins(readFileSync(resolve(SRC, "..", "index.html"), "utf8"))).toBe(false);
  });
});
