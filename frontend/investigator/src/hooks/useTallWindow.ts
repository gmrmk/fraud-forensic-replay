import { useSyncExternalStore } from "react";

/** The height under which the bar is laid out low: quiet.css has the same number in its media query. */
const TALL = "(min-height: 801px)";
const query = (): MediaQueryList | null => (typeof window.matchMedia === "function" ? window.matchMedia(TALL) : null);

const subscribe = (onChange: () => void): (() => void) => {
  const q = query();
  q?.addEventListener("change", onChange);
  return () => q?.removeEventListener("change", onChange);
};

/** Whether the window is higher than 800 px, so that the bar has room for a row of circles over its chart. */
export const useTallWindow = (): boolean => useSyncExternalStore(subscribe, () => query()?.matches ?? true);
