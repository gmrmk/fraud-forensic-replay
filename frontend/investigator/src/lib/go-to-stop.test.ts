/**
 * Going to a stop: the record is selected at its own time by the app's one navigation, and the globe turns there at
 * the zoom it has. A press on the globe itself moves no camera, and a stop without a place turns nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNavigation } from "../store/navigation";
import { infoOf } from "./notes/test-fixtures";
import { goToStop } from "./go-to-stop";

const navigate = vi.fn();
const panTo = vi.fn();
beforeEach(() => {
  navigate.mockReset();
  panTo.mockReset();
  useNavigation.setState({ navigate, panTo });
});

describe("goToStop", () => {
  it("selects without the camera's own move, then turns the globe to the place", () => {
    const info = infoOf({ lngLat: { lng: 3.4, lat: 6.4 } });
    goToStop(info);
    expect(navigate).toHaveBeenCalledWith(info.match, { pan: false });
    expect(panTo).toHaveBeenCalledWith({ lng: 3.4, lat: 6.4 });
  });

  it("leaves the camera alone for a press on the globe, and for a stop that has no place", () => {
    goToStop(infoOf({ lngLat: { lng: 3.4, lat: 6.4 } }), false);
    goToStop(infoOf({ lngLat: null }));
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(panTo).not.toHaveBeenCalled();
  });
});
