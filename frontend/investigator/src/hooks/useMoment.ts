// How this page writes a moment: by the clock's switch (12 or 24 hour). One hook, so every place that
// prints a time agrees and follows a change of it.
import { useCallback } from "react";
import { useClockForm } from "../store/clock-form";
import { moment, stamp, type TimeForm } from "../lib/time-words";

const formOf = (h24: boolean): TimeForm => (h24 ? "24h" : "12h");

export const useTimeForm = (): TimeForm => formOf(useClockForm((s) => s.h24));

/** The form at this moment, for a handler that lives outside the page's render. */
export const timeFormNow = (): TimeForm => formOf(useClockForm.getState().h24);

/** The printer itself. It keeps its identity while the form holds, so a memoised part can take it. */
export function useMoment(): (ms: number) => string {
  const form = useTimeForm();
  return useCallback((ms: number) => moment(ms, form), [form]);
}

/** The printer of a stored value (`stamp`), in the form of the clock's switch. */
export function useStamp(): (value: string) => string {
  const form = useTimeForm();
  return useCallback((value: string) => stamp(value, form), [form]);
}
