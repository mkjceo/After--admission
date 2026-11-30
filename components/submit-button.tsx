"use client";

import { useFormStatus } from "react-dom";

export default function SubmitButton({
  children,
  pendingText,
  className = "btn-primary w-full",
  disabled = false,
}: {
  children: React.ReactNode;
  pendingText: string;
  className?: string;
  // Lets a parent hold the button while something else is busy (e.g. an image upload).
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={`${className} min-h-[44px]`}
    >
      {pending ? (
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-paper/40 border-t-paper" />
          {pendingText}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
