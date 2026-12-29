/**
 * "All fields" of the menu and the card: the Inspector takes the record and the focus. It is a look, not a journey:
 * the clock stands still where it is and the camera is not asked for anything.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNavigation } from "../store/navigation";
import { usePlayhead } from "../store/playhead";
import { useSelection } from "../store/selection";
import { infoOf } from "./notes/test-fixtures";
import { showAllFields } from "./all-fields";

beforeEach(() => {
  useSelection.getState().clear();
  usePlayhead.setState({ minTime: 0, maxTime: 1000, playhead: 400, isPlaying: true });
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("showAllFields", () => {
  it("selects the record, pauses, keeps the clock and the camera, and moves the focus to the Inspector", async () => {
    document.body.innerHTML = '<button>from</button><aside aria-label="Inspector" tabindex="-1"></aside>';
    document.querySelector("button")!.focus();
    const token = useNavigation.getState().pulseToken;
    showAllFields(infoOf().match);
    expect(useSelection.getState().selected).toMatchObject({ kind: "entity", entity: { id: "rec-1" } });
    expect(usePlayhead.getState()).toMatchObject({ playhead: 400, isPlaying: false });
    expect(useNavigation.getState().pulseToken).toBe(token);
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector("aside")));
  });
});
