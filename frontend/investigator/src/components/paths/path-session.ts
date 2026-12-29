/**
 * The path session: the path being drawn (the draft), the paths switched off for this visit, the path
 * the pointer is on, the path the list shows, the path that was picked, and the stop under the pointer. It is SESSION STATE ON PURPOSE (the rule the Layers
 * switches follow): a saved path has no `on` field, so a switch is never saved, and nothing here reaches
 * browser storage. Only the picked path's id reaches the share link, so a reload forgets the rest.
 *
 * The draft lives here, not in the side Paths, because the side is drawn only while it is
 * chosen. It holds record refs and a name; it never holds a time (a stop's time is its record's, read at
 * draw time) and the playhead is the only clock.
 *
 * What this file does not do: it never draws, never checks a record against the data (the strip does,
 * with the lookup, before it calls `addStop`), and writes to the marks store only through `createPath`.
 */
import { create } from "zustand";
import { MARK_LIMITS, canonicalKind, recordKey, type CustomPath, type RecordRef } from "../../lib/marks/types";
import { fail, type Check, type NoteErrorCode } from "../../lib/notes/types";
import { lineOn } from "../../lib/data-paths";
import { useDataPaths } from "../../store/data-paths";
import { useLayers } from "../../store/layers";
import { useLeftList } from "../../store/left-list";
import { useMarksStore } from "../../store/marks";
import { useTallWindow } from "../../hooks/useTallWindow";

export interface PathDraft {
  name: string;
  stops: RecordRef[];
  /** True while the strip asks Discard or Keep drawing. */
  asking: boolean;
  /** True from the moment `finish` calls the store until it answers. */
  saving: boolean;
  /** The store's code for the last refusal of `finish`; null until one. */
  refused: NoteErrorCode | null;
}

export interface PathSessionState {
  draft: PathDraft | null;
  /** The ids of the paths switched off for this visit, saved ones and those of the data. */
  hidden: string[];
  /** The saved path the pointer or the focus is on (it draws at full, the others dim); null for none. */
  chosen: string | null;
  /** The saved path a press chose for the list; null until one, and the list then shows the first that is on. */
  shown: string | null;
  /** The id of the path that was pressed to be walked, saved or of the data; null for none. */
  picked: string | null;
  /** The record key of the stop under the pointer, in the list, on the globe or in the bar: all three light it. */
  pointed: string | null;
  /** Opens a draft with no stop. A no-op while one is open. */
  start(name: string): void;
  /** Appends the record, kind made canonical. False (and no change) with no draft, while saving, for a record already a stop, and at the 51st. */
  addStop(r: RecordRef): boolean;
  removeStop(index: number): void;
  ask(): void;
  keep(): void;
  discard(): void;
  /**
   * Saves the draft through the marks store, once. LIMIT: with no draft, under two stops, or while a save
   * runs it does not call the store and answers a `bad_request` refusal (no new code exists; the strip
   * disables its buttons in those states, so the answer is never shown).
   */
  finish(): Promise<Check<CustomPath>>;
  toggleHidden(id: string): void;
  /** Replaces the switched-off paths, for a square that switches several at once. */
  setHidden(ids: readonly string[]): void;
  /** A removed path leaves the session: its switch, its hover and its pick. */
  forget(id: string): void;
  choose(id: string | null): void;
  show(id: string): void;
  point(key: string | null): void;
  /** Picks a path and shows it in the left list; null lets go. */
  pick(id: string | null): void;
}

export const usePathSession = create<PathSessionState>()((set, get) => ({
  draft: null,
  hidden: [],
  chosen: null,
  shown: null,
  pointed: null,
  picked: null,

  start: (name) => {
    if (get().draft !== null) return;
    set({ draft: { name, stops: [], asking: false, saving: false, refused: null } });
  },

  addStop: (r) => {
    const d = get().draft;
    if (d === null || d.saving || d.stops.length >= MARK_LIMITS.stopsMax) return false;
    const record: RecordRef = { kind: canonicalKind(r.kind), id: r.id };
    const key = recordKey(record);
    if (d.stops.some((s) => recordKey(s) === key)) return false;
    set({ draft: { ...d, stops: [...d.stops, record] } });
    return true;
  },

  removeStop: (index) => {
    const d = get().draft;
    if (d === null || d.saving || index < 0 || index >= d.stops.length) return;
    set({ draft: { ...d, stops: d.stops.filter((_, i) => i !== index) } });
  },

  ask: () => {
    const d = get().draft;
    if (d !== null) set({ draft: { ...d, asking: true } });
  },

  keep: () => {
    const d = get().draft;
    if (d !== null) set({ draft: { ...d, asking: false } });
  },

  discard: () => set({ draft: null }),

  finish: async () => {
    const d = get().draft;
    if (d === null || d.saving || d.stops.length < MARK_LIMITS.stopsMin) return fail("bad_request", "path.draft");
    set({ draft: { ...d, saving: true, refused: null } });
    let answer: Check<CustomPath>;
    try {
      answer = await useMarksStore.getState().createPath([...d.stops], d.name);
    } catch {
      // The store answers a Check and does not throw; a backing that did is read as a failed save.
      answer = fail("backing_failed", "path.create");
    }
    if (answer.ok) {
      set({ draft: null });
      return answer;
    }
    const now = get().draft;
    if (now !== null) set({ draft: { ...now, saving: false, refused: answer.code } });
    return answer;
  },

  toggleHidden: (id) => set((s) => ({ hidden: s.hidden.includes(id) ? s.hidden.filter((h) => h !== id) : [...s.hidden, id] })),

  setHidden: (ids) => set({ hidden: [...ids] }),

  forget: (id) =>
    set((s) => ({ hidden: s.hidden.filter((h) => h !== id), chosen: s.chosen === id ? null : s.chosen, picked: s.picked === id ? null : s.picked })),

  choose: (id) => set({ chosen: id }),

  show: (id) => set({ shown: id }),

  point: (key) => set((s) => (s.pointed === key ? s : { pointed: key })),

  pick: (id) => {
    set({ picked: id });
    if (id === null) return;
    const list = useLeftList.getState();
    list.setSide("paths");
    list.setFolded(false);
  },
}));

/** The path the list shows: the one that was pressed while it is there and on, else the first saved path that is on. */
export function shownPathOf(paths: readonly CustomPath[], hidden: readonly string[], shown: string | null): CustomPath | null {
  const on = paths.filter((p) => !hidden.includes(p.id));
  return on.find((p) => p.id === shown) ?? on[0] ?? null;
}

export function useShownPath(): CustomPath | null {
  const paths = useMarksStore((s) => s.paths);
  const hidden = usePathSession((s) => s.hidden);
  const shown = usePathSession((s) => s.shown);
  return shownPathOf(paths, hidden, shown);
}

/**
 * The picked path while it can be drawn, else null: a saved path that is on, or a path of the data whose
 * line is on and which the filters have left in. The id is kept, so the path is back when it can be.
 */
export function usePickedPath(): CustomPath | null {
  const picked = usePathSession((s) => s.picked);
  const hidden = usePathSession((s) => s.hidden);
  const saved = useMarksStore((s) => s.paths);
  const data = useDataPaths((s) => s.paths);
  const pathKinds = useLayers((s) => s.pathKinds);
  if (picked === null) return null;
  const own = saved.find((p) => p.id === picked);
  if (own) return hidden.includes(own.id) ? null : own;
  return data.find((p) => p.id === picked && lineOn(p, pathKinds, hidden)) ?? null;
}

/** The path that is walked stop by stop: the picked one, else the one the list shows. */
export function useWalkPath(): CustomPath | null {
  const picked = usePickedPath();
  const shown = useShownPath();
  return picked ?? shown;
}

/**
 * The stops whose circles stand over the chart by day: those of the path being drawn, else those of the path
 * that is walked. Null in a low window, where the circles stand on the track.
 */
export function useDayRowStops(): readonly RecordRef[] | null {
  const draft = usePathSession((s) => s.draft);
  const path = useWalkPath();
  const tall = useTallWindow();
  if (!tall) return null;
  return draft !== null && draft.stops.length > 0 ? draft.stops : (path?.stops ?? null);
}
