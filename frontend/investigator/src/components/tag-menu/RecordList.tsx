// frontend/investigator/src/components/tag-menu/RecordList.tsx
// The rows of the right-click menu's list of records: those under one press, or at one place, one row for every
// record it is given, in the order given, each row a press that picks that record. Line one is the record's long name,
// never cut, line two its time. Rows that all fall on one day have the day once, over them, and their hour each. A stack of hundreds scrolls in the box (no cap, no count line, nothing else drawn).
// A record that is held against has the map's small red dot before its name.
//
// What this file does not do: it places nothing, takes no focus, answers no key and closes nothing (the menu
// does), writes no mark, and holds no word of its own: the name and the row tooltip come from
// `lib/tooltip-words/tag-menu`, the kind's label from the manifest, the time in the clock's form.
import type { ReactElement } from "react";
import { BAR_FOCUS_RING } from "../../lib/bar-metrics";
import { canonicalKind, recordKey, type RecordRef } from "../../lib/marks/types";
import { LIST_NAME, LIST_ROW_TIP, timeLine } from "../../lib/tooltip-words/tag-menu";
import { useMoment } from "../../hooks/useMoment";
import { useSchema } from "../../store/schema";
import { useHeld } from "../globe-fan/use-held";
import { longNameOf, type RecordLookup } from "../notes/record-lookup";
import { kindLabelOf } from "../record-window/record-window";
import { tip } from "../ui/Tip";

// The margin keeps a row that the keyboard scrolls to clear of the date held at the top.
const ROW = `flex min-h-[30px] w-full shrink-0 scroll-mt-6 flex-col justify-center px-2 text-left normal-case tracking-normal text-text ${BAR_FOCUS_RING}`;

interface Props {
  records: readonly RecordRef[];
  lookup: RecordLookup;
  onPick: (r: RecordRef) => void;
  /** A press goes to the record and opens no menu, so no row says that one opens. */
  goes?: boolean;
}

export function RecordList({ records, lookup, onPick, goes = false }: Props): ReactElement {
  const nodes = useSchema((s) => s.nodes);
  const clock = useMoment();

  // A record the lookup no longer holds draws no row.
  const rows = records.flatMap((record) => {
    const info = lookup(record);
    return info ? [{ record, info, time: info.time !== null ? clock(info.time) : null }] : [];
  });
  const held = useHeld(rows.map((r) => r.info));
  // A moment is written "day at hour" in every form of the clock.
  const [first, ...rest] = rows.map((r) => (r.time?.includes(" at ") ? r.time.split(" at ")[0] : null));
  const day = first && rest.length > 0 && rest.every((d) => d === first) ? first : null;

  return (
    <div role="group" aria-label={LIST_NAME} data-record-list className="foot-cue max-h-[176px] overflow-y-auto">
      {/* Held at the top: a row further down shows its hour only. */}
      {day && <div className="sticky top-0 bg-[rgb(var(--panel-base))] px-2 pt-1 text-[9px] text-muted">{day}</div>}
      {rows.map(({ record, info, time }) => {
        const headline = `${kindLabelOf(canonicalKind(record.kind), nodes)}: ${info.headline}`;
        return (
          <button
            key={recordKey(record)}
            type="button"
            role="menuitem"
            onClick={() => onPick(record)}
            {...tip([goes ? null : LIST_ROW_TIP, headline, time !== null ? timeLine(time) : null])}
            className={ROW}
          >
            <span className="block w-full text-[10px] [overflow-wrap:anywhere]">
              {held(info) && <span data-held role="img" aria-label="in red" className="mr-1 inline-block h-[7px] w-[7px] rounded-full" style={{ backgroundColor: "var(--alarm)" }} />}
              {longNameOf(info.match)}
            </span>
            {time !== null ? <span className="block w-full truncate text-[9px] text-muted">{day ? time.slice(day.length + 4) : time}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
