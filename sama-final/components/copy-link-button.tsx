"use client";

import { useState } from "react";

export const LINK_SHARED_EVENT = "sama-link-shared";

export function linkSharedKey(businessId: string) {
  return `sama-link-shared:${businessId}`;
}

// Copies the customer-facing AI link. Doing so is what marks the "Share your link"
// onboarding step as done on this device.
export default function CopyLinkButton({ url, businessId }: { url: string; businessId: string }) {
  const [label, setLabel] = useState("Copy link");

  function markShared() {
    try {
      window.localStorage.setItem(linkSharedKey(businessId), "1");
    } catch {
      // Private mode / storage blocked: the step just stays unticked, nothing breaks.
    }
    window.dispatchEvent(new Event(LINK_SHARED_EVENT));
  }

  async function handleClick() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setLabel("Copied");
      } else if (typeof navigator.share === "function") {
        await navigator.share({ url });
      } else {
        throw new Error("no clipboard");
      }
      markShared();
    } catch (err) {
      // Closing the native share sheet rejects with AbortError: not a failure, not a share.
      if (err instanceof DOMException && err.name === "AbortError") return;
      setLabel("Couldn't copy - select the link above");
    }
    setTimeout(() => setLabel("Copy link"), 2500);
  }

  return (
    <button type="button" onClick={handleClick} className="btn-secondary mt-3 min-h-[44px] w-full sm:w-auto">
      {label}
    </button>
  );
}
