import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePlayhead } from "../store/playhead";
import { useSelection } from "../store/selection";
import { usePivotData } from "../store/pivot-data";
import { useShowInputs, useYourMarks } from "../store/marks";
import { useNotesStore } from "../store/notes";
import { drawRecordOf, isShown } from "../lib/marks/draw";
import { useSoloIds } from "../hooks/useSoloIds";
import { FieldMatchBadge } from "./match/FieldMatchBadge";
import type { MatchableField } from "../lib/matches";
import { tip } from "./ui/Tip";
import { NarrativeColumns, type ListPlace } from "./NarrativeColumns";
import { entityOf, recordOf, type NarrativeRow as Row } from "./narrative-row";
import { openTagMenuFrom } from "../store/tag-menu";
import { canonicalKind } from "../lib/marks/types";
import { blocksOf } from "../lib/trail";
import { ADD_ROW } from "../lib/tooltip-words/notes";
import { YOURS_WORDS } from "../lib/tooltip-words/yours";
import { addNote, placeNoteWindow } from "./notes/open-note";
import type { RecordLookup } from "./notes/record-lookup";
import { usePickedPath, useShownPath } from "./paths/path-session";
import { useStopFacts } from "./paths/stop-facts";
import { FocusButton } from "./ui";
import { YoursList } from "./yours/YoursList";
import { useLeftList, type Side } from "../store/left-list";
import { useMatches } from "../store/matches";
import { useMatchSet } from "../store/match-set";
import { MatchList } from "./match/MatchList";
import { PathsSide } from "./paths/PathsSide";
import { NewPathButton } from "./paths/NewPathButton";

/** Stable empty result so downstream memos don't churn on empty frames. */
const EMPTY_ROWS: Row[] = [];

/** How many events the list shows at first, and how many more each press of "Show more" brings. */
const PAGE = 8;

/** The values of a row that carry a count. */
const countedOf = (e: Row): [MatchableField, string][] =>
  e.kind === "login" ? [["device_fp", e.l.device_fp]]
  : e.kind === "auth" || e.kind === "fraud" ? [["mcc", e.t.mcc], ["merchant_country", e.t.merchant_country]]
  : [];

/** The middle side's name and what it says on hover. */
const PATHS_SIDE = ["Paths", "The paths of the data and your own. Press to show them."] as const;

/** One of the buttons of the panel's head, in the form of the strip's pair of counts. Its side padding is small so
 *  that the three names stand on one line with the fold button; the sheet sets its own. */
function SideButton({ side, lit, words, onPick, children }: {
  side: Side; lit: boolean; words: readonly string[]; onPick: (side: Side) => void; children: ReactNode;
}) {
  return (
    <FocusButton
      data-side={side}
      aria-pressed={lit}
      onClick={() => onPick(side)}
      {...tip(words)}
      className="group px-1 py-0.5 whitespace-nowrap hover:bg-accent/5 aria-pressed:shadow-[inset_0_-2px_0_0_var(--r1-on-panel)]"
    >
      {children}
    </FocusButton>
  );
}

/** Docked collapsible left rail - the chronological spine. Last 8 events at
 *  or before the playhead, earlier ones on request, of the row shown alone while one is; row click pauses + selects; a row's ×N counts
 *  open Matches, as the Inspector's do. Beside it the paths and
 *  the investigator's own list; an open Matches stands in the place of all three and of the head line, so the
 *  list cannot be folded then. What closes gives the focus back.
 *  The panel stands in every story. Data from usePivotData and
 *  the marks and notes stores, time from usePlayhead (playhead-as-truth);
 *  `lookup` holds the places too. */
export function NarrativeLog({ lookup }: { lookup: RecordLookup }) {
  const playhead = usePlayhead((s) => s.playhead);
  const minTime = usePlayhead((s) => s.minTime);
  const maxTime = usePlayhead((s) => s.maxTime);
  const pause = usePlayhead((s) => s.pause);
  const selectTransaction = useSelection((s) => s.selectTransaction);
  const selectLogin = useSelection((s) => s.selectLogin);
  const selectAccountEvent = useSelection((s) => s.selectAccountEvent);
  const selectTransfer = useSelection((s) => s.selectTransfer);
  const selectedId = useSelection(({ selected: s }) =>
    !s ? null : "tx" in s ? s.tx.id : "login" in s ? s.login.id : "event" in s ? s.event.id : "transfer" in s ? s.transfer.id : null,
  );
  const transactions = usePivotData((s) => s.transactions);
  const logins = usePivotData((s) => s.logins);
  const accountEvents = usePivotData((s) => s.accountEvents);
  const transfers = usePivotData((s) => s.transfers);
  // A row of the bar shown alone narrows this list as it does the globe; Matches keeps the whole case.
  const solo = useSoloIds();
  // The Layers switches act on the rows (the one function, lib/marks/draw); the counts below stay whole.
  const show = useShowInputs();
  const folded = useLeftList((s) => s.folded);
  const setFolded = useLeftList((s) => s.setFolded);
  const chosen = useLeftList((s) => s.side);
  const setSide = useLeftList((s) => s.setSide);
  const opened = useMatches((s) => s.active);
  // A rule that no decision of the story has opens nothing, and the sides stay.
  const matching = useMatchSet() !== null;
  const collapsed = folded && !matching;
  const [shown, setShown] = useState(PAGE);

  // HOT PATH: usePlaybackDriver writes playhead every rAF frame, so this
  // component re-renders at ~60fps during playback. Sort the merged rows
  // ONCE per dataset change; per frame only a binary search runs, and
  // `recent` keeps a STABLE reference while the visible ids are unchanged
  // (at 43k-row population scale the old
  // filter+sort-per-frame shape real jank).
  const sorted: Row[] = useMemo(() => {
    const all: Row[] = [
      ...transactions.map<Row>((t) => ({
        kind: t.is_fraud ? "fraud" : "auth", t, ts: Date.parse(t.timestamp),
      })),
      ...logins.map<Row>((l) => ({ kind: "login", l, ts: Date.parse(l.timestamp) })),
      ...accountEvents.map<Row>((event) => ({ kind: "account_event", event, ts: Date.parse(event.timestamp) })),
      ...transfers.map<Row>((transfer) => ({ kind: "transfer", transfer, ts: Date.parse(transfer.timestamp) })),
    ].filter((r) => (solo === null || solo.has(recordOf(r).id)) && isShown(drawRecordOf(entityOf(r)), show));
    return all.sort((a, b) => a.ts - b.ts);
  }, [transactions, logins, accountEvents, transfers, solo, show]);

  const visibleIndex = (() => {
    if (maxTime <= minTime || sorted.length === 0) return -1;
    // Rightmost row with ts <= playhead.
    let lo = 0, hi = sorted.length - 1, idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid].ts <= playhead) { idx = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return idx;
  })();

  const recent: Row[] = useMemo(
    () => visibleIndex < 0
      ? EMPTY_ROWS
      : sorted.slice(Math.max(0, visibleIndex + 1 - shown), visibleIndex + 1).reverse(),
    [sorted, visibleIndex, shown],
  );

  // His list. A note without a record is a block of its own, so that each can be opened.
  const path = useShownPath();
  const marks = useYourMarks(lookup);
  const notes = useNotesStore((s) => s.notes);
  const notesReady = useNotesStore((s) => s.scenario !== null);
  const facts = useStopFacts();
  const blocks = useMemo(
    () => blocksOf(path, marks, notes, lookup, facts).flatMap((b) => (b.stop !== null ? [b] : b.notes.map((n) => ({ ...b, key: `note:${n.id}`, notes: [n] })))),
    [path, marks, notes, lookup, facts],
  );
  // Whether the story has events of this list at all, not whether one has happened yet: the sides stand still in play.
  const hasHistory = transactions.length + logins.length + accountEvents.length + transfers.length > 0;
  const side: Side = chosen === "yours" || chosen === "paths" ? chosen : hasHistory ? "story" : "paths";

  const pickedPath = usePickedPath() !== null;
  // In a low window there is no room over the bar, and an open list must still be seen.
  const kept = matching || (side === "paths" && pickedPath);

  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // A count of the list goes with the list when it opens Matches. Its place among the counts stays, or -1, and so does
  // the list's own place, so that closing brings both back.
  const countsIn = () => [...(panel.current?.querySelectorAll<HTMLElement>("[data-counts] button") ?? [])];
  const counted = useRef(-1);
  const stood = useRef<ListPlace | null>(null);
  const was = useRef(false);
  // The cross goes with the list it closes. A press elsewhere that closes the list leaves the focus where it is.
  const crossed = useRef(false);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    // Null when what had the focus has left the page.
    const held = focused instanceof HTMLElement && focused !== document.body && focused.isConnected ? focused : null;
    if (matching) {
      // The button that opened it. A press inside the list keeps the one from before.
      if (held && !held.closest("[data-match-list]")) {
        opener.current = held;
        counted.current = -1;
      } else if (!held && (was.current || counted.current >= 0)) panel.current?.querySelector<HTMLElement>("[data-match-list] [data-close]")?.focus();
    } else if (crossed.current && !held) {
      const back = countsIn()[counted.current] ?? (opener.current?.isConnected
        ? opener.current
        // Two searches: one list of selectors gives the first on the page, and the side button stands above the rows.
        : (panel.current?.querySelector<HTMLElement>('[role="button"][tabindex="0"], [data-head][tabindex="0"]') ??
          panel.current?.querySelector<HTMLElement>('[data-sides] [aria-pressed="true"]')));
      back?.focus({ preventScroll: true });
    }
    if (!matching) counted.current = -1;
    was.current = matching;
    crossed.current = false;
  }, [opened, matching]);

  const onRow = (e: Row) => {
    pause();
    if (e.kind === "login") selectLogin(e.l);
    else if (e.kind === "account_event") selectAccountEvent(e.event);
    else if (e.kind === "transfer") selectTransfer(e.transfer);
    else selectTransaction(e.t);
  };
  const onMenu = (ev: MouseEvent<HTMLElement>, e: Row) =>
    openTagMenuFrom(ev, [{ kind: canonicalKind(e.kind), id: recordOf(e).id }], "row");
  const badgesOf = (e: Row) => countedOf(e).map(([field, value]) => <FieldMatchBadge key={field} field={field} value={value} />);

  return (
    <aside
      ref={panel}
      onClickCapture={(ev) => {
        const button = (ev.target as Element).closest<HTMLElement>("button")!;
        if (matching) crossed.current = button?.matches("[data-close]") ?? false;
        else counted.current = countsIn().indexOf(button);
      }}
      // A row's hover text sits beside the list, so it covers no other row.
      data-tip-beside="right"
      // The sheets read this: the fold itself, and where the drawing strip begins.
      data-list={collapsed ? "folded" : "open"}
      className={`chrome-zoom absolute top-3 left-3 z-20 mt-[68px] flex flex-col max-h-[min(calc(var(--vh-c)_*_0.6),calc(var(--vh-c)_-_var(--bottom-stack-c)_-_87px))] overflow-hidden rounded-[14px] w-[288px] ${kept ? "min-h-[120px]" : ""}`}
      style={{
        // Compositor-only fold (spec §5 binding budget): the shell keeps a
        // FIXED 288px width and collapses via clip-path to its left 44px
        // control strip - width/height are never animated. Same technique
        // family as WindowFrame's collapse-to-bar.
        clipPath: collapsed
          ? "inset(0 244px 0 0 round 14px)"
          : "inset(0 0 0 0 round 14px)",
        transition: "clip-path var(--dur-normal) var(--ease-out-expo)",
      }}
    >
      {/* Where the sides and New path do not fit on one line, New path takes a line of its own under them. */}
      {!matching && (
      <div data-list-head className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 border-b border-[color:var(--hairline,#2C343F)]">
        <button
          type="button"
          onClick={() => setFolded(!collapsed)}
          className="w-5 h-5 rounded flex items-center justify-center font-mono text-[11px] text-[color:var(--text-faint)] bg-[rgb(var(--panel-floor)/0.7)] hover:text-[color:var(--text-muted)]"
          aria-label={collapsed ? YOURS_WORDS.open : YOURS_WORDS.fold}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
        </button>
        {!collapsed && (
          <div role="group" aria-label="Which list is shown" data-sides className="flex gap-1">
            {hasHistory && (
              <SideButton side="story" lit={side === "story"} words={YOURS_WORDS.historyTip} onPick={setSide}>
                <span className="font-mono text-[9px] uppercase tracking-[0.22em]">
                  {YOURS_WORDS.history}
                </span>
              </SideButton>
            )}
            <SideButton side="paths" lit={side === "paths"} words={PATHS_SIDE} onPick={setSide}>
              <span className="font-mono text-[9px] uppercase tracking-[0.22em]">
                {PATHS_SIDE[0]}
              </span>
            </SideButton>
            <SideButton side="yours" lit={side === "yours"} words={YOURS_WORDS.yoursTip} onPick={setSide}>
              <span className="font-mono text-[9px] uppercase tracking-[0.22em]">
                {YOURS_WORDS.yours}
              </span>
            </SideButton>
          </div>
        )}
        {!collapsed && side === "paths" && (
          <div className="ml-auto flex">
            <NewPathButton />
          </div>
        )}
      </div>
      )}
      {matching && <MatchList />}
      {!collapsed && !matching && side === "paths" && <PathsSide />}
      {!collapsed && !matching && side === "yours" && (blocks.length > 0 ? (
        <YoursList path={path} blocks={blocks} lookup={lookup} />
      ) : (
        <button
          type="button"
          data-first-note
          disabled={!notesReady}
          aria-label={ADD_ROW.name}
          {...tip([ADD_ROW.name])}
          // This button goes when the list has its first note, so the focus comes back to the side's own.
          onClick={() => addNote(placeNoteWindow(panel.current!.getBoundingClientRect(), "right"), panel.current!.querySelector<HTMLElement>('[data-side="yours"]'))}
          className="mx-3 mb-3 mt-1 self-start rounded font-mono text-[10px] text-text disabled:opacity-40"
        >
          {ADD_ROW.visible}
        </button>
      ))}
      {!collapsed && !matching && side === "story" && (
        <NarrativeColumns
          rows={recent}
          playhead={playhead}
          selectedId={selectedId}
          badgesOf={badgesOf}
          stood={stood}
          onRow={onRow}
          onMenu={onMenu}
        />
      )}
      {!collapsed && !matching && side === "story" && visibleIndex + 1 > shown && (
        // Under the list and outside its scroll, so that it is in sight however long the rows are.
        // The panel clips what stands outside it, so the focus ring is drawn inside the button.
        <FocusButton
          onClick={(ev) => {
            const button = ev.currentTarget;
            const list = button.previousElementSibling as HTMLElement;
            const at = recent.length;
            const from = list.scrollTop;
            setShown((n) => n + PAGE);
            // A full list takes the earlier rows in under its fold. It is moved until the first of them is in sight,
            // but never by more than its own height, so that no row is passed unseen. The last press takes the button
            // away with the focus on it: the focus goes to that first row, which must then be in sight.
            requestAnimationFrame(() => {
              const row = list.querySelectorAll<HTMLElement>('[role="button"][tabindex="0"]')[at];
              row?.scrollIntoView?.({ block: "nearest" });
              if (button.isConnected) list.scrollTop = Math.min(list.scrollTop, from + list.clientHeight);
              else row?.focus({ preventScroll: true });
            });
          }}
          {...tip(["Show earlier events"])}
          className="shrink-0 border-t border-[color:var(--hairline,#2C343F)] py-1.5 font-mono text-[10px] text-[color:var(--r1-on-panel)] hover:bg-accent/5 focus-visible:![outline-offset:-2px]"
        >
          Show more
        </FocusButton>
      )}
    </aside>
  );
}
