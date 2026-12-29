// The page and its filters stand after the # of the address, so a view survives a refresh and can be shared.
import { useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export function useRoute(): { page: string; params: URLSearchParams } {
  const [page, query] = useSyncExternalStore(subscribe, () => window.location.hash).slice(1).split("?");
  return { page, params: new URLSearchParams(query) };
}

// Typing in a filter rewrites the current entry, so that Back leaves the page and does not undo letters.
export function setParams(page: string, params: URLSearchParams): void {
  const query = params.toString();
  window.location.replace(`#${page}${query ? `?${query}` : ""}`);
  // A browser raises this itself, but not before the next task; the field must not lag behind the typing.
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
