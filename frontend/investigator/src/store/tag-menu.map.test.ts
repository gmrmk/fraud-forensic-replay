/** A request says whether its records are a pressed mark's own, and whether that mark stands over the map. */
import { beforeEach, describe, expect, it } from "vitest";
import { openTagMenuFrom, useTagMenu } from "./tag-menu";

const REC = { kind: "stop", id: "rec-1" };
const press = (el: Element | null) => openTagMenuFrom({ preventDefault: () => {}, clientX: 1, clientY: 2, currentTarget: el }, [REC], "plate");

beforeEach(() => useTagMenu.setState({ req: null, seq: 0 }));

describe("openTagMenuFrom", () => {
  it("says a mark inside the map's own container stands over the map", () => {
    const box = document.createElement("div");
    box.className = "maplibregl-map";
    const mark = box.appendChild(document.createElement("button"));
    press(mark);
    expect(useTagMenu.getState().req).toMatchObject({ onMap: true });
  });

  it("says a mark of the bar, which lies over the map, does not", () => {
    press(document.createElement("button"));
    expect(useTagMenu.getState().req).toMatchObject({ onMap: false });
  });
});
