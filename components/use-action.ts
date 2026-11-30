"use client";

import { useCallback, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/types";

const FALLBACK_ERROR = "Something went wrong. Please try again.";

// Runs a server action that returns ActionResult from a client component.
//  - `isPending` is true for the whole round trip: disable the control with it.
//  - `error` holds the server's message after { ok: false }: show it next to the control.
//  - `onSuccess` runs only on { ok: true }, so inputs are cleared only when the action
//    really worked and are kept (with the error shown) when it did not.
//  - A thrown/rejected action (network drop, expired session) is caught here too, so a
//    failed action can never bubble up to error.tsx.
export function useAction() {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = useCallback((action: () => Promise<ActionResult>, onSuccess?: () => void) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) onSuccess?.();
        else setError(result.error);
      } catch {
        setError(FALLBACK_ERROR);
      }
    });
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { run, isPending, error, setError, clearError };
}
