"use client";

import type { KnowledgeGap } from "@/lib/types";
import { resolveKnowledgeGap } from "@/lib/actions";
import { useAction } from "@/components/use-action";
import ActionError from "@/components/action-error";

function GapRow({ gap }: { gap: KnowledgeGap }) {
  const { run, isPending, error } = useAction();

  return (
    <li className="rounded-sm bg-paper px-3.5 py-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 break-words text-ink">
          {gap.question}
          {gap.occurrences > 1 && (
            <span className="ml-2 font-mono text-xs text-ink-muted">×{gap.occurrences}</span>
          )}
        </span>
        <button
          type="button"
          disabled={isPending}
          onClick={() => run(() => resolveKnowledgeGap(gap.id))}
          className="min-h-[44px] shrink-0 px-2 text-xs text-ink-muted underline underline-offset-2 hover:text-ink disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Mark resolved"}
        </button>
      </div>
      <ActionError message={error} className="pb-1" />
    </li>
  );
}

export default function KnowledgeGapsList({ gaps }: { gaps: KnowledgeGap[] }) {
  return (
    <div className="card mb-6 p-5 md:p-6">
      <span className="mb-1 block text-xs uppercase tracking-widest text-gold">Knowledge gaps</span>
      <p className="mb-4 text-sm text-ink-muted">
        Questions your AI couldn't confidently answer. Add the answer below, then mark it resolved.
      </p>
      <ul className="space-y-2">
        {gaps.map((g) => (
          <GapRow key={g.id} gap={g} />
        ))}
      </ul>
    </div>
  );
}
