/** The two forms of a time, by the clock's switch (12 or 24 hour). */
import { afterEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { timeFormNow, useMoment, useStamp, useTimeForm } from "./useMoment";
import { useClockForm } from "../store/clock-form";

const MORNING = Date.parse("2026-06-08T09:05:00-05:00");
const AFTERNOON = Date.parse("2026-06-08T17:40:00-05:00");
const before = useClockForm.getState().h24;

afterEach(() => useClockForm.setState({ h24: before }));

describe("useMoment", () => {
  it.each([
    [false, "12h", "Mon, Jun 8 at 9:05 AM", "Mon, Jun 8 at 5:40 PM"],
    [true, "24h", "Mon, Jun 8 at 09:05", "Mon, Jun 8 at 17:40"],
  ] as const)("24 hour %s is the form %s", (h24, form, morning, afternoon) => {
    useClockForm.setState({ h24 });
    expect(renderHook(() => useTimeForm()).result.current).toBe(form);
    expect(timeFormNow()).toBe(form);
    const print = renderHook(() => useMoment()).result.current;
    expect([print(MORNING), print(AFTERNOON)]).toEqual([morning, afternoon]);
  });
});
describe("useStamp", () => {
  it("follows the switch, and leaves other text alone", () => {
    useClockForm.setState({ h24: true });
    const stamp = renderHook(() => useStamp()).result.current;
    expect(stamp("2026-06-08T17:40:00-05:00")).toBe("Mon, Jun 8 at 17:40");
    expect(stamp("fp_device")).toBe("fp_device");
  });
});
