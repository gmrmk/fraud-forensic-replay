/**
 * The investigator's saved paths, on the Paths side of the left list: one row for each in seq order, as the paths of
 * the data have, with a white square that draws the path or not for this visit only (kept by the path session). An
 * open row shows Rename and Remove, then the stops. Rename turns the row into a field with Save and Cancel; Remove
 * asks once, with Remove and Keep.
 *
 * Every write goes through the marks store (`updatePath`, `removePath`). The one path kept here is a copy of a row
 * being renamed, so the row and the typed name stay when another window has removed the path; no clock and no browser
 * storage. While the pointer or the focus is on a row, the path session marks that path as the chosen one (the
 * surfaces draw the others dimmer), and the choice is cleared when the side goes.
 *
 * A disabled Save is `aria-disabled` and coloured faint, never faded and never natively disabled, so its tooltip
 * still shows the reason, and that tooltip follows the field at once while the pointer rests on Save (it stands
 * where Rename stood).
 */
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { showTipOn, tip } from "../ui/Tip";
import { LineSquare, PathRow, PathStops } from "./PathRow";
import { usePathSession } from "./path-session";
import { normalizeCategoryName, sameCategory } from "../../lib/notes/categories";
import type { RecordLookup } from "../notes/record-lookup";
import type { CustomPath } from "../../lib/marks/types";
import type { ScenarioNode } from "../../lib/scenarios";
import type { NoteErrorCode } from "../../lib/notes/types";
import { PATH_WORDS, lineName } from "../../lib/tooltip-words/paths";
import { rowValue } from "../../lib/tracks";
import { legOf } from "../../lib/trail";
import { useCaseLookup, useMarksStore } from "../../store/marks";
import { useSchema } from "../../store/schema";

const FOCUS = "outline-none focus-visible:ring-1 focus-visible:ring-signal";
const BUTTON = `h-[22px] border border-[color:var(--hairline)] px-2 font-mono text-[9px] uppercase tracking-[0.12em] hover:bg-text/10 ${FOCUS}`;
const FIELD = `h-[22px] min-w-0 flex-1 px-1 font-mono text-[10px] text-text ${FOCUS}`;

/** The tooltip that names why a rename was refused. */
function renameReason(code: NoteErrorCode): string {
  if (code === "not_found") return PATH_WORDS.tips.nameGone;
  if (code === "card_number") return PATH_WORDS.tips.cardNumber;
  if (code === "too_long") return PATH_WORDS.tips.nameTooLong;
  return PATH_WORDS.tips.nameOther;
}

/** The countries of a path's stops in order, no two alike next to each other, and the miles of the legs that can be measured. */
function wayOf(path: CustomPath, lookup: RecordLookup, nodes: readonly ScenarioNode[]): { countries: string[]; miles: number | null } {
  const countries: string[] = [];
  let miles: number | null = null;
  const infos = path.stops.map((r) => lookup(r));
  infos.forEach((info, i) => {
    const field = nodes.find((n) => n.kind === info?.draw.kind)?.country;
    const country = field === undefined ? "" : rowValue(info?.draw.fields[field]);
    if (country && country !== countries.at(-1)) countries.push(country);
    const leg = i === 0 ? null : legOf(infos[i - 1], info).miles;
    if (leg !== null) miles = (miles ?? 0) + leg;
  });
  return { countries, miles };
}

type Mode = "idle" | "rename" | "ask";

interface RowProps {
  path: CustomPath;
  /** The case lookup and the manifest's kinds: read once by the block, shared by every row. */
  lookup: RecordLookup;
  nodes: readonly ScenarioNode[];
  /** The rename field of this row opened or closed. */
  onRenaming: (path: CustomPath, renaming: boolean) => void;
}

function OwnRow({ path, lookup, nodes, onRenaming }: RowProps): ReactElement {
  const paths = useMarksStore((s) => s.paths);
  const off = usePathSession((s) => s.hidden.includes(path.id));
  const open = usePathSession((s) => s.picked === path.id);
  const toggleHidden = usePathSession((s) => s.toggleHidden);
  const choose = usePathSession((s) => s.choose);

  const [mode, setMode] = useState<Mode>("idle");
  const [name, setName] = useState(path.name);
  /** The last refusal of Save or Remove, shown as "Not saved" or "Not removed". */
  const [refused, setRefused] = useState<NoteErrorCode | null>(null);
  const busy = useRef(false);
  const field = useRef<HTMLInputElement | null>(null);
  const details = useRef<HTMLDivElement | null>(null);
  const renameButton = useRef<HTMLButtonElement | null>(null);
  const removeButton = useRef<HTMLButtonElement | null>(null);
  /** The button the focus goes back to when the mode returns to idle. */
  const returnTo = useRef<"rename" | "remove" | null>(null);

  const { countries, miles } = useMemo(() => wayOf(path, lookup, nodes), [path, lookup, nodes]);

  useEffect(() => {
    if (mode === "rename") field.current?.focus();
    if (mode === "idle") {
      if (returnTo.current === "rename") renameButton.current?.focus();
      if (returnTo.current === "remove") removeButton.current?.focus();
      returnTo.current = null;
    }
  }, [mode]);

  const normalized = normalizeCategoryName(name);
  const taken = paths.some((p) => p.id !== path.id && sameCategory(p.name, normalized));
  const blockedTip = normalized === "" ? PATH_WORDS.tips.nameEmpty : taken ? PATH_WORDS.tips.nameTaken : null;

  const saveButton = useRef<HTMLButtonElement | null>(null);
  /** The pointer is on Save: set by its pointer over and out, and cleared when the field opens or closes. */
  const pointerOnSave = useRef(false);
  const saveTip = blockedTip ?? PATH_WORDS.tips.save;
  // The tooltip layer reads a control's words only when it shows them, so words that change under a
  // resting pointer stay stale. After the commit, while the pointer is on Save, show its words again.
  useEffect(() => {
    const el = saveButton.current;
    if (el !== null && pointerOnSave.current && el.getAttribute("data-tip") === saveTip) showTipOn(el);
  }, [saveTip]);

  function startRename(): void {
    pointerOnSave.current = false;
    setName(path.name);
    setRefused(null);
    setMode("rename");
    onRenaming(path, true);
  }

  function leave(back: "rename" | "remove"): void {
    pointerOnSave.current = false;
    returnTo.current = back;
    setRefused(null);
    setMode("idle");
    if (back === "rename") {
      // A row kept only for this rename goes away with it: what holds the rows takes the focus, as after Remove.
      if (!useMarksStore.getState().paths.some((p) => p.id === path.id)) details.current?.closest<HTMLElement>("[data-paths-side]")?.focus();
      onRenaming(path, false);
    }
    // The field or button that held the focus goes away without a blur the row would hear, so the choice is cleared here.
    choose(null);
  }

  async function save(): Promise<void> {
    if (blockedTip !== null || busy.current) return;
    busy.current = true;
    const answer = await useMarksStore.getState().updatePath(path.id, (held) => ({ name: normalized, stops: held.stops }));
    busy.current = false;
    if (answer.ok) leave("rename");
    else setRefused(answer.code);
  }

  async function confirmRemove(): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    // The button that was pressed leaves with its row: what holds the rows (it takes script focus) has the focus after.
    const side = details.current?.closest<HTMLElement>("[data-paths-side]") ?? null;
    const answer = await useMarksStore.getState().removePath(path.id);
    busy.current = false;
    if (answer.ok) {
      usePathSession.getState().forget(path.id);
      side?.focus();
    } else setRefused(answer.code);
  }

  function press(): void {
    usePathSession.getState().pick(open ? null : path.id);
    // The side Yours lists the stops of the path whose circles the map draws.
    if (!open) usePathSession.getState().show(path.id);
    if (!open && off) toggleHidden(path.id);
  }

  return (
    <PathRow
      own
      path={path}
      countries={countries}
      miles={miles}
      open={open}
      onPress={press}
      onNear={(near) => choose(near ? path.id : null)}
      square={<LineSquare name={lineName(path.name)} on={!off} color="var(--text)" onPress={() => toggleHidden(path.id)} />}
      field={
        mode === "rename" ? (
          <div data-path-field className="flex min-w-0 flex-1 items-center pl-6">
            <input
              ref={field}
              type="text"
              aria-label={PATH_WORDS.labels.pathName}
              value={name}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setName(e.target.value);
                setRefused(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void save();
                }
              }}
              {...tip([PATH_WORDS.tips.pathName])}
              className={FIELD}
              style={{ border: "1px solid var(--text)", background: "rgb(var(--panel-floor) / 0.6)", borderRadius: 0 }}
            />
          </div>
        ) : undefined
      }
    >
      {open || mode !== "idle" ? (
        <div ref={details} data-path-acts className="pb-2 pl-6 pr-3 pt-1">
          {mode === "ask" ? (
            <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.12em]" style={{ color: "var(--text)" }}>
              {PATH_WORDS.labels.removeAsk}
            </div>
          ) : null}
          <div className="flex items-center gap-1.5">
            {mode === "idle" ? (
              <>
                <button
                  ref={renameButton}
                  type="button"
                  onClick={startRename}
                  {...tip([PATH_WORDS.tips.rename])}
                  className={BUTTON}
                  style={{ color: "var(--text)" }}
                >
                  {PATH_WORDS.labels.rename}
                </button>
                <button
                  ref={removeButton}
                  type="button"
                  onClick={() => {
                    setRefused(null);
                    setMode("ask");
                  }}
                  {...tip([PATH_WORDS.tips.remove])}
                  className={BUTTON}
                  style={{ color: "var(--text)" }}
                >
                  {PATH_WORDS.labels.remove}
                </button>
              </>
            ) : null}

            {mode === "rename" ? (
              <>
                <button
                  ref={saveButton}
                  type="button"
                  aria-disabled={blockedTip !== null}
                  onClick={() => void save()}
                  onPointerOver={() => {
                    pointerOnSave.current = true;
                  }}
                  onPointerOut={() => {
                    pointerOnSave.current = false;
                  }}
                  {...tip([saveTip])}
                  className={BUTTON}
                  style={{ color: blockedTip !== null ? "var(--text-faint)" : "var(--text)" }}
                >
                  {PATH_WORDS.labels.save}
                </button>
                <button
                  type="button"
                  onClick={() => leave("rename")}
                  {...tip([PATH_WORDS.tips.renameCancel])}
                  className={BUTTON}
                  style={{ color: "var(--text)" }}
                >
                  {PATH_WORDS.labels.renameCancel}
                </button>
                {refused !== null ? (
                  <span role="status" {...tip([renameReason(refused)])} className="font-mono text-[9px] uppercase tracking-[0.12em]" style={{ color: "var(--text-muted)" }}>
                    {PATH_WORDS.labels.notSaved}
                  </span>
                ) : null}
              </>
            ) : null}

            {mode === "ask" ? (
              <>
                <button
                  type="button"
                  onClick={() => void confirmRemove()}
                  {...tip([PATH_WORDS.tips.removeConfirm])}
                  className={BUTTON}
                  style={{ color: "var(--text)" }}
                >
                  {PATH_WORDS.labels.removeConfirm}
                </button>
                <button
                  type="button"
                  onClick={() => leave("remove")}
                  {...tip([PATH_WORDS.tips.keep])}
                  className={BUTTON}
                  style={{ color: "var(--text)" }}
                >
                  {PATH_WORDS.labels.keep}
                </button>
              </>
            ) : null}
          </div>
          {mode === "ask" && refused !== null ? (
            <div role="status" {...tip([PATH_WORDS.tips.notRemoved])} className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em]" style={{ color: "var(--text-muted)" }}>
              {PATH_WORDS.labels.notRemoved}
            </div>
          ) : null}
        </div>
      ) : null}
      {open ? <PathStops path={path} /> : null}
    </PathRow>
  );
}

export function YourPaths(): ReactElement | null {
  const paths = useMarksStore((s) => s.paths);
  const nodes = useSchema((s) => s.nodes);
  const lookup = useCaseLookup();
  const choose = usePathSession((s) => s.choose);
  // The side goes without a pointer leave when another one is chosen.
  useEffect(() => () => choose(null), [choose]);
  // A row being renamed stays until the person leaves the rename, also when another window has removed its
  // path and a load has taken it out of the store: the typed name and "Not saved" stand on that row.
  const [renaming, setRenaming] = useState<CustomPath[]>([]);
  const onRenaming = (path: CustomPath, on: boolean): void =>
    setRenaming((held) => [...held.filter((p) => p.id !== path.id), ...(on ? [path] : [])]);
  const rows = [...paths, ...renaming.filter((r) => !paths.some((p) => p.id === r.id))].sort((a, b) => a.seq - b.seq);
  if (rows.length === 0) return null;
  return (
    <>
      {rows.map((p) => (
        <OwnRow key={p.id} path={p} lookup={lookup} nodes={nodes} onRenaming={onRenaming} />
      ))}
    </>
  );
}
