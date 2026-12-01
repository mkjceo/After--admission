"use client";

import { useEffect, useRef, useState } from "react";

// Two-step delete without window.confirm. The button first turns into "Delete? Yes / Cancel";
// nothing is deleted until "Yes" is pressed. Focus moves to "Cancel" (the safe choice) when the
// question appears, and Escape cancels.
export default function ConfirmDeleteButton({
  onConfirm,
  pending,
  itemName,
  label = "Delete",
  prompt = "Delete?",
  pendingLabel = "Deleting...",
  triggerClassName = "btn-secondary min-h-[44px] flex-1 px-4 text-xs text-ink-muted sm:flex-none",
}: {
  onConfirm: () => void;
  pending: boolean;
  // Used in the accessible names, e.g. "Delete Ankara jumpsuit".
  itemName: string;
  label?: string;
  prompt?: string;
  pendingLabel?: string;
  triggerClassName?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus();
    } else if (wasConfirming.current) {
      // Cancelled or confirmed: hand focus back so keyboard users are not dropped on <body>.
      triggerRef.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming]);

  if (!confirming) {
    return (
      <button
        ref={triggerRef}
        type="button"
        disabled={pending}
        onClick={() => setConfirming(true)}
        aria-label={`${label} ${itemName}`}
        className={triggerClassName}
      >
        {pending ? pendingLabel : label}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={`${prompt} ${itemName}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") setConfirming(false);
      }}
      className="flex flex-1 items-center gap-2 sm:flex-none"
    >
      <span className="text-xs font-medium text-ink">{prompt}</span>
      <button
        type="button"
        onClick={() => {
          setConfirming(false);
          onConfirm();
        }}
        aria-label={`Yes, ${label.toLowerCase()} ${itemName}`}
        className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-red-200 bg-red-50 px-4 text-xs font-medium text-red-700 hover:bg-red-100"
      >
        Yes
      </button>
      <button
        ref={cancelRef}
        type="button"
        onClick={() => setConfirming(false)}
        className="btn-secondary min-h-[44px] px-4 text-xs"
      >
        Cancel
      </button>
    </div>
  );
}
