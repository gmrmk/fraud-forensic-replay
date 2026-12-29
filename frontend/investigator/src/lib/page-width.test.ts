// The script of index.html that says how wide a phone lays the page out.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const html = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../index.html"), "utf8");
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

const DEVICE = "width=device-width, initial-scale=1";

/** Runs the script for a screen and gives what the page asks for now, and after the screen was turned. */
function asked(width: number, height: number, type?: string) {
  const meta = { content: "" };
  let turned = () => {};
  const screen = { width, height, orientation: type && { type, addEventListener: (_: string, f: () => void) => { turned = f; } } };
  new Function("screen", "document", script)(screen, { querySelector: (q: string) => (q === 'meta[name="viewport"]' ? meta : null) });
  return { now: meta.content, turn: (next: Partial<typeof screen>) => { Object.assign(screen.orientation as object, next.orientation); Object.assign(screen, { width: next.width ?? screen.width, height: next.height ?? screen.height }); turned(); return meta.content; } };
}

describe("the width the page is laid out at", () => {
  it("is a phone's own width nowhere: 960 upright, 1160 sideways", () => {
    expect(asked(402, 874, "portrait-primary").now).toBe("width=960");
    expect(asked(874, 402, "landscape-primary").now).toBe("width=1160");
  });

  it("is 1160 sideways on a phone that never turns its screen's width", () => {
    const phone = asked(402, 874, "portrait-primary");
    expect(phone.turn({ orientation: { type: "landscape-secondary" } as never })).toBe("width=1160");
    expect(phone.turn({ orientation: { type: "portrait-primary" } as never })).toBe("width=960");
  });

  it("is a tablet's own width where that is wide enough", () => {
    expect(asked(1133, 744, "landscape-primary").now).toBe(DEVICE);
    expect(asked(744, 1133, "portrait-primary").now).toBe("width=960");
    expect(asked(1024, 1366, "portrait-primary").now).toBe(DEVICE);
  });

  it("is the window's own on a computer, and a browser that knows no orientation counts as upright", () => {
    expect(asked(1920, 1080, "landscape-primary").now).toBe(DEVICE);
    expect(asked(390, 844).now).toBe("width=960");
  });
});
