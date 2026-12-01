"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

// An installed PWA has no browser reload button, so pages that say "refresh in a few
// seconds" need a real control for it.
export default function RefreshButton({ className = "btn-secondary" }: { className?: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => router.refresh())}
      className={`${className} min-h-[44px]`}
    >
      {isPending ? "Refreshing..." : "Refresh now"}
    </button>
  );
}
