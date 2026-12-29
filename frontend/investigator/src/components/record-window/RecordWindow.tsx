// frontend/investigator/src/components/record-window/RecordWindow.tsx
// The record's own window: the existing window frame (square, at most 300 px wide, with the foot cue)
// holding, top to bottom, the record's name, the three buttons PASS, FAIL and WAITING, the Fail
// category row while the mark is FAIL, the record's notes with Write a note, a status line for a
// refused press, and a foot with the record's place in a path and All fields. The frame's pin button is the record's pin. Its title and dog-ear take the
// colour of the record's kind.
//
// The window reads the record's node and notes from the stores and writes only through the marks
// store's own door (`pressDisposition`, `togglePin`). It holds one piece of state of its own: whether a
// press waits, and the line a refusal left. Limits: a refused pin press shows nothing (the pin keeps
// the state the store holds); the Fail category row (`CategoryList`) keeps its own refusal line.
// It reads no clock and no browser storage; the playhead is read only by `RecordNotes` for a new note.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { WindowFrame } from "../pivot/WindowFrame";
import { useWalkPath } from "../paths/path-session";
import { tip } from "../ui/Tip";
import { showAllFields } from "../../lib/all-fields";
import { isDataPathId } from "../../lib/data-paths";
import { goToStop } from "../../lib/go-to-stop";
import { passOpener } from "../../lib/window-focus";
import { longNameOf, type RecordLookup } from "../notes/record-lookup";
import { ALL_FIELDS, MISSING, PIN, STOP, WINDOW_TITLE } from "../../lib/tooltip-words/record-window";
import { recordKey, type CustomPath, type RecordRef, type SetDisposition } from "../../lib/marks/types";
import { useRecordNode, useMarksStore, openRecordWindow } from "../../store/marks";
import { usePivotStore, type RecordWindowState } from "../../store/pivot";
import { useSchema } from "../../store/schema";
import { useTheme } from "../../store/theme";
import { useMoment } from "../../hooks/useMoment";
import { CategoryList } from "./CategoryList";
import { DispositionButtons } from "./DispositionButtons";
import { RecordNotes } from "./RecordNotes";
import { PIN_CONTRAST, kindLabelOf, recordAccent, recordColourKind, statusWord, windowInk } from "./record-window";
import { windowKindColours } from "../../lib/window-ink";
import { useStoryInk } from "../../store/kind-ink";

interface Props {
  window: RecordWindowState;
  lookup: RecordLookup;
  /** The projected spot of a tethered window, given by the layer. */
  screenPos?: { x: number; y: number };
  /** The record is ahead of the playhead: the frame dims. */
  dimmed?: boolean;
  onDragTo?: (x: number, y: number) => void;
  /** Unused: a record window has no flag control. Given by the layer with the other props. */
  onToggleFlag?: () => void;
}

const FOOT_BUTTON =
  "flex h-[22px] items-center justify-center border border-panel-border-strong font-mono text-[9px] uppercase tracking-[0.12em] text-muted hover:bg-text/10 hover:text-text aria-disabled:opacity-40 aria-disabled:hover:bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";

/** The arrow that takes the focus once it is drawn: the card of the stop gone to may be drawn a moment later. */
let wanted: string | null = null;
const want = (arrowKey: string): void => {
  wanted = arrowKey;
};
const takeFocus = (el: HTMLButtonElement | null, arrowKey: string): void => {
  if (!el || wanted !== arrowKey) return;
  wanted = null;
  el.focus({ preventScroll: true });
};

/** The card's foot: where the record stands in a path, with an arrow to each side, and All fields. The
 *  path is the walked one (picked, else the one the list shows) when it holds the record, else the first saved
 *  one that does. */
function CardFoot({ window: w, lookup }: { window: RecordWindowState; lookup: RecordLookup }) {
  const walked = useWalkPath();
  const paths = useMarksStore((s) => s.paths);
  const info = lookup(w.record);
  const key = recordKey(w.record);
  const holds = (p: CustomPath) => p.stops.some((s) => recordKey(s) === key);
  const path = walked && holds(walked) ? walked : paths.find(holds);
  if (!path && !info) return null;
  const stops = path?.stops ?? [];
  const here = stops.findIndex((s) => recordKey(s) === key);

  // The other stop's card stands where this one stands; this one stores what is written and goes.
  function onward(step: -1 | 1, record: RecordRef) {
    goToStop(lookup(record)!);
    const { anchor } = w;
    const next = openRecordWindow(record, lookup, anchor.type === "screen" ? anchor : undefined, anchor.type === "node" ? anchor.offset : undefined);
    if (next === null) return;
    passOpener(w.id, next);
    want(`${next} ${step}`);
  }

  // A card whose words are not stored goes first, and is gone only once they are stored or dropped: the
  // other card would else stand under it, with the focus on an arrow nobody sees. A card that stays after
  // all, or that he has left meanwhile, takes him nowhere.
  function go(step: -1 | 1, record: RecordRef) {
    const { getState, subscribe } = usePivotStore;
    const holdsWords = getState().windows.some((x) => x.kind === "note" && x.inside === w.id && x.dirty);
    if (w.pinned || !holdsWords) return onward(step, record);
    const stop = subscribe(({ windows }) => {
      const card = windows.find((x) => x.id === w.id);
      if (card?.kind === "record" && card.leaving) return;
      stop();
      const at = document.activeElement?.closest("[data-window-frame]");
      if (!card && at?.getAttribute("data-window-frame") === w.id) onward(step, record);
    });
    getState().closeWindow(w.id);
  }

  function arrow(step: -1 | 1) {
    let i = here + step;
    while (stops[i] && !lookup(stops[i])) i += step;
    const to = stops[i];
    const words = step < 0 ? STOP.previous : STOP.next;
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        aria-label={words.name}
        aria-disabled={!to}
        {...tip([to ? words.tip : words.none, path && STOP.path(path.name, !isDataPathId(path.id))])}
        ref={(el) => takeFocus(el, `${w.id} ${step}`)}
        onClick={() => (to ? go(step, to) : undefined)}
        className={`${FOOT_BUTTON} w-[22px]`}
      >
        <Icon size={12} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div data-card-foot className="flex items-center gap-1.5 border-t border-panel-border pt-1.5">
      {path ? (
        <>
          {arrow(-1)}
          <span data-card-stop {...tip([STOP.path(path.name, !isDataPathId(path.id))])} className="text-[10px] text-muted">
            {STOP.position(here + 1, stops.length)}
          </span>
          {arrow(1)}
        </>
      ) : null}
      {info ? (
        <button type="button" {...tip([ALL_FIELDS.tip])} onClick={() => showAllFields(info.match)} className={`${FOOT_BUTTON} ml-auto px-1.5`}>
          {ALL_FIELDS.name}
        </button>
      ) : null}
    </div>
  );
}

export function RecordWindow({ window: w, lookup, screenPos, dimmed, onDragTo }: Props) {
  const record = w.record;
  const info = lookup(record);
  const nodes = useSchema((s) => s.nodes);
  const node = useRecordNode(record);
  const pressDisposition = useMarksStore((s) => s.pressDisposition);
  const togglePin = useMarksStore((s) => s.togglePin);
  const theme = useTheme((s) => s.theme);
  const color = useTheme((s) => s.color);
  const ink = useStoryInk();
  const clock = useMoment();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // The place the map gave last: a card that is written in stays there when its dot is out of sight.
  const [had, setHad] = useState(screenPos);
  if (screenPos && (had?.x !== screenPos.x || had.y !== screenPos.y)) setHad(screenPos);

  // The pin shown is the node's: the record's pin is the one truth, and the window's own `pinned`
  // (kept equal by the layer) is a copy that only decides which windows a glance may replace.
  const pinned = node?.pinned ?? false;
  const pos = screenPos ?? had ?? (w.anchor.type === "screen" ? { x: w.anchor.x, y: w.anchor.y } : { x: 0, y: 0 });
  const kc = windowKindColours(recordColourKind(info, record), theme, color, ink, recordAccent(info, record));
  const accent = kc.line;
  // The record's long name stands large in the header, its kind and time under it; the id is in the
  // header's tooltip.
  const kind = kindLabelOf(record.kind, nodes);
  const first = !info ? MISSING : info.time === null ? kind : `${kind}, ${clock(info.time)}`;

  async function press(d: SetDisposition): Promise<void> {
    setBusy(true);
    setMessage(null);
    const r = await pressDisposition(record, d);
    setBusy(false);
    if (!r.ok) setMessage(statusWord(r.code));
  }

  return (
    <WindowFrame
      id={w.id}
      title={WINDOW_TITLE(record.id)}
      heading={info ? longNameOf(info.match) : undefined}
      anchorScreen={pos}
      z={w.z}
      accent={accent}
      titleColor={kc.title}
      pinColor={windowInk(accent, theme, color, PIN_CONTRAST)}
      pinned={pinned}
      collapsed={w.collapsed}
      flagged={w.anchor.type === "node"}
      canFlag={false}
      dimmed={dimmed}
      onDragTo={onDragTo}
      onTogglePin={() => void togglePin(record)}
      pinWords={pinned ? PIN.pinned : PIN.unpinned}
      wide
      square
      footCue
    >
      <div data-card className="flex w-[274px] max-w-full flex-col gap-2 pt-1.5 font-mono text-[10px] text-text">
        <div data-card-first className="break-words leading-[14px]">{first}</div>
        <DispositionButtons value={node?.disposition ?? "none"} busy={busy} onPress={(d) => void press(d)} />
        {node?.disposition === "fail" ? <CategoryList record={record} value={node.category} /> : null}
        <RecordNotes record={record} lookup={lookup} card={w.id} />
        <div role="status" aria-live="polite" className="min-h-[13px] text-[9px] leading-[13px] text-muted">
          {message}
        </div>
        <CardFoot window={w} lookup={lookup} />
      </div>
    </WindowFrame>
  );
}
