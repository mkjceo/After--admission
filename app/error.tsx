"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Effects run twice under StrictMode in dev and again if `error` is re-passed: log each error once.
  const loggedRef = useRef<unknown>(null);

  useEffect(() => {
    if (loggedRef.current === error) return;
    loggedRef.current = error;

    try {
      const supabase = createClient();
      supabase
        .from("error_logs")
        .insert({
          source: "client",
          message: error.digest ? `${error.message} [digest:${error.digest}]` : error.message,
          stack: error.stack ?? null,
          path: typeof window !== "undefined" ? window.location.pathname : null,
        })
        .then(
          () => {},
          () => {}
        );
    } catch {
      // Logging must never make an error page worse
    }
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-sm text-center">
        <h1 className="mb-2 text-2xl">Something went wrong</h1>
        <p className="mb-6 text-sm text-ink-muted">
          This has been logged automatically. Try again, or go back to the home page.
        </p>
        <div className="flex justify-center gap-3">
          <button onClick={() => reset()} className="btn-primary">
            Try again
          </button>
          <Link href="/" className="btn-secondary">
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
