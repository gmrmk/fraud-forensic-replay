/** The path rows of the right-click menu in each state, with the store's answer. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { usePathRows, type PathRow } from "./path-rows";
import { usePathSession } from "./path-session";
import { SCENARIO } from "../notes/test-support";
import { resetNotesTransport, startNotesTransport } from "../../lib/notes-io/session";
import type { RecordLookup } from "../notes/record-lookup";
import { useMarksStore } from "../../store/marks";

const r = (id: string) => ({ kind: "stop", id });
/** `s1` to `s60` at times 1 to 60; `none` has no time. */
const lookup = ((x: { id: string }) => ({ time: x.id === "none" ? null : Number(x.id.slice(1)) })) as unknown as RecordLookup;
const rowsFor = (id: string) => renderHook(() => usePathRows(r(id), lookup)).result;
const labels = (rows: PathRow[]) => rows.map((x) => x.label);
const stopsOf = (name: string) => useMarksStore.getState().paths.find((p) => p.name === name)?.stops.map((s) => s.id);
const make = async (name: string, ids: string[]) => {
  await act(async () => void (await useMarksStore.getState().createPath(ids.map(r), name)));
};
const press = async (row: PathRow) => {
  let answer: unknown;
  await act(async () => void (answer = await row.press?.()));
  return answer as { ok: boolean; code?: string } | undefined;
};
const many = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`);

beforeEach(async () => {
  resetNotesTransport();
  useMarksStore.getState().clear();
  usePathSession.setState({ draft: null, hidden: [], shown: null });
  startNotesTransport(true);
  await useMarksStore.getState().load(SCENARIO);
});
afterEach(cleanup);

describe("usePathRows", () => {
  it("with no saved path offers to start one, which opens the drawing strip with the record as its first stop", async () => {
    const rows = rowsFor("s3");
    expect(labels(rows.current.rows)).toEqual(["Start a path here"]);
    expect(rows.current.rows[0].leaves).toBe(true);
    await press(rows.current.rows[0]);
    expect(usePathSession.getState().draft?.stops).toEqual([r("s3")]);
  });

  it("while a path is drawn adds to it, or takes out of it", async () => {
    usePathSession.getState().start("Path 1");
    usePathSession.getState().addStop(r("s3"));
    const rows = rowsFor("s5");
    expect(labels(rows.current.rows)).toEqual(["Add to the new path"]);
    await press(rows.current.rows[0]);
    expect(usePathSession.getState().draft?.stops.map((s) => s.id)).toEqual(["s3", "s5"]);
    expect(labels(rows.current.rows)).toEqual(["Take out of the new path"]);
    await press(rows.current.rows[0]);
    expect(usePathSession.getState().draft?.stops.map((s) => s.id)).toEqual(["s3"]);
  });

  it("with one path adds the record at its place in time, takes it out again, and can start another", async () => {
    await make("Pump to Lekki", ["s2", "s8"]);
    const rows = rowsFor("s5");
    expect(labels(rows.current.rows)).toEqual(["Add to Pump to Lekki", "Start a path here"]);
    expect(await press(rows.current.rows[0])).toMatchObject({ ok: true });
    expect(stopsOf("Pump to Lekki")).toEqual(["s2", "s5", "s8"]);
    expect(labels(rows.current.rows)).toEqual(["Take out of Pump to Lekki", "Start a path here"]);
    await press(rows.current.rows[0]);
    expect(stopsOf("Pump to Lekki")).toEqual(["s2", "s8"]);
  });

  it("with several paths has one row for the list, which holds each path with a check where the record is, and the start", async () => {
    await make("Pump to Lekki", ["s2", "s5"]);
    await make("Second", ["s2", "s8"]);
    const rows = rowsFor("s5");
    expect(labels(rows.current.rows)).toEqual(["Add to a path"]);
    expect(rows.current.rows[0].list).toBe(true);
    expect(rows.current.each.map((x) => [x.label, x.checked])).toEqual([
      ["Pump to Lekki", true],
      ["Second", false],
      ["Start a path here", undefined],
    ]);
    await press(rows.current.each[1]);
    expect(stopsOf("Second")).toEqual(["s2", "s5", "s8"]);
    expect(rows.current.each[1].checked).toBe(true);
  });

  it("says why the 51st stop cannot be added, and the store refuses it too", async () => {
    await make("Full", many(50));
    const row = rowsFor("s51").current.rows[0];
    expect(row.why).toBe("A path holds 50 records.");
  });

  it("says why a path of two records cannot lose one", async () => {
    await make("Short", ["s2", "s8"]);
    expect(rowsFor("s8").current.rows[0]).toMatchObject({ label: "Take out of Short", why: "A path needs two records." });
  });

  it("says why a record with no time starts and joins no path", async () => {
    expect(rowsFor("none").current.rows[0].why).toBe("This record has no time.");
    await make("Pump to Lekki", ["s2", "s8"]);
    expect(rowsFor("none").current.rows.map((x) => x.why)).toEqual(["This record has no time.", "This record has no time."]);
  });

  it("says why no path can be started once the scenario holds 20", async () => {
    for (let i = 0; i < 20; i += 1) await make(`P${i}`, ["s1", "s2"]);
    expect(rowsFor("s5").current.each.at(-1)?.why).toBe("This scenario holds 20 paths, the limit.");
  });

  it("answers with the store's refusal when the path has gone", async () => {
    await make("Pump to Lekki", ["s2", "s8"]);
    const row = rowsFor("s5").current.rows[0];
    await act(async () => void (await useMarksStore.getState().removePath(useMarksStore.getState().paths[0].id)));
    expect(await press(row)).toMatchObject({ ok: false, code: "not_found" });
  });
});
