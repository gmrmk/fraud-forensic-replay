import { describe, expect, it } from "vitest";
import { partsOf, restCut, restCuts } from "./rail";

const line = (top: number, bottom = top + 14) => ({ top, bottom });

describe("restCut", () => {
  it("cuts nothing when the edge crosses no part", () => {
    expect(restCut([line(10), line(30), line(120)], 100)).toBe(0);
  });

  it("rises above the line the edge would cut", () => {
    expect(restCut([line(10), line(90)], 100)).toBe(11);
  });

  it("rises again for a part that the raised edge crosses, whatever order they come in", () => {
    // The circle at 80 to 98 is whole at 100 and cut at 89.
    expect(restCut([line(80, 98), line(90), line(10)], 100)).toBe(21);
  });
});

describe("restCuts", () => {
  const box = { top: 100, bottom: 200 };

  it("hides nothing at an edge that crosses no part", () => {
    expect(restCuts([line(60), line(100), line(150), line(186)], box)).toEqual({ head: 0, foot: 0 });
  });

  it("lowers the upper edge under the line it would cut, and again for a part that the lowered edge crosses", () => {
    expect(restCuts([line(90), line(120)], box)).toEqual({ head: 5, foot: 0 });
    // The circle at 102 to 130 is whole at 100 and cut at 105.
    expect(restCuts([line(120, 150), line(90), line(102, 130)], box)).toEqual({ head: 51, foot: 0 });
  });

  it("cuts both edges when both cross a line", () => {
    expect(restCuts([line(90), line(190, 210)], box)).toEqual({ head: 5, foot: 11 });
  });
});

describe("partsOf", () => {
  const boxed = (el: Element, top: number, bottom: number) => (el.getBoundingClientRect = () => ({ top, bottom }) as DOMRect);

  it("ties the shade of the selected block to its first line, so no empty shaded band is left at the edge", () => {
    const list = document.createElement("div");
    list.innerHTML = '<div data-on><button data-head><span></span></button></div>';
    boxed(list.querySelector("[data-on]")!, 90, 150);
    boxed(list.querySelector("span")!, 95, 110);
    // An edge at 93 lies under the shade's top and above the first line: it rises above the shade.
    expect(restCut(partsOf(list), 93)).toBe(4);
    // An edge under the first line leaves the shade, which then has words in it.
    expect(restCut(partsOf(list), 120)).toBe(0);
    // At the upper edge the shade ties nothing: its first line is whole at 93 and stays.
    expect(restCuts(partsOf(list), { top: 93, bottom: 300 }).head).toBe(0);
  });
});
