"use client";

import { useEffect, useRef } from "react";

// Runs `callback` every `delayMs` while the tab is visible. It stops completely while the
// tab is hidden (no wasted requests on a phone in someone's pocket) and fires once
// immediately when the tab becomes visible again or the device comes back online.
export function useVisibleInterval(callback: () => void | Promise<void>, delayMs: number) {
  const saved = useRef(callback);

  useEffect(() => {
    saved.current = callback;
  }, [callback]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      // A failed poll must never surface as an unhandled rejection; the next tick retries.
      Promise.resolve(saved.current()).catch(() => {});
    };
    const start = () => {
      if (timer === null) timer = setInterval(tick, delayMs);
    };
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        tick();
        start();
      } else {
        stop();
      }
    };
    const onOnline = () => {
      if (document.visibilityState === "visible") tick();
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [delayMs]);
}
