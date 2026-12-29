// frontend/investigator/src/components/record-window/CategoryList.tsx
// The Fail category of the record's own window, shown while the record's mark is FAIL: a row with a
// label and a trigger that holds the chosen category, and under it, when unfolded, ONE list: the story's
// own failing words (the outcome of each FAIL decision in the data), then the categories the
// investigator typed, then a last row "Add a reason". A press on a row sets the category, a press on
// the chosen row clears it. "Add a reason" turns the list into a field with Add and Cancel.
//
// The list unfolds in the window's own flow, never as an overlay: the window clips its body, and
// growing is how it holds more. Escape does nothing here (the app's law); Tab and Shift Tab move
// between the rows, Enter and Space press one.
//
// The right-click menu draws the same list (`menuItems`: every row is a menu item, so the menu's arrows
// reach it). There it stands open while the record has no reason, and a press that clears the reason
// leaves it open. Without that prop the markup is the record window's own.
//
// What this file does not do: it keeps no copy of the list or of the category (the marks store holds
// them), reads no clock and no browser storage, and names no field of any story (the words come from
// the decisions the manifest maps). Limit: the typed names are shared by every story and none can be
// removed (no route removes one, as for note categories).
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MarkGlyph, BUTTON_GLYPH_PX } from "../marks/glyphs";
import { tip } from "../ui/Tip";
import { charCount } from "../../lib/notes/body";
import { categoryExists, normalizeCategoryName, sameCategory } from "../../lib/notes/categories";
import { refusesText } from "../../lib/notes/guard";
import { LIMITS, type NoteErrorCode } from "../../lib/notes/types";
import { failWords } from "../../lib/marks/select";
import type { RecordRef } from "../../lib/marks/types";
import { overlaysOf } from "../../lib/verdicts";
import { plainCase } from "../../lib/plain-case";
import { CATEGORY_FIELD_BUTTONS } from "../../lib/tooltip-words/notes";
import {
  ADD_TIP,
  CANCEL_TIP,
  CHOSEN_TIP,
  FAIL_CATEGORY,
  REASON_ADD,
  FIELD_TIP,
  NONE_CHOSEN,
  STATUS,
  STORY_WORD_TIP,
  TYPED_TIP,
  TYPE_ROW,
} from "../../lib/tooltip-words/record-window";
import { useFailCategories, useMarksStore } from "../../store/marks";
import { usePivotData } from "../../store/pivot-data";
import { useSchema } from "../../store/schema";
import { statusWord } from "./record-window";

const FOCUS = "outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";
const ROW = `flex h-[22px] w-full items-center gap-1 border border-panel-border-strong px-1.5 text-left font-mono text-[10px] text-text hover:bg-text/10 disabled:opacity-40 ${FOCUS}`;
const BUTTON = `h-[22px] border border-panel-border-strong px-2 font-mono text-[9px] uppercase tracking-[0.12em] text-text hover:bg-text/10 disabled:opacity-40 ${FOCUS}`;
const FIELD = `h-[22px] min-w-0 flex-1 border border-panel-border-strong bg-[rgb(var(--panel-floor)/0.6)] px-1 font-mono text-[10px] text-text ${FOCUS}`;
/** The width of a check, kept empty on the rows that are not chosen so the words line up. */
const GLYPH_BOX = { width: BUTTON_GLYPH_PX, height: BUTTON_GLYPH_PX };

interface Props {
  record: RecordRef;
  /** The record's chosen category: the node's, or null. */
  value: string | null;
  menuItems?: boolean;
}

/** The line a refused store call shows: the field's own words where they exist, else the status words. */
function refusalLine(code: NoteErrorCode): string {
  if (code === "category_exists") return REASON_ADD.exists;
  if (code === "card_number") return REASON_ADD.card;
  if (code === "too_long") return REASON_ADD.tooLong;
  if (code === "limit_reached") return STATUS.categoryLimit;
  return statusWord(code);
}

export function CategoryList({ record, value, menuItems = false }: Props) {
  const items = useFailCategories();
  const entities = usePivotData((s) => s.entities);
  const schemaNodes = useSchema((s) => s.nodes);
  const scenario = useMarksStore((s) => s.scenario);
  const setCategory = useMarksStore((s) => s.setCategory);
  const addFailCategory = useMarksStore((s) => s.addFailCategory);

  // Where each row came from. The hook returns the merged list (the story's words win a name both
  // hold), so the story's words are read again here, from the same two sources, to tell the rows apart.
  const story = useMemo(() => failWords(overlaysOf(entities, schemaNodes)), [entities, schemaNodes]);
  // The story's words are written without their capitals; a typed reason stays as it was typed.
  const drawn = (word: string): string => (categoryExists(story, word) ? plainCase(word) : word);

  const uid = useId();
  const labelId = `${uid}-label`;
  const triggerId = `${uid}-trigger`;
  const listId = `${uid}-list`;
  const trigger = useRef<HTMLButtonElement | null>(null);

  const field = useRef<HTMLInputElement | null>(null);
  const sending = useRef(false);

  const [open, setOpen] = useState(menuItems && value === null);
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const [line, setLine] = useState<string | null>(null);

  // The field takes focus when it opens: the press that opened it was on a row that is gone.
  useEffect(() => {
    if (typing) field.current?.focus();
  }, [typing]);

  // The refusals the page knows before it sends anything, against the list as shown (the story's words
  // and the typed ones), so "fraud" is refused beside the story's "FRAUD".
  const normalized = normalizeCategoryName(name);
  const liveError =
    normalized === ""
      ? null
      : charCount(normalized) > LIMITS.categoryChars
        ? REASON_ADD.tooLong
        : refusesText(normalized)
          ? REASON_ADD.card
          : categoryExists(items, normalized)
            ? REASON_ADD.exists
            : null;
  const blocked = normalized === "" || liveError !== null;
  const shownLine = liveError ?? line;

  function fold(): void {
    setOpen(false);
    setTyping(false);
    setName("");
    setLine(null);
    trigger.current?.focus();
  }

  function closeField(): void {
    setTyping(false);
    setName("");
    setLine(null);
    trigger.current?.focus();
  }

  async function add(): Promise<void> {
    // One Add in flight: a second Enter before the answer would send the name twice, and the second
    // refusal would read as a dead backend although the name was kept.
    if (blocked || sending.current) return;
    sending.current = true;
    const named = await addFailCategory(name);
    if (!named.ok) {
      sending.current = false;
      setLine(refusalLine(named.code));
      return;
    }
    const chosen = await setCategory(record, named.value);
    sending.current = false;
    // The name is kept on the list even when choosing it was refused; the line says why.
    if (chosen.ok) fold();
    else {
      setTyping(false);
      setName("");
      setLine(statusWord(chosen.code));
      // The field has gone, and on the page's body the menu's arrows no longer reach.
      if (menuItems) trigger.current?.focus();
    }
  }

  async function choose(name: string): Promise<void> {
    const chosen = value !== null && sameCategory(value, name);
    const r = await setCategory(record, chosen ? null : name);
    if (!r.ok) setLine(statusWord(r.code));
    else if (!(menuItems && chosen)) fold();
  }

  /** A row's role in the menu; in the window the element keeps its own. */
  const item = menuItems ? "menuitem" : undefined;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <span id={labelId} className="text-[9px] uppercase tracking-[0.14em] text-muted">
          {FAIL_CATEGORY.name}
        </span>
        <button
          ref={trigger}
          id={triggerId}
          type="button"
          role={item}
          aria-expanded={open}
          aria-controls={open && !typing ? listId : undefined}
          aria-labelledby={`${labelId} ${triggerId}`}
          onClick={() => {
            setOpen(!open);
            setTyping(false);
            setName("");
            setLine(null);
          }}
          {...tip([FAIL_CATEGORY.tip])}
          className={`flex h-[22px] min-w-0 flex-1 items-center justify-between gap-1 border border-panel-border-strong px-1.5 font-mono text-[10px] text-text hover:bg-text/10 ${FOCUS}`}
        >
          <span className="truncate">{value === null ? NONE_CHOSEN : drawn(value)}</span>
          <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3 shrink-0">
            <path d={open ? "M2.5 7.5L6 4l3.5 3.5" : "M2.5 4.5L6 8l3.5-3.5"} fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
      </div>

      {open && !typing ? (
        <ul
          id={listId}
          role={menuItems ? "group" : undefined}
          aria-label={FAIL_CATEGORY.name}
          className="m-0 flex max-h-[176px] list-none flex-col overflow-y-auto p-0 [&>li+li]:-mt-px"
        >
          {items.map((name) => {
            const chosen = value !== null && sameCategory(value, name);
            const fromStory = categoryExists(story, name);
            return (
              <li key={name} role={menuItems ? "none" : undefined}>
                <button
                  type="button"
                  {...(menuItems ? { role: "menuitemcheckbox", "aria-checked": chosen } : { "aria-pressed": chosen })}
                  onClick={() => void choose(name)}
                  {...tip([chosen ? CHOSEN_TIP : fromStory ? STORY_WORD_TIP : TYPED_TIP])}
                  className={ROW}
                >
                  {chosen ? <MarkGlyph name="check" size={BUTTON_GLYPH_PX} /> : <span aria-hidden="true" className="shrink-0" style={GLYPH_BOX} />}
                  <span className="truncate">{drawn(name)}</span>
                </button>
              </li>
            );
          })}
          <li role={menuItems ? "none" : undefined}>
            <button
              type="button"
              role={item}
              disabled={scenario === null}
              onClick={() => {
                setTyping(true);
                setLine(null);
              }}
              {...tip([TYPE_ROW.tip])}
              className={ROW}
            >
              <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3 shrink-0">
                <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.4" />
              </svg>
              <span className="truncate">{TYPE_ROW.name}</span>
            </button>
          </li>
        </ul>
      ) : null}

      {open && typing ? (
        <div className="flex items-center gap-1">
          {/* Outside any form. No form history, no spell check: a typed name goes nowhere else. */}
          <input
            ref={field}
            type="text"
            aria-label={REASON_ADD.field}
            value={name}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setName(e.target.value);
              setLine(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void add();
              }
            }}
            {...tip([FIELD_TIP])}
            className={FIELD}
          />
          <button
            type="button"
            role={item}
            // In the menu a blocked Add stays in reach of the keys, and `add` itself ignores the press.
            disabled={menuItems ? undefined : blocked}
            aria-disabled={menuItems && blocked ? true : undefined}
            onClick={() => void add()}
            {...tip([ADD_TIP])}
            className={menuItems ? `${BUTTON} aria-disabled:opacity-40` : BUTTON}
          >
            {CATEGORY_FIELD_BUTTONS.add}
          </button>
          <button type="button" role={item} onClick={closeField} {...tip([CANCEL_TIP])} className={BUTTON}>
            {CATEGORY_FIELD_BUTTONS.cancel}
          </button>
        </div>
      ) : null}

      {shownLine ? (
        <div role="status" aria-live="polite" className="text-[9px] leading-[13px] text-[color:var(--alarm-on-panel)]">
          {shownLine}
        </div>
      ) : null}
    </div>
  );
}
