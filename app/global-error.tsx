"use client";

import { useEffect, useRef } from "react";

// Catches errors severe enough to crash the root layout itself. Kept dependency-free
// and style-free (no Tailwind) since this can render before the app's own styles do.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Log each error once (StrictMode double-runs effects in dev).
  const loggedRef = useRef<unknown>(null);

  useEffect(() => {
    if (loggedRef.current === error) return;
    loggedRef.current = error;

    try {
      fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/error_logs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        },
        body: JSON.stringify({
          source: "client",
          message: error.digest ? `${error.message} [digest:${error.digest}]` : error.message,
          stack: error.stack ?? null,
          path: typeof window !== "undefined" ? window.location.pathname : null,
        }),
      }).catch(() => {});
    } catch {
      // Logging must never make an error page worse
    }
  }, [error]);

  const button = {
    padding: "0.6rem 1.4rem",
    borderRadius: "8px",
    border: "1px solid #14213D",
    fontSize: "1rem",
    textDecoration: "none",
    cursor: "pointer",
  } as const;

  return (
    <html lang="en">
      <body style={{ fontFamily: "sans-serif" }}>
        <main
          style={{
            display: "flex",
            minHeight: "100vh",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 1.5rem",
          }}
        >
          <div style={{ textAlign: "center" }}>
            <h1>Something went wrong</h1>
            <p style={{ color: "#5B6478", marginBottom: "1.5rem" }}>
              This has been logged automatically.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: "0.75rem" }}>
              <button onClick={() => reset()} style={{ ...button, background: "#14213D", color: "#FBF9F4" }}>
                Try again
              </button>
              {/* Plain link on purpose: the root layout is broken, so do a full page load. */}
              <a href="/" style={{ ...button, background: "transparent", color: "#14213D" }}>
                Go home
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
