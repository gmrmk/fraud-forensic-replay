// frontend/investigator/src/components/record-window/DispositionButtons.tsx
// The three buttons of the record's own window: PASS, FAIL and WAITING, each a glyph and its word. A
// press asks the caller to set that disposition; a press on the held one asks it to clear (the marks
// store holds that rule, not this file). The held button has aria-pressed, a brighter border and a
// lighter ground, so its tone is never the only signal.
//
// The right-click menu draws the same buttons (`menuItems`: menuitemcheckbox roles; `refused`: a line added
// to one button's tooltip). While a press waits there, a button is aria-disabled and never `disabled`, so it
// keeps its focus and its tooltip; a press on it is ignored here. Without those props the markup is the record
// window's own.
//
// What this file does not do: it holds no state, reads no store, and decides nothing about a press beyond
// ignoring one on a busy button of a menu (the marks store holds the set and clear rule).
import { DISPOSITION_WORD } from "../../lib/marks/words";
import type { Disposition, SetDisposition } from "../../lib/marks/types";
import { GROUP, heldTip, pressTip } from "../../lib/tooltip-words/record-window";
import { TONE_STYLE } from "../verdict/tone-style";
import { BUTTON_GLYPH_PX, MarkGlyph } from "../marks/glyphs";
import { tip } from "../ui/Tip";
import { GLYPH_OF } from "./record-window";
import { plainCase } from "../../lib/plain-case";

const ORDER: readonly SetDisposition[] = ["pass", "fail", "wait"];

const BUTTON =
  "flex h-[22px] items-center gap-1 border border-panel-border-strong px-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted hover:bg-text/10 hover:text-text disabled:opacity-40 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent";

interface Props {
  value: Disposition;
  /** A press waits for its answer: every button is disabled meanwhile (aria-disabled in a menu). */
  busy: boolean;
  onPress: (d: SetDisposition) => void;
  /** In a menu: role menuitemcheckbox and aria-checked in place of aria-pressed, and `busy` is drawn as
   *  aria-disabled="true" with the press ignored (never `disabled`), so the pressed button keeps its focus. */
  menuItems?: boolean;
  /** A refused press: this button's tooltip gains `line` as its second line (the menu has no status line). */
  refused?: { d: SetDisposition; line: string } | null;
}

export function DispositionButtons({ value, busy, onPress, menuItems = false, refused = null }: Props) {
  const inert = menuItems && busy;
  return (
    <div role="group" aria-label={GROUP.name} {...tip([GROUP.tip])} className="flex gap-1">
      {ORDER.map((d) => {
        // The word as the button writes it, so the tooltip names it the same way.
        const word = plainCase(DISPOSITION_WORD[d]);
        const held = value === d;
        const style = held
          ? {
              borderColor: "var(--text)",
              color: TONE_STYLE[d].text,
              background: "rgb(var(--text-rgb) / 0.10)",
            }
          : undefined;
        return (
          <button
            key={d}
            type="button"
            {...(menuItems ? { role: "menuitemcheckbox", "aria-checked": held } : { "aria-pressed": held })}
            aria-disabled={inert ? true : undefined}
            disabled={menuItems ? undefined : busy}
            data-disposition={d}
            onClick={() => {
              if (!inert) onPress(d);
            }}
            {...tip([held ? heldTip(word) : pressTip(word), refused?.d === d ? refused.line : null])}
            className={inert ? `${BUTTON} aria-disabled:opacity-40` : BUTTON}
            style={style}
          >
            <MarkGlyph name={GLYPH_OF[d]} size={BUTTON_GLYPH_PX} />
            <span>{word}</span>
          </button>
        );
      })}
    </div>
  );
}
