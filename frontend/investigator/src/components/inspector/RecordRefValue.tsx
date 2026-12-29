// frontend/investigator/src/components/inspector/RecordRefValue.tsx
// A field with a ref prints the record's name in the id's place, and a press on the name opens the
// record. Which
// fields do this is the manifest's: a node declares `refs`, `record-refs.ts` resolves a value, and
// this file draws what it got. Nothing here names a field or a kind of a pack. A history of records
// (RecordRows) opens its lines the same way.
import { useState, type MouseEvent, type ReactNode } from "react";
import { selectedToEntity } from "../../lib/adapters/ffr-seed";
import { refusedText } from "../../lib/declined";
import { MoneyText } from "../MoneyText";
import type { EntityMatch } from "../../lib/matches";
import type { ResolvedRef } from "../../lib/record-refs";
import { recordRefName, recordRefWords } from "../../lib/tooltip-words/inspector";
import { useTimeForm } from "../../hooks/useMoment";
import { clock } from "../../lib/time-words";
import { useNavigation } from "../../store/navigation";
import { useSchema } from "../../store/schema";
import { tip } from "../ui/Tip";

interface Props {
  /** The field's values: the members of a list, or the one value. */
  values: readonly unknown[];
  /** One result for each value, in the value's order; null where the value names no record. */
  results: readonly (ResolvedRef | null)[];
  /** True when the field's value is a list: each value then stands on a line of its own. */
  list: boolean;
}

// The pivot button's look (ManifestFieldsSection) with one dotted mark under the name, in the text's
// own colour. Each name line is 24 px tall (WCAG 2.5.8, the size route; design R7).
const LINK_CLASS =
  "inline-flex min-h-[24px] items-center text-right underline decoration-dotted underline-offset-2 transition hover:text-[color:var(--r1-on-inspector)] focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";

/** The press selects the record, pauses the playhead and flies the camera, as every other surface
 *  that opens a record does (navigate). Inside the Inspector the scroll then returns to the top and
 *  focus goes to the panel, since the pressed button leaves with the record it was in; the panel
 *  and the scroll element are read first, while the button is still in them. In a pop-out window
 *  there is no such panel, so the window keeps its scroll and its focus. */
function useOpenRecord() {
  const navigate = useNavigation((s) => s.navigate);
  return (event: MouseEvent<HTMLButtonElement>, match: EntityMatch) => {
    const panel = event.currentTarget.closest<HTMLElement>('aside[aria-label="Inspector"]');
    const scroller = event.currentTarget.closest<HTMLElement>("[data-inspector-scroll]");
    navigate(match);
    if (!panel) return;
    if (scroller) scroller.scrollTop = 0;
    panel.focus();
  };
}

/** How many lines of a history stand before "Show more". */
const SHOWN = 5;

const ROW_CLASS =
  "flex min-h-[24px] w-full items-center justify-between gap-2 text-left font-mono text-[10px] transition-colors hover:bg-text/10 focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";

/** A history of records: each line is a button that opens its record. A line is the record's day,
 *  underlined as a record's name is so that it reads as a press before the pointer is on it, a mark
 *  when the list gives one, and at the right end what the list says about the record. Give the list
 *  the open record's id as its key, so that it starts short on each record. */
export function RecordRows({ rows }: { rows: readonly { match: EntityMatch; mark?: ReactNode; end: ReactNode }[] }) {
  const open = useOpenRecord();
  const form = useTimeForm();
  const nodes = useSchema((s) => s.nodes);
  const [all, setAll] = useState(false);
  return (
    <>
      {(all ? rows : rows.slice(0, SHOWN)).map(({ match, mark, end }) => {
        const { id, timestamp } = selectedToEntity(match);
        const kind = match.kind;
        const kindLabel = nodes.find((n) => n.kind === kind)?.label ?? kind;
        return (
          <button
            key={id}
            type="button"
            data-record-id={id}
            data-record-kind={kind}
            {...tip(recordRefWords(kindLabel, id, timestamp, form))}
            onClick={(e) => open(e, match)}
            className={ROW_CLASS}
          >
            <span className="flex min-w-0 items-baseline gap-1">
              <span className="text-[color:var(--text-faint-on-inspector)] underline decoration-dotted underline-offset-2">
                {new Date(timestamp).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" })}
                <span className="sr-only"> at {clock(timestamp, form)}</span>
              </span>
              {mark}
            </span>
            {end}
          </button>
        );
      })}
      {rows.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll((a) => !a)} className={ROW_CLASS}>
          <span className="text-muted underline underline-offset-2">{all ? "Show less" : "Show more"}</span>
        </button>
      )}
    </>
  );
}

export function RecordRefValue({ values, results, list }: Props) {
  const press = useOpenRecord();
  const form = useTimeForm();

  const items = results.map((r, i) => {
    if (!r) return <span>{String(values[i])}</span>;
    const entity = selectedToEntity(r.match);
    const at = entity.timestamp;
    // Nothing beside this name gives the record's status, so a refused one says it in the name.
    // The entity's mark decides: a record that only has its own word for a status stays as it is.
    const name = entity.refused ? refusedText(r.name, entity.fields) : r.name;
    return (
      <button
        type="button"
        aria-label={recordRefName(r.kindLabel, name)}
        data-record-id={r.id}
        data-record-kind={r.kind}
        {...tip(recordRefWords(r.kindLabel, r.id, Number.isFinite(at) && at > 0 ? at : null, form))}
        onClick={(e) => press(e, r.match)}
        className={LINK_CLASS}
      >
        {/* One span: the button is a flex box, which drops the space between its parts. */}
        {entity.refused ? (
          <span>
            <MoneyText text={name} row={entity.fields} />
          </span>
        ) : (
          name
        )}
      </button>
    );
  });

  if (!list) return <>{items[0]}</>;
  return (
    <>
      {items.map((item, i) => (
        <span key={i} className="block">
          {item}
        </span>
      ))}
    </>
  );
}
