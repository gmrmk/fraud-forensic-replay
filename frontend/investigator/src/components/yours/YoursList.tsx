/**
 * The investigator's work as one list: the stops of the path that is shown, in its own order, and at their times the
 * records he marked outside it and the notes without a record. A press on a block goes there, a right press opens the
 * menu on the record, and the selected record's block has one button to write about it.
 *
 * Under an open row of the side Paths the same list shows the stops of that path. The side scrolls there and not the
 * list, and a path longer than one page begins two stops before the one the clock stands on.
 *
 * The panel around it is drawn at every frame of the playback. This list is not: it reads the clock as which of its
 * blocks are later, and is drawn again when that, the blocks, the path or the selection change.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useMoment } from "../../hooks/useMoment";
import { stopTint } from "../../lib/marks/disc";
import type { PathStopView } from "../../lib/marks/select";
import { canonicalKind, recordKey, type CustomPath } from "../../lib/marks/types";
import { MATCH_PAGE, widen, windowWith, type RowWindow } from "../../lib/match-set";
import { colourCss } from "../../lib/notes/colours";
import type { Note } from "../../lib/notes/types";
import { withoutPart } from "../../lib/plain-case";
import type { ScenarioNode } from "../../lib/scenarios";
import { rowValue } from "../../lib/tracks";
import { PATH_WORDS, moreStopsAt } from "../../lib/tooltip-words/paths";
import { YOURS_WORDS, freeName } from "../../lib/tooltip-words/yours";
import { decisionWord, isLater, legWords, type Block, type Stop } from "../../lib/trail";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { openTagMenuFrom } from "../../store/tag-menu";
import { goToStop } from "../../lib/go-to-stop";
import { NoteBody } from "../notes/NoteBody";
import { openSavedNote, writeAbout } from "../notes/open-note";
import { linkFromSelected, type RecordInfo, type RecordLookup } from "../notes/record-lookup";
import { stopWords } from "../paths/path-lookup";
import { rowTint } from "../row-tint";
import { usePathSession } from "../paths/path-session";
import { plateWords } from "../paths/plate-words";
import { useStopFacts } from "../paths/stop-facts";
import { StopDisc } from "../paths/StopDisc";
import { tip } from "../ui/Tip";
import { partsOf, restCuts } from "./rail";
import { YoursHead } from "./YoursHead";

const WORDS =
  "font-mono text-[10px] leading-[14px] text-text whitespace-pre-wrap break-words [&_p]:my-0 [&_ul]:my-0.5 [&_ul]:list-disc [&_ul]:pl-4 " +
  "[&_ol]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_blockquote]:my-0.5 [&_blockquote]:pl-4 [&_blockquote]:text-muted";
/** The decision's word in its own colour. The red takes some of the text's, for the open row's shade. */
const WORD_INK = {
  none: "",
  pass: "text-[color:var(--verdict-pass-on-panel)]",
  fail: "text-[color:color-mix(in_srgb,var(--alarm-on-panel)_70%,var(--text))]",
  wait: "text-[color:var(--verdict-wait-on-panel)]",
};
/** A mark that stands beside the line: a small circle or a square. */
const BESIDE = "absolute left-[calc(var(--yl-x)+4px)] top-[var(--yl-y)] -translate-y-1/2";

/** A piece of the line through the circles: whole up to the playhead, dashed and muted after it. */
function Rail({ later, where }: { later: boolean; where: string }) {
  return (
    <span
      aria-hidden="true"
      data-rail={later ? "later" : "whole"}
      className={`pointer-events-none absolute left-[calc(var(--yl-x)-1px)] ${where} ${later ? "border-l-2 border-dashed border-[color:var(--text-muted)]" : "w-[2px] bg-text"}`}
    />
  );
}

interface Props {
  path: CustomPath | null;
  blocks: readonly Block[];
  lookup: RecordLookup;
  /** It stands under the open row of a path, whose name the row shows. */
  inSide?: boolean;
}

/** A stop's name under its path's own row: its city, where the manifest names the field, and what its headline says
 *  beside the name of that row. */
function stopName({ headline, match: m }: RecordInfo, row: string, nodes: readonly ScenarioNode[]): string {
  const field = m.kind === "entity" ? nodes.find((n) => n.kind === m.entity.kind)?.city : undefined;
  const city = m.kind === "entity" && field ? rowValue(m.entity.fields[field]) : "";
  return [city, withoutPart(headline, row)].filter(Boolean).join(", ") || headline;
}

export const YoursList = memo(function YoursList({ path, blocks, lookup, inSide = false }: Props) {
  const clock = useMoment();
  const nodes = useSchema((s) => s.nodes);
  const facts = useStopFacts();
  // One character for each block, so the list is drawn when the clock passes one and not at every frame.
  const later = usePlayhead((s) => blocks.map((b) => (isLater(b.time, s.playhead) ? "1" : "0")).join(""));
  const selected = useSelection((s) => {
    const link = linkFromSelected(s.selected);
    return link === null ? null : recordKey({ kind: canonicalKind(link.kind), id: link.id });
  });
  const pointed = usePathSession((s) => s.pointed);

  // The stretch of a long path that is drawn: a page from just before the last stop the clock has reached, so that this
  // one stands in sight under the path's row, then grown by the buttons and by the clock. A press on a stop moves the
  // clock to it, so the selected one needs no rule of its own, which would hold the stretch there when the clock moves on.
  const count = blocks.length;
  const at = Math.max(0, later.lastIndexOf("0"));
  const [held, setHeld] = useState<RowWindow>(() => {
    const from = Math.max(0, at - 2);
    return { from, to: Math.min(count, from + MATCH_PAGE) };
  });
  const paged = inSide && count > MATCH_PAGE;
  const w = paged ? windowWith(held, count, at) : { from: 0, to: count };
  if (paged && w !== held) setHeld(w);

  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [focused, setFocused] = useState<string | null>(null);
  /** Whether the list is taller than its room, and whether more lies under its foot. */
  const [room, setRoom] = useState<"all" | "over" | "more">("all");

  const measure = (cut = 0) => {
    const s = scroller.current;
    if (!s) return;
    const over = s.scrollHeight > s.clientHeight + 1;
    const more = over && (cut > 0 || s.scrollTop + s.clientHeight < s.scrollHeight - 1);
    setRoom(more ? "more" : over ? "over" : "all");
  };
  /** At rest the list begins and ends on a whole line. The cut hides and takes no room, so a taller window is seen. */
  const rest = () => {
    const s = scroller.current;
    if (!s || inSide) return;
    s.style.clipPath = "";
    let foot = 0;
    if (s.scrollHeight > s.clientHeight + 1) {
      const box = s.getBoundingClientRect();
      // The text size setting zooms the panel: a length in the style is in the panel's own pixels.
      const px = s.offsetHeight / box.height;
      const cuts = restCuts(partsOf(s), box);
      foot = cuts.foot * px;
      if (cuts.head > 0 || foot > 0) s.style.clipPath = `inset(${cuts.head * px}px 0 ${foot}px 0)`;
    }
    measure(foot);
  };

  useLayoutEffect(rest);
  useEffect(() => {
    const s = scroller.current;
    if (!s || inSide) return;
    // A list at its end is scrolled back when it gets taller: that takes the cut away and is no scroll that ends, so the
    // cut is made again in the frame after it.
    const again = () => {
      rest();
      requestAnimationFrame(rest);
    };
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    watch?.observe(s);
    if (list.current) watch?.observe(list.current);
    s.addEventListener("scrollend", rest);
    return () => {
      watch?.disconnect();
      s.removeEventListener("scrollend", rest);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rest` reads the two refs and a state setter only
  }, []);
  useEffect(() => () => usePathSession.getState().point(null), []);

  /** Scrolls as far as needed to show a block; of one taller than the list, its start. */
  const reveal = (li: HTMLElement) => {
    const s = li.closest<HTMLElement>("[data-paths-side], [data-yours-scroll]");
    if (!s) return;
    const top = li.offsetTop;
    const bottom = top + li.offsetHeight;
    if (top < s.scrollTop) s.scrollTop = top;
    else if (bottom > s.scrollTop + s.clientHeight) s.scrollTop = Math.min(top, bottom - s.clientHeight);
    rest();
  };

  // A record selected on the globe, the Timeline or the strip comes into sight. The list takes no focus.
  const was = useRef(selected);
  useEffect(() => {
    if (was.current === selected) return;
    was.current = selected;
    const li = [...(list.current?.children ?? [])].find((c) => (c as HTMLElement).dataset.block === selected);
    if (li) reveal(li as HTMLElement);
  });

  const stops = blocks.flatMap((b) => (b.stop !== null && b.stop.n !== null ? [b.stop] : []));
  const views: PathStopView[] = stops.map((s) => ({ record: s.record, n: s.n as number, info: s.info, shown: true, onGlobe: false, onTimeline: false }));
  const numbered = (b: Block) => b.stop !== null && b.stop.n !== null;
  const first = blocks.findIndex(numbered);
  const last = blocks.findLastIndex(numbered);

  // The one Tab stop: the block that has the focus, else the selected one, else the first that takes a press.
  const pressable = blocks.slice(w.from, w.to).filter((b) => b.stop === null || b.stop.info !== null).map((b) => b.key);
  const tabbed = [focused, selected].find((k) => k !== null && pressable.includes(k)) ?? pressable[0];

  const onKey = (e: KeyboardEvent<HTMLOListElement>) => {
    const heads = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-head]")];
    const i = heads.indexOf(e.target as HTMLButtonElement);
    const to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: heads.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    const next = heads[to];
    if (!next) return;
    next.focus({ preventScroll: true });
    const li = next.closest("li");
    if (li) reveal(li);
  };

  const more = (side: "earlier" | "later", button: HTMLButtonElement) => {
    const wider = widen(w, count, side);
    const first = list.current?.firstElementChild as HTMLElement;
    const top = first.offsetTop;
    const hadFocus = document.activeElement === button;
    flushSync(() => setHeld(wider));
    // Stops that came in above push the ones in sight down, so the side moves with them.
    const s = first.closest<HTMLElement>("[data-paths-side]");
    if (s) s.scrollTop += first.offsetTop - top;
    // Where the button has gone, the new stop next to its place has the focus.
    const next = side === "later" ? w.to - w.from : w.from - wider.from - 1;
    if (hadFocus && !button.isConnected) list.current?.children[next]?.querySelector<HTMLElement>("[data-head]")?.focus({ preventScroll: true });
  };
  const moreButton = (side: "earlier" | "later", left: number) =>
    left > 0 ? (
      <button
        type="button"
        data-more-stops
        onClick={(e) => more(side, e.currentTarget)}
        {...tip([PATH_WORDS.tips.moreStops])}
        className="block w-full py-1 pl-[38px] text-left font-mono text-[10px] text-muted hover:bg-text/10 focus-visible:![outline-offset:-2px]"
      >
        {moreStopsAt(Math.min(MATCH_PAGE, left), side)}
      </button>
    ) : null;

  /** What a stop says: the words of its circle on the globe, or for a mark outside the path its record and the press. */
  const wordsOf = (stop: Stop) => {
    const view = stop.n === null ? undefined : views[stop.n - 1];
    if (view && path) return plateWords([view], { name: path.name, stops: views }, { nodes, clock, facts });
    const record = stopWords({ record: stop.record, n: 0, info: stop.info, shown: true, onGlobe: false, onTimeline: false }, nodes);
    return { lines: [record, PATH_WORDS.tips.goTo], name: [record, decisionWord(stop)].filter(Boolean).join(". ") };
  };

  const openNote = (note: Note) => openSavedNote(note, lookup);

  return (
    <div data-yours-list className="flex min-h-0 flex-col">
      {path && !inSide ? <YoursHead path={path} /> : null}
      {moreButton("earlier", w.from)}
      <div
        ref={scroller}
        data-yours-scroll={!inSide || undefined}
        className={inSide ? undefined : "relative min-h-0 overflow-y-auto"}
        onScroll={(e) => {
          e.currentTarget.style.clipPath = "";
          measure();
        }}
      >
        <ol
          ref={list}
          onKeyDown={onKey}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
          }}
          className="m-0 list-none p-0 pb-1.5 [--yl-pl:38px] [--yl-x:21px] [--yl-y:12.5px]"
        >
          {blocks.slice(w.from, w.to).map((b, k) => {
            const i = w.from + k;
            const stop = b.stop;
            const late = later[i] === "1";
            const inPath = numbered(b);
            const next = blocks.findIndex((x, j) => j > i && numbered(x));
            const nextLate = next >= 0 && later[next] === "1";
            const on = stop !== null && b.key === selected;
            const word = stop ? decisionWord(stop) : "";
            const time = b.time === null ? "" : clock(b.time);
            const words = stop?.info ? wordsOf(stop) : null;
            const headProps = {
              type: "button" as const,
              "data-head": true,
              tabIndex: b.key === tabbed ? 0 : -1,
              onFocus: (e: FocusEvent<HTMLButtonElement>) => {
                setFocused(b.key);
                // The keyboard can enter at a block that an edge of the list hides. A press of the pointer moves nothing.
                const li = e.currentTarget.closest("li");
                if (li && e.currentTarget.matches(":focus-visible")) reveal(li);
              },
              className: "block w-full rounded text-left font-mono",
            };
            // What a press on the block does, by its head or anywhere else in it. A record that is not found takes none.
            const info = stop?.info;
            const press = stop === null ? () => openNote(b.notes[0]) : info ? () => goToStop(info) : undefined;
            const menu = stop?.info
              ? (e: MouseEvent<HTMLDivElement>) => openTagMenuFrom(e, [stop.record], "row", e.currentTarget.querySelector<HTMLElement>("[data-head]"))
              : undefined;
            const leg = b.leg ? legWords(b.leg) : "";
            return (
              <li key={b.key} data-block={b.key}>
                {/* In a light theme the alarm red and the grey fall under 4.5 to 1, the more on the shade: the text ink is mixed in. */}
                <div
                  data-yours-block
                  data-on={on || undefined}
                  data-pointed={(!on && pointed === b.key) || undefined}
                  {...rowTint(stop ? stopTint(stop) : colourCss(b.notes[0].colour))}
                  onClick={press && ((e) => {
                    // A button does its own work, and words that are being selected are no press.
                    if (!(e.target as Element).closest("button") && !window.getSelection()?.toString()) press();
                  })}
                  className={`${press ? "cursor-pointer " : ""}relative py-[5px] pl-[var(--yl-pl)] pr-3 data-[on]:bg-text/10 data-[pointed]:bg-text/5 [&[data-on]_.text-muted]:text-[color:color-mix(in_srgb,var(--text-muted)_70%,var(--text))]`}
                  onPointerEnter={() => usePathSession.getState().point(b.key)}
                  onPointerLeave={() => usePathSession.getState().point(null)}
                  onContextMenu={menu}
                >
                  {inPath ? (
                    <>
                      {i > first ? <Rail later={late} where="top-0 h-[var(--yl-y)]" /> : null}
                      {i < last ? <Rail later={nextLate} where="top-[var(--yl-y)] bottom-0" /> : null}
                    </>
                  ) : i > first && i < last ? (
                    <Rail later={nextLate} where="inset-y-0" />
                  ) : null}
                  {stop ? (
                    <span
                      aria-hidden="true"
                      className={inPath ? "pointer-events-none absolute left-[var(--yl-x)] top-[var(--yl-y)] flex -translate-x-1/2 -translate-y-1/2" : `${BESIDE} pointer-events-none flex`}
                    >
                      <StopDisc n={stop.n} facts={stop} size="list" later={late} />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      data-square
                      data-later={late || undefined}
                      className={`${BESIDE} h-[9px] w-[9px] border-[1.5px] ${late ? "border-dashed" : ""}`}
                      style={{
                        borderColor: colourCss(b.notes[0].colour) ?? "var(--text-muted)",
                        background: late ? "rgb(var(--panel-base))" : (colourCss(b.notes[0].colour) ?? "var(--text-muted)"),
                      }}
                    />
                  )}
                  {stop === null ? (
                    <button {...headProps} onClick={press} aria-label={freeName(time)} {...tip(YOURS_WORDS.freeTip)}>
                      <span data-time className="block text-[9px] leading-[15px] tabular-nums text-muted">
                        {time}
                      </span>
                    </button>
                  ) : words ? (
                    <button
                      {...headProps}
                      onClick={press}
                      aria-current={on ? "true" : undefined}
                      aria-label={words.name}
                      {...tip(words.lines)}
                    >
                      <span data-name className={`block text-[11px] font-semibold leading-[15px] [overflow-wrap:anywhere] ${late ? "text-muted" : "text-text"}`}>
                        {inSide && path && stop.info ? stopName(stop.info, path.name, nodes) : stop.info?.headline}
                      </span>
                    </button>
                  ) : (
                    <span data-name className="block font-mono text-[11px] font-semibold leading-[15px] text-muted">
                      {PATH_WORDS.labels.recordNotFound}
                    </span>
                  )}
                  {stop && (time || word || info) ? (
                    <div className="flex items-baseline gap-x-2 font-mono leading-[13px]">
                      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                        {time ? (
                          <span data-time className="text-[9px] tabular-nums text-muted">
                            {time}
                          </span>
                        ) : null}
                        {word ? (
                          <span
                            data-word={stop.disposition}
                            className={`text-[9px] font-semibold uppercase tracking-[0.18em] ${WORD_INK[stop.disposition]}`}
                          >
                            {word}
                          </span>
                        ) : null}
                      </div>
                      {/* It holds its room while hidden, so nothing moves when the block is selected. */}
                      {info ? (
                        <button
                          type="button"
                          data-write
                          tabIndex={on ? 0 : -1}
                          style={{ visibility: on ? undefined : "hidden" }}
                          onClick={(e) => writeAbout(stop.record, lookup, { opener: e.currentTarget })}
                          aria-label={YOURS_WORDS.write}
                          {...tip(YOURS_WORDS.writeTip)}
                          className="relative shrink-0 rounded bg-text/10 px-1 font-mono text-[10px] leading-[12px] text-text before:absolute before:inset-x-0 before:-inset-y-[5px] hover:bg-text/20"
                        >
                          {YOURS_WORDS.writeShort}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {b.notes.map((n) => (
                    <div key={n.id} data-note className={`mt-0.5 ${WORDS}`}>
                      <NoteBody body={n.body} />
                    </div>
                  ))}
                </div>
                {b.leg ? (
                  <div className="relative min-h-[6px] py-0.5 pl-[var(--yl-pl)] pr-3">
                    <Rail later={nextLate} where="inset-y-0" />
                    <div data-leg className="font-mono text-[9px] leading-[13px] tabular-nums text-muted">
                      {leg}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
      {moreButton("later", count - w.to)}
      {/* The shade lies under the list and not over its words, so it costs them no contrast. */}
      {room === "all" ? null : (
        <div
          aria-hidden="true"
          data-yours-more={room === "more" || undefined}
          className="h-3 shrink-0 data-[yours-more]:bg-[linear-gradient(to_top,color-mix(in_srgb,var(--text)_16%,transparent),transparent)]"
        />
      )}
    </div>
  );
});
