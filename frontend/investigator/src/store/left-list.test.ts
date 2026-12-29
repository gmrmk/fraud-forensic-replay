import { beforeEach, describe, expect, it } from "vitest";
import { useLeftList } from "./left-list";

beforeEach(() => useLeftList.setState({ side: null, folded: false }));

describe("useLeftList", () => {
  it("starts on the default side, unfolded", () => {
    expect(useLeftList.getInitialState()).toMatchObject({ side: null, folded: false });
  });

  it("holds the side that was chosen and the fold", () => {
    useLeftList.getState().setSide("yours");
    useLeftList.getState().setFolded(true);
    expect(useLeftList.getState()).toMatchObject({ side: "yours", folded: true });
    useLeftList.getState().setFolded(false);
    expect(useLeftList.getState().folded).toBe(false);
  });
});
