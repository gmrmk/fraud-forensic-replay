/**
 * An open Matches, standing in the left list in the place of its sides: the matches of one value, the events a rule
 * read, or the records a tag on the globe counts, newest first. The set comes from useMatchSet, so the list, the
 * strip and the globe hold the same rows.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { currentIndex, MATCH_PAGE, singular, widen, windowRound, windowWith, type MatchSet, type RowNoun, type RowWindow } from "../../lib/match-set";
import { paletteForKind } from "../../lib/entity-palette";
import { canonicalKind, recordKey } from "../../lib/marks/types";
import { echoSelection } from "../../lib/selection-echo";
import { plainCase, sentenceValue, titleLabel, withoutPart } from "../../lib/plain-case";
import { toneOf } from "../../lib/verdicts";
import { useDecisionData } from "../../store/decision-data";
import { useStoryInk } from "../../store/kind-ink";
import { useMatchSet } from "../../store/match-set";
import { useMatches, type ActiveMatch } from "../../store/matches";
import { useNavigation } from "../../store/navigation";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { openTagMenuFrom } from "../../store/tag-menu";
import { cardWords } from "../../types";
import { DecisionPill } from "../DecisionPill";
import { NarrativeColumns } from "../NarrativeColumns";
import { entityOf, idOf, kindOf, rowsOf, type EventRow } from "../narrative-row";
import { linkFromSelected } from "../notes/record-lookup";
import { tip } from "../ui/Tip";
import { TONE_STYLE } from "../verdict/tone-style";
import { AttributeTitle, MatchHead, TagTitle, attributeWords } from "./MatchHead";
import { RuleHead } from "./RuleHead";
import { tagWords } from "./tag-words";
import { useTerminalRows, type TerminalRowsStatus } from "./terminal-rows";

/** A match's row, with the record key the set knows it by. */
type MatchEvent = EventRow & { key: string };

/** Houston's offset is whole hours, so the hour the clock is in gives its day. */
const HOUR = 3_600_000;

const ALL_CARDS: Record<TerminalRowsStatus, string> = {
  ok: "all cards",
  loading: "loading all cards",
  error: "all cards unavailable",
};

/** What a row says under its name, without the open value, which the head says. */
function detailOf(e: MatchEvent, showCard: boolean, open: string): string[] {
  const parts =
    e.kind === "auth" || e.kind === "fraud"
      ? [showCard ? cardWords(e.t, "card ") : "", e.t.risk_score > 0 ? String(e.t.risk_score) : "", sentenceValue(e.t.auth_source ?? ""), e.t.acquirer]
      : e.kind === "login"
        ? [sentenceValue(e.l.outcome)]
        : e.kind === "entity"
          ? [withoutPart(e.entity.displayMetadata.secondaryLabel, open)]
          : [];
  return parts.filter((p): p is string => Boolean(p) && p !== open);
}

/** Show a whole row, by the least movement of the list. */
function reveal(box: HTMLElement | null, row: HTMLElement | null | undefined): void {
  if (!box || !row) return;
  const top = row.offsetTop;
  const bottom = top + row.offsetHeight;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = Math.min(top, bottom - box.clientHeight);
}

const rowsIn = (box: HTMLElement): HTMLElement[] => [...box.querySelectorAll<HTMLElement>('[role="button"][tabindex]')];

function MoreButton({ n, side, noun, onPress }: { n: number; side: "later" | "earlier"; noun: RowNoun; onPress: (button: HTMLButtonElement) => void }) {
  return (
    <button
      type="button"
      onClick={(e) => onPress(e.currentTarget)}
      {...tip([`Show ${side} ${noun}`])}
      className="block w-full py-1.5 font-mono text-[10px] text-[color:var(--r1-on-panel)] hover:bg-accent/5 focus-visible:![outline-offset:-2px]"
    >
      Show {n.toLocaleString("en-US")} {side}
    </button>
  );
}

function OpenList({ active, set }: { active: ActiveMatch; set: MatchSet }) {
  const ink = useStoryInk();
  const data = usePivotData();
  const decision = useDecisionData((s) => (active.mode === "rule" ? s.all.find((d) => d.id === active.decisionId) : undefined));
  const terminal = useTerminalRows((s) => (active.mode === "field" && active.field === "terminal_id" ? s.status[active.value] : undefined));
  const navigate = useNavigation((s) => s.navigate);
  const nodeFor = useSchema((s) => s.nodeFor);
  const nodes = useSchema((s) => s.nodes);
  const openedAt = useMatches((s) => s.openedAt);
  const rules = useDecisionData((s) => s.all);
  const selectedKey = useSelection((s) => {
    const link = linkFromSelected(s.selected);
    return link === null ? null : recordKey({ kind: canonicalKind(link.kind), id: link.id });
  });
  // Numbers that change only when the clock passes a row, so the list is not drawn again at every frame of play.
  // The row of a tag's list that is marked is the one the Inspector shows, whatever the clock says.
  const at = usePlayhead((s) => (active.mode === "tag" ? set.rows.findIndex((r) => r.key === selectedKey) : currentIndex(set, selectedKey, s.playhead, openedAt)));
  const passed = usePlayhead((s) => set.rows.findLastIndex((r) => r.time <= s.playhead));
  const hour = usePlayhead((s) => Math.floor(s.playhead / HOUR) * HOUR);
  const attribute = active.mode === "field" ? attributeWords(active.field, active.value, set) : null;
  const tag = useMemo(() => (active.mode === "tag" ? tagWords(set, nodes, rules, data) : null), [active.mode, set, nodes, rules, data]);

  // The stretch of a long set that is drawn: round the current row at first, then grown by the buttons and by steps.
  const count = set.rows.length;
  const [held, setHeld] = useState<{ set: MatchSet; w: RowWindow }>(() => ({ set, w: windowRound(count, Math.max(at, 0)) }));
  const w = held.set !== set ? windowRound(count, Math.max(at, 0)) : at < 0 ? held.w : windowWith(held.w, count, at);
  if (held.set !== set || held.w !== w) setHeld({ set, w });

  const shown = set.rows.slice(w.from, w.to).reverse();
  const events: MatchEvent[] = shown.flatMap((row) => rowsOf(row.match).map((e) => ({ ...e, key: row.key })));
  const current = at < 0 ? undefined : events.find((e) => e.key === set.rows[at].key);
  const later = new Set(set.rows.slice(passed + 1).map((r) => r.key));
  const [stop, setStop] = useState<string | null>(null);
  const tabbed = [stop, current?.key].find((k) => events.some((e) => e.key === k)) ?? events[0]?.key;
  const showCard = new Set(set.rows.flatMap(({ match: m }) => (m.kind === "auth" || m.kind === "fraud" ? [m.tx.card_id] : []))).size > 1;

  const box = useRef<HTMLDivElement>(null);
  const marked = () => box.current?.querySelector<HTMLElement>('[aria-current="true"]');
  const seen = useRef({ to: w.to, height: 0, at });
  /** The row that takes the focus when the button pressed for it goes. */
  const next = useRef<number | null>(null);

  // A value opens on its current row, in the middle. A rule opens on its own words, at the top, and so does a tag.
  useLayoutEffect(() => {
    const s = box.current;
    const row = marked();
    if (s && row && active.mode === "field") s.scrollTop = row.offsetTop - (s.clientHeight - row.offsetHeight) / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- at the opening, and when the set is another one
  }, [set]);

  useLayoutEffect(() => {
    const s = box.current;
    if (!s) return;
    // Rows added above push the ones in sight down, so the list moves by the height it gained.
    if (w.to > seen.current.to) s.scrollTop += s.scrollHeight - seen.current.height;
    if (at !== seen.current.at) reveal(s, marked());
    if (next.current !== null) {
      const row = rowsIn(s)[next.current];
      next.current = null;
      row?.focus({ preventScroll: true });
      reveal(s, row);
    }
    seen.current = { to: w.to, height: s.scrollHeight, at };
  });

  const more = (side: "later" | "earlier", button: HTMLButtonElement) => {
    const wider = widen(w, count, side);
    const gone = side === "later" ? wider.to === count : wider.from === 0;
    if (gone && document.activeElement === button) next.current = side === "later" ? wider.to - w.to - 1 : w.to - w.from;
    if (box.current) seen.current.height = box.current.scrollHeight;
    setHeld({ set, w: wider });
  };

  const onRow = (e: EventRow) => (tag ? echoSelection : navigate)(entityOf(e));
  const onMenu = (ev: MouseEvent<HTMLElement>, e: EventRow) => openTagMenuFrom(ev, [{ kind: canonicalKind(kindOf(e)), id: idOf(e) }], "row");
  // A decision's answer is the first word of its name, so it has no second line, and its colour is that answer's.
  const decided = (e: EventRow) => (e.kind === "entity" ? nodeFor(e.entity.kind)?.decision : undefined);
  const inkOf = (e: EventRow) => {
    if (e.kind !== "entity") return undefined;
    const d = decided(e);
    return d ? TONE_STYLE[toneOf(e.entity.fields[d.status])].text : (ink.get(e.entity.kind)?.mark ?? paletteForKind(e.entity.kind).hex);
  };
  const open = active.mode === "field" ? sentenceValue(active.value) : "";
  // The rows of a rule or a tag are its own few, each under its day: they say no more than their name, state and amount.
  const detail = (e: MatchEvent) => (attribute === null || decided(e) ? [] : detailOf(e, showCard, open));
  const rowProps = (e: MatchEvent) => ({
    "data-match-key": e.key,
    "data-later": later.has(e.key) || undefined,
    tabIndex: e.key === tabbed ? 0 : -1,
  });

  const onKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    const rows = rowsIn(ev.currentTarget);
    const i = rows.indexOf(ev.target as HTMLElement);
    const to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: rows.length - 1 }[ev.key];
    if (i < 0 || to === undefined) return;
    ev.preventDefault();
    rows[to]?.focus({ preventScroll: true });
    reveal(box.current, rows[to]);
  };

  const counted = `${count.toLocaleString("en-US")} ${count === 1 ? singular(set.noun) : set.noun}`;
  const name = attribute ? `${attribute.label} ${attribute.value}` : tag ? counted : plainCase(decision?.verdict ?? "");

  return (
    <div role="region" aria-label={name} data-match-list={active.mode} className="flex min-h-0 flex-col">
      <MatchHead name={tag ? "the list" : name}>
        {decision ? (
          <div data-rule-name>
            <DecisionPill decision={decision} />
          </div>
        ) : tag ? (
          <TagTitle title={titleLabel(counted)} shared={tag.shared} />
        ) : (
          <AttributeTitle
            label={attribute!.label}
            value={attribute!.value}
            counts={[
              counted,
              ...(active.mode === "field" && active.kind ? [nodeFor(active.kind)?.label ?? active.kind] : []),
              ...set.holders.map((h) => `${h.n.toLocaleString("en-US")} ${h.noun}`),
              // A terminal that has not been asked for yet is being asked for.
              ...(active.mode === "field" && active.field === "terminal_id" ? [ALL_CARDS[terminal ?? "loading"]] : []),
            ]}
          />
        )}
      </MatchHead>
      <div
        ref={box}
        data-match-rows
        onKeyDown={onKey}
        onFocus={(ev) => {
          const key = ev.target.dataset.matchKey;
          if (key) setStop(key);
        }}
        // The list keeps its own place when rows arrive above (the effect on top), so the browser's must not.
        className="foot-cue relative min-h-0 overflow-y-auto [overflow-anchor:none]"
      >
        {decision ? <RuleHead decision={decision} context={{ ...data, places: [] }} /> : null}
        {w.to < count && <MoreButton n={Math.min(MATCH_PAGE, count - w.to)} side="later" noun={set.noun} onPress={(b) => more("later", b)} />}
        <NarrativeColumns
          rows={events}
          // Far from every row of a rule or a tag, so that each of their days has a heading.
          playhead={attribute === null ? 0 : hour}
          selectedId={current ? idOf(current) : null}
          onRow={onRow}
          onMenu={onMenu}
          rowGoes={tag === null}
          inkOf={inkOf}
          matches={{ props: rowProps, detail, says: (e) => tag?.rows.get(e.key) }}
        />
        {w.from > 0 && <MoreButton n={Math.min(MATCH_PAGE, w.from)} side="earlier" noun={set.noun} onPress={(b) => more("earlier", b)} />}
      </div>
    </div>
  );
}

export const MatchList = memo(function MatchList() {
  const active = useMatches((s) => s.active);
  const set = useMatchSet();
  if (!active || !set) return null;
  // Each opening begins afresh: its own stretch of rows and its own Tab stop.
  const key = active.mode === "rule" ? active.decisionId : active.mode === "tag" ? active.ids.join() : `${active.field}=${active.value}=${active.kind}`;
  return <OpenList key={key} active={active} set={set} />;
});
