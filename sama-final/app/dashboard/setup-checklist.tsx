"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LINK_SHARED_EVENT, linkSharedKey } from "@/components/copy-link-button";

type Step = { label: string; done: boolean; href?: string; hint?: string };

// "Getting started" card. Add knowledge and first conversation are real server state.
// There is no server signal for "shared your link", so that step is ticked when a customer
// has already used the link (proof it was shared) or when the owner copied it on this device.
// The parent renders nothing once every step is done.
export default function SetupChecklist({
  businessId,
  hasKnowledge,
  hasConversation,
}: {
  businessId: string;
  hasKnowledge: boolean;
  hasConversation: boolean;
}) {
  const [copiedHere, setCopiedHere] = useState(false);

  useEffect(() => {
    const read = () => {
      try {
        setCopiedHere(window.localStorage.getItem(linkSharedKey(businessId)) === "1");
      } catch {
        setCopiedHere(false);
      }
    };
    read();
    window.addEventListener(LINK_SHARED_EVENT, read);
    return () => window.removeEventListener(LINK_SHARED_EVENT, read);
  }, [businessId]);

  const steps: Step[] = [
    { label: "Add your first product, FAQ, or policy", done: hasKnowledge, href: "/dashboard/knowledge" },
    { label: "Share your link with a customer", done: hasConversation || copiedHere, href: "#your-link" },
    {
      label: "Get your first customer conversation",
      done: hasConversation,
      hint: "It'll appear here as soon as someone messages your AI.",
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="card mb-6 p-5 md:p-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <span className="text-xs uppercase tracking-widest text-ink-muted">Getting started</span>
        <span className="font-mono text-xs text-ink-muted">{doneCount} of {steps.length} done</span>
      </div>
      <ul className="space-y-1">
        {steps.map((step) => (
          <li key={step.label} className="flex min-h-[44px] items-start gap-2.5 py-2 text-sm">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
                step.done ? "bg-teal text-paper" : "border border-line text-transparent"
              }`}
            >
              ✓
            </span>
            <span className="min-w-0">
              {step.href && !step.done ? (
                <Link href={step.href} className="-my-3 block py-3 text-ink underline underline-offset-2">
                  {step.label}
                </Link>
              ) : (
                <span className={step.done ? "text-ink-muted line-through" : "text-ink"}>{step.label}</span>
              )}
              <span className="sr-only">{step.done ? " (done)" : " (not done yet)"}</span>
              {!step.done && step.hint && <span className="mt-0.5 block text-xs text-ink-muted">{step.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
