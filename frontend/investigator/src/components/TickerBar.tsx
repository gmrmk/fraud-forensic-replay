/**
 * TickerBar - horizontal strip above the Timeline. Shows ONE
 * event at a time, derived from the playhead position. Click body
 * to fire navigate(); arrow buttons step events.
 *
 * A story with decisions has a second list: the two counts between the arrows say which one they
 * walk. With the decisions lit the line is DecisionLine and the strip may stand taller.
 * The current decision is the last one the playhead has passed, so the playhead stays the only
 * state: which list is lit is kept here and not saved.
 *
 * While a path is shown there is a third count, its stops, and the arrows can walk those in the
 * path's own order. The line is then the event line of the stop, built from the record itself: a
 * record that draws as a bar is not among the items, and a solo leaves records out of them.
 *
 * While Matches is open the matches stand in the place of the events, the arrows walk them in time
 * order, and the path rests. Their line is built from the record too.
 *
 * Schema-driven: consumes TickerItem[] from the stream layer
 * (lib/ticker-stream). Row content (kind label, primary,
 * secondary) renders from the manifest node carried on each item,
 * never from hardcoded per-kind switches. A new scenario kind renders
 * free once its manifest node declares label/palette/primary/secondary.
 *
 * Architectural bridge note: useNavigation.navigate accepts EntityMatch,
 * not the abstract item shape. This component bridges by pairing
 * item.kind with item.raw (the intact original row) at navigate-call
 * time for the seed kinds, and finds a manifest kind's loaded entity by
 * kind and id in the pivot-data store.
 *
 * The shell is a square <Panel material="instrument"> and the prev/next steppers are FocusButtons.
 * The kind label takes its colour from the risk-ramp and alarm tokens (index.css), so fraud survives
 * every color mode.
 *
 * Phase 5 (L): the load-bearing `absolute bottom-[119px] left-3 right-3` offset
 * is gone. The ticker now rides the unified bottom-stack flex container in
 * App.tsx (attribution > ticker > timeline, anchored at bottom-0), so its
 * pixel position is the FLOW height of the stack, not a static magic number.
 * The bar fills the container width (the 12px gutters live on the container);
 * `h-9` (36px) keeps its measured height. A prior session lost this position by
 * dropping the offset WITHOUT the flex parent (see DOCTRINE-CATCHES 2026-05-28);
 * the container is the replacement anchor, not a regression.
 */
import { useEffect, useMemo, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePlayhead } from "../store/playhead";
import { useNavigation } from "../store/navigation";
import { usePivotData } from "../store/pivot-data";
import { useStoryInk } from "../store/kind-ink";
import { useSchema } from "../store/schema";
import { useShownDecisions } from "../hooks/useShownDecisions";
import { useCaseLookup } from "../store/marks";
import { useSelection } from "../store/selection";
import { accountEventToEntity, selectedToEntity } from "../lib/adapters/ffr-seed";
import { plainLine, titleLabel } from "../lib/plain-case";
import { landingOf } from "../lib/boot-focus";
import { goToStop } from "../lib/go-to-stop";
import { currentIndex as matchAt, singular, stepIndex, type MatchRow } from "../lib/match-set";
import { recordKey } from "../lib/marks/types";
import { stepsWords } from "../lib/tooltip-words/steps";
import { buildTickerStream, type TickerItem } from "../lib/ticker-stream";
import { toneOf } from "../lib/verdicts";
import type { EntityMatch } from "../lib/matches";
import { useMatches } from "../store/matches";
import { litList, useStripCount, type StripList } from "../store/strip-count";
import { useMatchSet } from "../store/match-set";
import { useMoment } from "../hooks/useMoment";
import { linkFromSelected } from "./notes/record-lookup";
import { usePickedPath, useWalkPath } from "./paths/path-session";
import { Panel, FocusButton } from "./ui";
import { tip } from "./ui/Tip";
import { DecisionLine } from "./DecisionLine";
import { MoneyText } from "./MoneyText";
import { TONE_STYLE } from "./verdict/tone-style";

interface Props {
  items: TickerItem[];
}

/** What the line says of an item. A change to the account takes the words the Inspector and the adapter
 *  use, and its second part goes when the first already says it ("Email changed"). */
function lineWords(item: TickerItem): { primary: string; secondary: string } {
  const primary =
    item.kind === "account_event" ? plainLine(accountEventToEntity(item.raw as never).displayMetadata.primaryLabel) : item.primary;
  const { secondary } = item;
  return { primary, secondary: primary.toLowerCase().includes(secondary.toLowerCase()) ? "" : secondary };
}

/** "  4 of 1,230": the first number takes the width of the second, so a count keeps one width. */
function countOf(at: number, of: number): string {
  const [n, all] = [at.toLocaleString("en-US"), of.toLocaleString("en-US")];
  const room = all.slice(0, Math.max(0, all.length - n.length)).replace(/\d/g, "\u2007").replace(/,/g, "\u2008");
  return `${room}${n} of ${all}`;
}

/** One of the counts. The lit one is the list the arrows walk. */
function Count({ id, label, count, lit, words, onPick }: {
  id: string; label: string; count: string; lit: boolean; words: string[]; onPick: () => void;
}) {
  return (
    <FocusButton
      data-testid={id}
      aria-pressed={lit}
      onClick={onPick}
      {...tip(words)}
      className="group flex items-center gap-2 px-3 border-l border-panel-border font-mono text-[9px] tracking-widest whitespace-nowrap hover:bg-accent/5 aria-pressed:shadow-[inset_0_-2px_0_0_var(--r1-on-panel)]"
    >
      <span className="uppercase text-[color:var(--ticker-status-on-panel)] group-aria-pressed:text-text">{label}</span>{" "}
      <span className="tabular-nums text-[color:var(--ticker-status-on-panel)] group-aria-pressed:text-text">{count}</span>
    </FocusButton>
  );
}

export function TickerBar({ items }: Props) {
  const playhead = usePlayhead((s) => s.playhead);
  const isPlaying = usePlayhead((s) => s.isPlaying);
  const navigate = useNavigation((s) => s.navigate);
  const ink = useStoryInk();
  const clock = useMoment();
  const { decisions } = useShownDecisions();
  const nodes = useSchema((s) => s.nodes);
  const decisionLabel = nodes.find((n) => n.decision)?.label ?? "";
  const open = useMatches((s) => s.active);
  const openedAt = useMatches((s) => s.openedAt);
  const openSet = useMatchSet();
  // A tag's list shows its records and is not walked, so the strip keeps its own counts.
  const matches = open?.mode === "tag" ? null : openSet;
  const walked = useWalkPath();
  const path = open ? null : walked;
  const pickedPath = usePickedPath();
  const lookup = useCaseLookup();
  const selected = useSelection((s) => s.selected);
  const under = open ?? pickedPath?.id ?? null;
  const pressed = useStripCount();
  const pick = (list: StripList) => pressed.pick(list, under);
  const list = litList(pressed, under);
  // What was pressed under something that is closed since is forgotten, so the next opening lights its own count again.
  const stale = pressed.under !== null && pressed.under !== under;
  useEffect(() => {
    if (stale) useStripCount.getState().pick("events", null);
  }, [stale]);
  // A list that is not there cannot be walked: with its decisions or its path gone, the arrows walk
  // the first one, which is the matches while there are any.
  const walking =
    (list === "decisions" && decisions.length > 0) || (list === "stops" && path !== null) ? list : matches ? "matches" : "events";

  // Parse each item's ISO ts once and sort chronologically; the playhead
  // comparison below needs Unix ms either way.
  const sorted = useMemo(
    () =>
      items
        .map((item) => ({ item, ms: Date.parse(item.ts) }))
        .sort((a, b) => a.ms - b.ms),
    [items],
  );

  const currentIndex = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].ms <= playhead) idx = i;
      else break;
    }
    return idx;
  }, [sorted, playhead]);

  // With another list lit, or a path picked, the strip stays where no event has been reached (a solo can do that).
  if (walking === "events" && !pickedPath && (sorted.length === 0 || currentIndex < 0)) return null;

  // The stop the path stands at, as its place in the path, or -1: the selected stop while the clock stands on
  // it, else the last in the path's own order that has happened, which also holds where a path goes back in time.
  const stops = path?.stops.map(lookup) ?? [];
  const happened = (i: number) => {
    const time = stops[i]?.time;
    return time != null && time <= playhead;
  };
  const link = linkFromSelected(selected);
  const chosen = path?.stops.findIndex((r, i) => link !== null && recordKey(r) === recordKey(link) && stops[i]?.time === playhead) ?? -1;
  const stopIndex = chosen >= 0 ? chosen : stops.findLastIndex((_, i) => happened(i));

  const matchIndex = matches ? matchAt(matches, link && recordKey(link), playhead, openedAt) : -1;

  /** A record of the case turns the globe to it at the zoom it has. A row of another card is not in the
   *  case, so it opens as a press on its row in the list does. */
  function goToRow(row: MatchRow) {
    const info = lookup(row.record);
    if (info) goToStop(info);
    else navigate(row.match);
  }

  /** A record's own event line, built from the record itself. */
  const itemOf = (match: EntityMatch): TickerItem | undefined => {
    const { kind, fields } = selectedToEntity(match);
    // A record without a time, such as a key or an organisation, is no item of the stream, so its node
    // is given a stand-in time field; the line then shows no time.
    return buildTickerStream({ [kind]: [fields] }, nodes.map((n) => ({ ...n, timestamp: n.timestamp ?? "id" })))[0];
  };

  // The line: the match's or the stop's own while that list is lit and one has been reached, else the events'.
  const stop = walking === "stops" ? stops[stopIndex] : undefined;
  let current: { item: TickerItem; ms: number } | undefined = sorted[currentIndex];
  /** Set when the line is a match's or a stop's, so a press on the line goes where the line speaks of. */
  let lineGo: (() => void) | undefined;
  if (walking === "matches") {
    const row = matches!.rows[matchIndex];
    const item = row && itemOf(row.match);
    // Before the first match there is no record to speak of.
    current = item && { item, ms: row.time };
    lineGo = row && (() => goToRow(row));
  } else if (stop && stop.time !== null) {
    const item = itemOf(stop.match);
    if (item) {
      current = { item, ms: stop.time };
      lineGo = () => goToStop(stop);
    }
  }

  // The row's colour, which its label is written in and which it is tinted with under the pointer. index.css sets it
  // for the kinds it knows; a story's own kind brings its colour for the live scheme, else the one its manifest declares.
  const kindInk = current ? ink.get(current.item.node.kind) : undefined;
  // A decision has the colour of its answer.
  const answer = current?.item.node.decision?.status;
  const kindStyle = {
    "--kind-fallback": kindInk?.mark ?? current?.item.node.palette,
    "--kind-label": answer ? TONE_STYLE[toneOf(current!.item.raw[answer])].text : kindInk?.text,
    "--tint": "var(--kind-label, var(--kind-token, var(--kind-fallback)))",
  } as CSSProperties;

  // Bridge: pair item.kind with item.raw to rehydrate the EntityMatch.
  // The stream layer passes raw rows through intact, so the cast
  // resolves to the same concrete object App fetched.
  function navigateItem(item: TickerItem) {
    const raw = item.raw;
    if (item.kind === "auth") navigate({ kind: "auth", tx: raw as never });
    else if (item.kind === "fraud") navigate({ kind: "fraud", tx: raw as never });
    else if (item.kind === "login") navigate({ kind: "login", login: raw as never });
    else if (item.kind === "place") navigate({ kind: "place", place: raw as never });
    else if (item.kind === "account_event")
      navigate({ kind: "account_event", event: raw as never });
    else if (item.kind === "transfer")
      navigate({ kind: "transfer", transfer: raw as never });
    else {
      // A record of a story's own kind navigates to the loaded entity of that kind and id; a press on a record that is not loaded does nothing.
      const entity = usePivotData.getState().entities.find((e) => e.kind === item.kind && e.id === item.id);
      if (entity) navigate({ kind: "entity", entity });
    }
  }

  /** The last decision made at or before `ms`, or -1: of two at one moment the later, which the line shows. */
  function lastDecisionBy(ms: number) {
    let idx = -1;
    for (let i = 0; i < decisions.length && decisions[i].at <= ms; i++) idx = i;
    return idx;
  }
  const decisionIndex = lastDecisionBy(playhead);

  // A step (press false) selects the decision's record and turns the globe to the decision's place. A
  // press on the line (press true) is the press that record gets anywhere else.
  function land(to: number, press: boolean) {
    const d = decisions[to];
    if (!d) return;
    const match = landingOf(d, useSchema.getState().nodes, usePivotData.getState());
    if (match) navigate(match, { pan: press });
    else usePlayhead.getState().pause();
    if (!press && d.entity.coords) useNavigation.getState().panTo(d.entity.coords);
    // Last: navigate() sets the clock to the record, which is older than its decision.
    usePlayhead.getState().setPlayhead(d.at);
  }

  /** What an arrow does in the list that is walked, or null where that list ends. */
  function stepOf(to: -1 | 1): (() => void) | null {
    if (walking === "matches") {
      const i = stepIndex(matches!, matchIndex, to);
      return i === null ? null : () => goToRow(matches!.rows[i]);
    }
    if (walking === "stops") {
      // The next stop that way which is in the data and has a time.
      for (let i = stopIndex + to; i >= 0 && i < stops.length; i += to) {
        const info = stops[i];
        if (info && info.time !== null) return () => goToStop(info);
      }
      return null;
    }
    if (walking === "decisions") {
      const near = decisions[to < 0 ? decisionIndex : decisionIndex + 1];
      const i = near ? lastDecisionBy(to < 0 ? near.at - 1 : near.at) : -1;
      return i < 0 ? null : () => land(i, false);
    }
    // Spec § 3: arrow buttons step the playhead. navigate() seeks the
    // playhead to the entity timestamp itself (refactor 2026-05-28),
    // so every snap-to-node surface gets temporal sync for free.
    const next = sorted[currentIndex + to];
    return next ? () => navigateItem(next.item) : null;
  }

  const eventCount = countOf(currentIndex + 1, sorted.length);
  // The open list's rows are matches, or the events of a rule.
  const noun = matches?.noun ?? "matches";

  const stepper = (to: -1 | 1) => {
    const word = to < 0 ? "Previous" : "Next";
    const one = singular(walking === "matches" ? noun : walking);
    const Icon = to < 0 ? ChevronLeft : ChevronRight;
    const step = stepOf(to);
    return (
      <FocusButton
        variant="icon"
        aria-label={`${word} ${one}`}
        {...tip([`${word} ${one}`])}
        // Not `disabled`, which would take the focus off a button that is pressed until the list ends.
        aria-disabled={step === null || undefined}
        onClick={step ?? undefined}
        className={`w-9 text-muted ${step ? "hover:bg-accent/10 hover:text-accent" : "cursor-default"} ${to < 0 ? "border-r" : "border-l"} border-panel-border font-mono text-sm`}
      >
        <Icon size={18} aria-hidden="true" className={step ? undefined : "opacity-40"} />
      </FocusButton>
    );
  };

  /** One width for both words, so the line keeps its width and its height: six letters, six times the tracking of tracking-widest, the padding and the border. */
  const status = (
    <span className="now-label self-stretch w-[calc(6ch_+_1.08em_+_1.5rem_+_1px)] px-3 font-mono text-[9px] uppercase tracking-widest border-r border-panel-border flex items-center">
      {isPlaying ? "NOW" : "PAUSED"}
    </span>
  );

  const words = current ? lineWords(current.item) : null;
  const line = walking === "decisions" ? (
    <DecisionLine decisions={decisions} index={decisionIndex} onPress={() => land(decisionIndex, true)} />
  ) : !current || !words ? (
    // No stop and no event yet: the space stays, so the counts and the arrows do not move.
    <div className="flex-1 min-w-0" />
  ) : (
    <div
      data-testid="ticker-event"
      onClick={() => (lineGo ? lineGo() : navigateItem(current.item))}
      data-tint
      style={kindStyle}
      className={`event kind-${current.item.kind} flex-1 min-w-0 flex items-center gap-3 px-4 cursor-pointer overflow-hidden hover:bg-accent/5`}
    >
      <span
        className="ticker-kind-label font-mono text-[10px] uppercase tracking-widest flex-shrink-0"
      >
        {current.item.node.label}
      </span>
      {current.ms !== 0 && (
        <span className="font-mono text-[9px] text-[color:var(--ticker-status-on-panel)] tracking-widest flex-shrink-0">
          {clock(current.ms)}
        </span>
      )}
      <span className="font-mono text-[11px] text-text min-w-0 truncate">
        <MoneyText text={words.primary} row={current.item.raw} />
      </span>
      <span className="font-mono text-[9px] text-muted tracking-widest flex-1 min-w-0 truncate">
        {words.secondary}
      </span>
    </div>
  );

  const counts =
    decisions.length > 0 || path || matches ? (
      <div role="group" aria-label="What the arrows step through" className="flex flex-shrink-0">
        {matches ? (
          <Count
            id="count-matches"
            label={titleLabel(singular(noun))}
            count={countOf(matchIndex + 1, matches.rows.length)}
            lit={walking === "matches"}
            words={stepsWords(noun)}
            onPick={() => pick("events")}
          />
        ) : (
          <Count id="count-events" label="Event" count={eventCount} lit={walking === "events"} words={stepsWords("events")} onPick={() => pick("events")} />
        )}
        {decisions.length > 0 && (
          <Count
            id="count-decisions"
            label={decisionLabel}
            count={countOf(decisionIndex + 1, decisions.length)}
            lit={walking === "decisions"}
            words={stepsWords("decisions")}
            onPick={() => pick("decisions")}
          />
        )}
        {path && (
          <Count id="count-stops" label="Stop" count={countOf(stopIndex + 1, stops.length)} lit={walking === "stops"} words={stepsWords("stops")} onPick={() => pick("stops")} />
        )}
      </div>
    ) : (
      <span className="flex-shrink-0 whitespace-nowrap px-2 text-[10px] font-semibold tabular-nums text-text">Event {eventCount}</span>
    );

  return (
    <Panel
      material="instrument"
      className={`ticker z-10 flex items-stretch ${walking === "decisions" ? "min-h-9" : "h-9"} rounded-none${!isPlaying ? " paused" : ""}`}
    >
      {stepper(-1)}
      {counts}
      {stepper(1)}
      {line}
      {status}
    </Panel>
  );
}
