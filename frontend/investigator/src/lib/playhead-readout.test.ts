import { describe, expect, it, vi } from "vitest";
import { buildTxDays, todayTotals } from "./playhead-readout";
import { houstonDayKey } from "./houston-day";

describe("buildTxDays and todayTotals", () => {
  const T0 = Date.parse("2026-05-14T20:00:00Z"); // 3:00 PM Houston, May 14
  const txs = Array.from({ length: 200 }, (_, i) => ({
    // 100 on May 14 Houston, 100 on May 15 Houston.
    timestamp: new Date(T0 + (i < 100 ? i : 24 * 60 + i) * 60_000).toISOString(),
    amount: 10 + (i % 7),
  }));

  it("holds each transaction's time, Houston day and amount", () => {
    const days = buildTxDays(txs);
    expect(days).toHaveLength(200);
    expect(days[0]).toEqual({ ts: T0, day: houstonDayKey(T0), amount: 10, declined: false });
    expect(days[150].day).toBe(houstonDayKey(Date.parse(txs[150].timestamp)));
    expect(days[0].day).not.toBe(days[150].day);
  });

  it("counts the transactions that share the playhead's Houston day and have happened", () => {
    const days = buildTxDays(txs);
    const at = T0 + 9 * 60_000; // the tenth transaction of May 14 has just happened
    const want = txs.slice(0, 10).reduce((sum, t) => sum + t.amount, 0);
    expect(todayTotals(days, at)).toEqual({ auths: 10, declined: 0, spend: want });
    expect(todayTotals(days, T0 - 1)).toEqual({ auths: 0, declined: 0, spend: 0 });
  });

  it("counts a declined swipe and leaves its amount out of the spend", () => {
    const row = (amount: number, code: string) => ({ timestamp: new Date(T0).toISOString(), amount, auth_response_code: code });
    const days = buildTxDays([row(580.4, "05"), row(580.4, "00"), row(1240, "")]);
    expect(todayTotals(days, T0)).toEqual({ auths: 3, declined: 1, spend: 580.4 + 1240 });
  });

  it("sixty tallies cost one day key each, not one for each transaction", () => {
    const days = buildTxDays(txs);
    const keys = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
    for (let i = 0; i < 60; i++) todayTotals(days, T0 + i * 1000);
    expect(keys).toHaveBeenCalledTimes(60);
  });
});
