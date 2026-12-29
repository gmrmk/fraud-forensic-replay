/**
 * The head of the list "Yours": the name of the path that is shown. With several paths switched on, the name unfolds
 * the others in place and a press on one shows it. Renaming, switching and removing stay on the side Paths.
 */
import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { CustomPath } from "../../lib/marks/types";
import { YOURS_WORDS } from "../../lib/tooltip-words/yours";
import { useMarksStore } from "../../store/marks";
import { usePathSession } from "../paths/path-session";
import { tip } from "../ui/Tip";

const NAME = "min-w-0 font-mono text-[11px] font-semibold text-text [overflow-wrap:anywhere]";
const PRESS = "-mx-1 rounded px-1 text-left hover:bg-text/10";

export function YoursHead({ path }: { path: CustomPath }) {
  const paths = useMarksStore((s) => s.paths);
  const hidden = usePathSession((s) => s.hidden);
  const others = paths.filter((p) => p.id !== path.id && !hidden.includes(p.id));
  const [open, setOpen] = useState(false);
  const name = useRef<HTMLButtonElement>(null);
  return (
    <div
      data-yours-path
      className="shrink-0 px-3 py-1.5"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className="flex">
        {others.length > 0 ? (
          <button ref={name} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} {...tip(YOURS_WORDS.pathTip)} className={`${NAME} ${PRESS} flex items-center gap-1`}>
            <span className="min-w-0">{path.name}</span>
            <ChevronDown aria-hidden="true" size={12} className={open ? "shrink-0 rotate-180" : "shrink-0"} />
          </button>
        ) : (
          <span data-path-name className={NAME}>{path.name}</span>
        )}
      </div>
      {open && others.length > 0 ? (
        <div className="mt-1 flex max-h-[140px] flex-col overflow-y-auto">
          {others.map((p) => (
            <button
              key={p.id}
              type="button"
              data-other-path
              onClick={() => {
                // The pressed row goes; the focus goes to the name before it does.
                name.current?.focus();
                setOpen(false);
                usePathSession.getState().show(p.id);
              }}
              {...tip(YOURS_WORDS.otherTip)}
              className={`${NAME} ${PRESS} shrink-0 py-0.5`}
            >
              {p.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
