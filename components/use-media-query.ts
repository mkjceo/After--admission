"use client";

import { useCallback, useSyncExternalStore } from "react";

// Subscribes to a CSS media query. `serverValue` is what the server render (and the very
// first hydration pass) uses; React corrects it right after hydration if the real answer
// differs, without a hydration-mismatch error.
export function useMediaQuery(query: string, serverValue = true): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query]
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue
  );
}
