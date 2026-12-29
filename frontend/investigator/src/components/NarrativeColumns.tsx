import { Fragment, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useTimeForm } from "../hooks/useMoment";
import { isRefused } from "../lib/declined";
import { HOU_TZ } from "../lib/houston-day";
import { sentenceValue } from "../lib/plain-case";
import { clock, usd } from "../lib/time-words";
import { useSchema } from "../store/schema";
import { slotFor } from "../theme/entity-mapping";
import { entityOf, idOf, kindOf, moneyOf, rowTip, type EventRow, type NarrativeRow } from "./narrative-row";
import { headlineOf } from "./notes/record-lookup";
import { rowTint } from "./row-tint";
import { TargetButton } from "./target/TargetButton";

// Built once: the list redraws at every playback frame.
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: HOU_TZ, weekday: "long", month: "long", day: "numeric" });

export type { NarrativeRow };

/** Where the list stood when it was taken away, and its first row then. */
export interface ListPlace { first: string; top: number }

interface Props<Row extends EventRow> {
  rows: readonly Row[];
  /** The clock: the first line has no heading while it is of the clock's day. */
  playhead: number;
  /** The selected record, whose row is shaded. */
  selectedId: string | null;
  /** The counts of a row, on a line of their own, or null. */
  badgesOf?: (row: Row) => ReactNode;
  /** Where the list keeps its place while it is away. It takes the place again if its first row is still the same. */
  stood?: RefObject<ListPlace | null>;
  onRow: (row: Row) => void;
  /** A right press, or the keyboard's menu key, on a row. */
  onMenu: (event: MouseEvent<HTMLElement>, row: Row) => void;
  /** A press on a row goes to its place by itself, so no row has a button for that. */
  rowGoes?: boolean;
  /** The colour of a row's kind where the story gives its kind one of its own. */
  inkOf?: (row: Row) => string | undefined;
  /** The rows of an open Matches: a second line under the name, what the list knows each row by, and the name and
   *  state of a row that says others than its record's own. */
  matches?: {
    detail: (row: Row) => readonly string[];
    says?: (row: Row) => { place: string; state: string } | undefined;
    props: (row: Row) => { "data-match-key": string; "data-later"?: true; tabIndex: number };
  };
}

/** The left list: a line for each event in four columns, when, where, its state and
 *  its amount, and a heading where the day changes. The columns are one grid, so every line shares their
 *  edges; on a narrow screen the state stands under the amount and the place keeps its width. A row whose
 *  record has a place has its button to the map at its right. */
export function NarrativeColumns<Row extends EventRow>({ rows, playhead, selectedId, badgesOf, onRow, onMenu, stood, rowGoes = false, inkOf, matches }: Props<Row>) {
  const nodeFor = useSchema((s) => s.nodeFor);
  const form = useTimeForm();
  const box = useRef<HTMLDivElement>(null);
  const first = rows[0] ? idOf(rows[0]) : "";
  useLayoutEffect(() => {
    const list = box.current!;
    if (stood?.current?.first === first) list.scrollTop = stood.current.top;
    return () => {
      if (stood) stood.current = { first, top: list.scrollTop };
    };
  }, [stood, first]);
  return (
    <div ref={box} data-narrative-columns className="overflow-y-auto">
      {rows.map((e, i) => {
        const entity = entityOf(e);
        const id = idOf(e);
        const node = nodeFor(kindOf(e));
        const money = moneyOf(e);
        const refused = money !== null && isRefused(money);
        // An ordinary approved purchase has no state to name, and an account change is named where the place stands.
        const state = refused ? (e.kind === "transfer" ? "Blocked" : "Declined") : e.kind === "auth" || e.kind === "account_event" ? "" : (node?.label ?? "");
        const alarm = slotFor(kindOf(e)) === "alarm";
        // A record without a time has neither a time nor a day.
        const day = e.ts > 0 ? DAY.format(e.ts) : null;
        const ink = inkOf?.(e);
        const detail = matches?.detail(e) ?? [];
        const says = matches?.says?.(e);
        return (
          <Fragment key={id}>
            {day !== null && day !== DAY.format(i === 0 ? playhead : rows[i - 1].ts) ? <div data-day className="text-[9px] text-muted">{day}</div> : null}
            <div
              data-line
              {...rowTip(e, node)}
              {...rowTint(alarm ? "rgb(var(--alarm-rgb))" : (ink ?? null))}
              role="button"
              tabIndex={0}
              {...matches?.props(e)}
              aria-current={id === selectedId ? "true" : undefined}
              onClick={() => onRow(e)}
              onContextMenu={(ev) => onMenu(ev, e)}
              onKeyDown={(ev) => {
                if (ev.target !== ev.currentTarget) return;
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  onRow(e);
                }
              }}
              className="relative cursor-pointer text-[11px] text-text focus-visible:![outline-offset:-2px]"
            >
              <span data-time className="text-muted">{day === null ? "" : clock(e.ts, form)}</span>
              <span data-place>
                {says?.place ?? (e.kind === "transfer" ? sentenceValue(e.transfer.rail) : headlineOf(entity))}
              </span>
              {/* A story's own record has no amount, so its state ends at the line's edge. */}
              <span data-state className={`${alarm ? "text-[color:var(--alarm-on-panel)]" : "text-muted"} ${e.kind === "entity" ? "col-span-2 text-right" : ""}`} style={{ color: ink }}>
                {says?.state ?? state}
              </span>
              <span data-amount className="font-semibold">
                {money === null ? null : refused ? <s className="font-normal text-muted">{usd(money.amount)}</s> : usd(money.amount)}
              </span>
              <span data-counts className="text-muted">{badgesOf?.(e)}</span>
              <span data-go>{rowGoes ? null : <TargetButton entity={entity} variant="row" />}</span>
              {detail.length === 0 ? null : (
                <span data-detail className="text-[9px] text-muted">
                  {detail.map((words) => (
                    <span key={words}>{words}</span>
                  ))}
                </span>
              )}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
