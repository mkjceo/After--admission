"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/lib/types";

const FALLBACK_ERROR = "Something went wrong. Please try again.";

// Runs a server action that returns ActionResult from a client component.
//  - `isPending` is true for the whole round trip: disable the control with it.
//  - `error` holds the server's message after { ok: false }: show it next to the control.
//  - `onSuccess` runs only on { ok: true }, so inputs are cleared only when the action
//    really worked and are kept (with the error shown) when it did not.
//  - A thrown/rejected action (network drop, expired session) is caught here too, so a
//    failed action can never bubble up to error.tsx.
//
// React 18 note: `startTransition` only accepts a synchronous callback, and the pending flag
// of `useTransition` stops tracking at the first `await`. So this hook owns its own pending
// state and clears it in `finally`. (Next already wraps every server action call in its own
// transition, so the page still refreshes after revalidatePath.)
export function useAction() {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A ref (not state) so a second tap in the same frame, before React has re-rendered the
  // disabled button, is still ignored.
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback((action: () => Promise<ActionResult>, onSuccess?: () => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setIsPending(true);

    void (async () => {
      try {
        const result = await action();
        if (result.ok) onSuccess?.();
        else if (mounted.current) setError(result.error);
      } catch {
        if (mounted.current) setError(FALLBACK_ERROR);
      } finally {
        inFlight.current = false;
        if (mounted.current) setIsPending(false);
      }
    })();
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { run, isPending, error, setError, clearError };
}
