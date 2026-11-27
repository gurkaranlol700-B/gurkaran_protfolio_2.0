"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * A media query, live. False on the server and during hydration, so the
 * first paint is always the baseline layout; the client switches after.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    [query]
  );
  const get = useCallback(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia(query).matches,
    [query]
  );
  return useSyncExternalStore(subscribe, get, serverFalse);
}

const serverFalse = () => false;
