// The track is drawn flat: no wash behind the dots, no shadow round a dot or under a word, and each
// lane's line in one colour from end to end. The times between the events of a burst stand in the
// tooltip of its first dot, not as words on the track.
//
// Two of the checks read the source, because happy-dom drops a style that carries var().
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(resolve(here, file), "utf8");

describe("the track's marks are flat", () => {
  for (const file of ["CaseTimelineLayer.tsx", "rows/RowDot.tsx", "TransferPathOverlay.tsx"]) {
    it(`${file} draws no shadow and no gradient`, () => {
      expect(read(file)).not.toMatch(/boxShadow|textShadow|gradient\(/);
    });
  }

  it("each lane's line is its kind's colour at one strength", () => {
    expect(read("CaseTimelineLayer.tsx")).toContain("background: paint(k, 0.45)");
  });
});
