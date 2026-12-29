/**
 * One path in the left list, of the data or of the investigator's own: a triangle, the name, the countries and the
 * miles as one button, and at its end the square that switches the line. A press on the button opens the path to its
 * stops, a second press closes it. What opens under the row is given as children.
 */
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { CustomPath } from "../../lib/marks/types";
import { lineSwitchTip, rowName, rowTip } from "../../lib/tooltip-words/paths";
import { blocksOf } from "../../lib/trail";
import { useCaseLookup } from "../../store/marks";
import { MixedSwatch, Swatch } from "../LayerRow";
import { rowTint } from "../row-tint";
import { FoldMark } from "../timeline/FoldMark";
import { tip } from "../ui/Tip";
import { YoursList } from "../yours/YoursList";
import { useStopFacts } from "./stop-facts";

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** The square of a line, or of all the lines of a kind: "mixed" while only some of them are on. */
export function LineSquare({ name, on, color, place, onPress }: { name: string; on: boolean | "mixed"; color: string; place?: string; onPress: () => void }) {
  return (
    <button
      type="button"
      data-line-square
      aria-pressed={on}
      aria-label={name}
      onClick={onPress}
      {...tip(lineSwitchTip(name, on === true, place))}
      className="grid h-full w-[25px] place-items-center hover:bg-text/10 focus-visible:![outline-offset:-2px]"
    >
      {on === "mixed" ? <MixedSwatch color={color} /> : <Swatch on={on} color={color} />}
    </button>
  );
}

interface Props {
  path: CustomPath;
  countries: readonly string[];
  /** Null for a path without two places. */
  miles: number | null;
  /** The colour of its line, which the row takes under the pointer. One of the investigator's own has none. */
  color?: string;
  /** The investigator made it. */
  own?: boolean;
  /** Where its line is drawn, for the tooltip; the map when not given. */
  place?: string;
  open: boolean;
  onPress: () => void;
  /** None where the square over the kind is the only one: the column stays, so the miles of all rows end at one edge. */
  square?: ReactNode;
  /** Stands in the place of the row's button, while the path is being renamed. */
  field?: ReactNode;
  /** The pointer or the focus came to the row, or left it. */
  onNear?: (near: boolean) => void;
  children?: ReactNode;
}

export function PathRow({ path, countries, miles, color, own = false, place, open, onPress, square, field, onNear, children }: Props) {
  const line = useRef<HTMLDivElement>(null);
  // The row and its first stop come into sight, the row last: the one that was open above it has gone and moved both.
  useLayoutEffect(() => {
    if (!open) return;
    line.current?.parentElement?.querySelector("li")?.scrollIntoView({ block: "nearest" });
    line.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const land = countries.join(", ");
  const way = miles === null ? "" : `${WHOLE.format(miles)} mi`;
  return (
    <div>
      <div
        ref={line}
        data-path-line
        {...rowTint(color ?? null)}
        className="flex h-[24px] hover:bg-text/10"
        onPointerEnter={() => onNear?.(true)}
        onPointerLeave={() => onNear?.(false)}
        onFocus={() => onNear?.(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) onNear?.(false);
        }}
      >
        {field ?? (
          <button
            type="button"
            data-path-row
            aria-expanded={open}
            aria-label={[rowName(path.name, own), land, way].filter(Boolean).join(", ")}
            onClick={onPress}
            {...tip(rowTip(path.name, path.stops.length, countries, open, own, place))}
            className="flex min-w-0 flex-1 items-center pl-3 pr-1.5 text-left font-mono text-[10px] text-text focus-visible:![outline-offset:-2px]"
          >
            <FoldMark open={open} className="mr-1.5 shrink-0" />
            <span data-path-name className="max-w-[60%] shrink-0 truncate font-semibold">
              {path.name}
            </span>
            <span data-countries className="min-w-0 flex-1 truncate pl-3 text-right text-muted">
              {land}
            </span>
            <span data-miles className="min-w-[10ch] shrink-0 pl-2 text-right tabular-nums text-muted">
              {way}
            </span>
          </button>
        )}
        <span className="w-[25px] shrink-0">{square}</span>
      </div>
      {children}
    </div>
  );
}

/** The stops of an open path: what the side Yours shows of a path, without the marks and the notes that stand outside it. */
export function PathStops({ path }: { path: CustomPath }) {
  const lookup = useCaseLookup();
  const facts = useStopFacts();
  const blocks = useMemo(() => blocksOf(path, [], [], lookup, facts), [path, lookup, facts]);
  return <YoursList path={path} blocks={blocks} lookup={lookup} inSide />;
}
