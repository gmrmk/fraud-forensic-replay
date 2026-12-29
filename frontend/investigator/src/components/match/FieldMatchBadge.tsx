/**
 * FieldMatchBadge - a MatchBadge that works out its own count and tone from the
 * loaded data, for callers holding only a (field, value): a decision input tagged
 * with its pivot column, the Inspector's rows, the rows of Activity History.
 *
 * The count is the number of rows of the Matches it opens, made by the same function.
 *
 * terminal_id is the one value counted over all cards: its rows are asked for as soon
 * as the badge stands, so that the count is right before the press.
 */
import { memo, useEffect, useMemo } from "react";
import { MatchBadge } from "./MatchBadge";
import { useTerminalRows } from "./terminal-rows";
import { otherCounts, withExtraTransactions } from "../../lib/matches";
import type { MatchableField, PivotContext } from "../../lib/matches";
import { fieldMatchSet } from "../../lib/match-set";
import { usePivotData } from "../../store/pivot-data";

interface Props {
  field: MatchableField;
  value: string;
  /** The loaded rows when left out. */
  context?: PivotContext;
}

// The left list is drawn again at every frame of play, its counts are not.
export const FieldMatchBadge = memo(function FieldMatchBadge({ field, value, context }: Props) {
  const data = usePivotData();
  const crossCard = field === "terminal_id" && !!value;
  const extra = useTerminalRows((s) => (crossCard ? s.rows[value] : undefined));
  const status = useTerminalRows((s) => (crossCard ? s.status[value] : undefined));
  const load = useTerminalRows((s) => s.load);
  useEffect(() => {
    if (crossCard) load(value);
  }, [crossCard, value, load]);

  const counted = useMemo(() => {
    if (!value) return null; // no terminal / no value is not a group to match
    const own = context ?? { ...data, places: [] };
    const all = extra ? withExtraTransactions(own, extra) : own;
    return { count: fieldMatchSet(field, value, all, null).rows.length, others: otherCounts(field, value, all) };
  }, [field, value, context, data, extra]);

  // No count stands while the other cards' rows are awaited.
  if (!counted || (crossCard && status !== "ok" && status !== "error")) return null;
  return <MatchBadge field={field} value={value} {...counted} />;
});
