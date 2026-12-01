"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CustomerConversation } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { customerLabel } from "@/components/customer-label";
import { timeAgo } from "@/components/time-format";
import { useNow } from "@/components/use-now";
import { useVisibleInterval } from "@/components/use-visible-interval";
import ActionError from "@/components/action-error";
import { CONVERSATION_COLUMNS, CONVERSATIONS_PAGE_SIZE, conversationBadge } from "./conversation-shared";

const POLL_MS = 8000;

function byUpdatedDesc(a: CustomerConversation, b: CustomerConversation) {
  return Date.parse(b.updated_at) - Date.parse(a.updated_at);
}

// Upsert by id, never drop a row we already have, newest activity first.
function merge(prev: CustomerConversation[], incoming: CustomerConversation[]): CustomerConversation[] {
  if (incoming.length === 0) return prev;
  const byId = new Map(prev.map((c) => [c.id, c] as const));
  for (const c of incoming) {
    const existing = byId.get(c.id);
    // An older copy (e.g. a slow poll landing after a Realtime update) must not win.
    if (!existing || Date.parse(c.updated_at) >= Date.parse(existing.updated_at)) byId.set(c.id, c);
  }
  return Array.from(byId.values()).sort(byUpdatedDesc);
}

export default function ConversationList({
  businessId,
  initial,
  highlightId,
}: {
  businessId: string;
  initial: CustomerConversation[];
  highlightId: string | null;
}) {
  const [conversations, setConversations] = useState<CustomerConversation[]>(() => [...initial].sort(byUpdatedDesc));
  // A full first page means there may be older conversations to load.
  const [hasMore, setHasMore] = useState(initial.length >= CONVERSATIONS_PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const now = useNow(30_000);

  const latest = useRef(conversations);
  useEffect(() => {
    latest.current = conversations;
  }, [conversations]);

  // Fresh server data (after a router refresh or a server action) is merged in, not swapped in.
  useEffect(() => {
    setConversations((prev) => merge(prev, initial));
  }, [initial]);

  // Instant path: Realtime. Requires customer_conversations to be in the supabase_realtime
  // publication and readable by the signed-in member under RLS.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function setup() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled) return;
      if (session?.access_token) supabase.realtime.setAuth(session.access_token);

      channel = supabase
        .channel(`conversations-${businessId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "customer_conversations", filter: `business_id=eq.${businessId}` },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const gone = (payload.old as Partial<CustomerConversation>).id;
              if (gone) setConversations((prev) => prev.filter((c) => c.id !== gone));
              return;
            }
            setConversations((prev) => merge(prev, [payload.new as CustomerConversation]));
          }
        )
        .subscribe();
    }

    setup();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [businessId]);

  // Guaranteed path: poll the most recently active conversations (the same window the server
  // page loads). Paused while the tab is hidden. It is a full re-read of those rows (not
  // "changed since"), because a status or ai_paused change does not bump updated_at. Rows are
  // merged by id, so older conversations already loaded with "Show older" are never dropped.
  const poll = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("customer_conversations")
      .select(CONVERSATION_COLUMNS)
      .eq("business_id", businessId)
      .order("updated_at", { ascending: false })
      .limit(CONVERSATIONS_PAGE_SIZE);
    if (data) setConversations((prev) => merge(prev, data as CustomerConversation[]));
  }, [businessId]);

  useVisibleInterval(poll, POLL_MS);

  // Older conversations on request. "<=" rather than "<" because several rows can share one
  // updated_at; the merge by id makes the overlap free.
  async function loadMore() {
    const oldest = latest.current[latest.current.length - 1];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("customer_conversations")
        .select(CONVERSATION_COLUMNS)
        .eq("business_id", businessId)
        .lte("updated_at", oldest.updated_at)
        .order("updated_at", { ascending: false })
        .limit(CONVERSATIONS_PAGE_SIZE);
      if (error) throw error;
      const rows = (data ?? []) as CustomerConversation[];
      const known = new Set(latest.current.map((c) => c.id));
      const fresh = rows.filter((c) => !known.has(c.id));
      setConversations((prev) => merge(prev, rows));
      setHasMore(rows.length >= CONVERSATIONS_PAGE_SIZE && fresh.length > 0);
    } catch {
      setLoadError("Couldn't load older conversations. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  if (conversations.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        No customer conversations yet. Once your AI link is shared, they'll show up here.
      </p>
    );
  }

  return (
    <>
      <ul className="space-y-2">
        {conversations.map((c) => {
          const active = c.id === highlightId;
          const badge = conversationBadge(c);
          return (
            <li key={c.id}>
              <Link
                href={`/dashboard/conversations?id=${c.id}`}
                aria-current={active ? "page" : undefined}
                className={`block min-h-[44px] rounded-md border bg-white px-3.5 py-3 text-sm ${
                  active ? "border-ink/30" : "border-line"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-ink">{customerLabel(c.customer_ref)}</span>
                  <span className={`shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-[10px] ${badge.className}`}>
                    {badge.label}
                  </span>
                </div>
                {/* Empty until mounted: relative time depends on the viewer's clock. */}
                <span className="block min-h-[1rem] text-xs text-ink-muted">
                  {now !== null ? timeAgo(c.updated_at, now) : ""}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <div className="mt-3">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="btn-secondary min-h-[44px] w-full text-xs"
          >
            {loadingMore ? "Loading..." : "Show older conversations"}
          </button>
          <ActionError message={loadError} className="mt-2" />
        </div>
      )}
    </>
  );
}
