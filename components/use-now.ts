"use client";

import { useEffect, useState } from "react";

// Returns the current time in ms, or null until the component has mounted on the client.
// Anything that depends on the viewer's clock or timezone ("5 min ago", "2:05 PM") should
// render nothing while this is null, so server HTML and first client render always match.
export function useNow(intervalMs = 30_000): number | null {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
