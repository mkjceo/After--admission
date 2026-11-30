"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CustomerMessage } from "@/lib/types";
import { sendOwnerReply } from "@/lib/actions";
import { safeHref } from "@/lib/validation";
import { createClient } from "@/lib/supabase/client";
import LinkifiedText from "@/components/linkified-text";
import ActionError from "@/components/action-error";
import { customerLabel } from "@/components/customer-label";
import { formatMessageTime } from "@/components/time-format";
import { useAction } from "@/components/use-action";
import { useNow } from "@/components/use-now";
import { useVisibleInterval } from "@/components/use-visible-interval";

// useLayoutEffect warns during server rendering; this file is server-rendered once.
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const SENDER_STYLE: Record<CustomerMessage["sender"], string> = {
  customer: "bg-white border border-line",
  ai: "bg-teal-dim",
  owner: "bg-ink text-paper",
};

const SENDER_LABEL: Record<CustomerMessage["sender"], string> = {
  customer: "",
  ai: "AI · ",
  owner: "You · ",
};

const NEAR_BOTTOM_PX = 96;
const POLL_MS = 4000;

// Add messages we don't have yet (by id), keep the thread in chronological order.
function mergeMessages(prev: CustomerMessage[], incoming: CustomerMessage[]): CustomerMessage[] {
  if (incoming.length === 0) return prev;
  const known = new Set(prev.map((m) => m.id));
  const fresh: CustomerMessage[] = [];
  for (const m of incoming) {
    if (!known.has(m.id)) {
      known.add(m.id);
      fresh.push(m);
    }
  }
  if (fresh.length === 0) return prev;
  return [...prev, ...fresh].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

// The parent renders this with key={conversationId}, so switching customers remounts it:
// the typed draft, the scroll position and the "new messages" counter can never carry over.
export default function ConversationDetail({
  conversationId,
  businessId,
  customerRef,
  messages: initialMessages,
}: {
  conversationId: string;
  businessId: string;
  customerRef: string;
  messages: CustomerMessage[];
}) {
  const [messages, setMessages] = useState<CustomerMessage[]>(initialMessages);
  const [reply, setReply] = useState("");
  const [live, setLive] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const { run, isPending, error } = useAction();
  const now = useNow(60_000);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const isFirstLayout = useRef(true);
  const seenCount = useRef(initialMessages.length);
  const latestCreatedAt = useRef<string | null>(null);
  const pollInFlight = useRef(false);

  const addMessages = useCallback((incoming: CustomerMessage[]) => {
    setMessages((prev) => mergeMessages(prev, incoming));
  }, []);

  // A server re-render (e.g. after replying) can hand us newer messages: merge, never replace.
  useEffect(() => {
    addMessages(initialMessages);
  }, [initialMessages, addMessages]);

  useEffect(() => {
    latestCreatedAt.current = messages.length ? messages[messages.length - 1].created_at : null;
  }, [messages]);

  // Stick to the newest message only if the reader is already at (or near) the bottom.
  // If they scrolled up to read history, don't yank them down: count what arrived instead.
  useIsoLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const added = messages.length - seenCount.current;
    seenCount.current = messages.length;

    if (isFirstLayout.current) {
      isFirstLayout.current = false;
      el.scrollTop = el.scrollHeight;
      return;
    }
    if (added <= 0) return;
    if (nearBottom.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else setUnseen((n) => n + added);
  }, [messages]);

  function handleScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    nearBottom.current = near;
    if (near) setUnseen(0);
  }

  function jumpToLatest() {
    const el = scrollerRef.current;
    if (!el) return;
    nearBottom.current = true;
    setUnseen(0);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }

  // A photo that finishes loading grows the thread; keep the bottom in view if we were there.
  function keepPinned() {
    const el = scrollerRef.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }

  // Instant path: Supabase Realtime, when it delivers.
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
        .channel(`conversation-${conversationId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "customer_messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          (payload) => addMessages([payload.new as CustomerMessage])
        )
        .subscribe((status) => {
          if (!cancelled) setLive(status === "SUBSCRIBED");
        });
    }

    setup();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [conversationId, addMessages]);

  // Guaranteed path: ask only for messages at or after the newest one we already have, not
  // the whole thread. ">=" rather than ">" because messages written in one batch can share a
  // created_at; the id dedupe in mergeMessages makes the overlap free. Paused while hidden.
  const poll = useCallback(async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    try {
      const supabase = createClient();
      let query = supabase.from("customer_messages").select("*").eq("conversation_id", conversationId);
      const since = latestCreatedAt.current;
      if (since) query = query.gte("created_at", since);
      const { data } = await query.order("created_at", { ascending: true });
      if (data && data.length > 0) addMessages(data as CustomerMessage[]);
    } finally {
      pollInFlight.current = false;
    }
  }, [conversationId, addMessages]);

  useVisibleInterval(poll, POLL_MS);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const content = reply.trim();
    if (!content || isPending) return;
    nearBottom.current = true; // our own reply should scroll into view
    run(
      () => sendOwnerReply(conversationId, businessId, content),
      () => {
        setReply("");
        void poll(); // show our reply now instead of waiting for the next tick
      }
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line bg-white px-2 md:mb-2 md:border-0 md:bg-transparent md:px-0">
        <Link
          href="/dashboard/conversations"
          aria-label="Back to conversations"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-paper md:hidden"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <h2 className="min-w-0 flex-1 truncate text-base text-ink">{customerLabel(customerRef)}</h2>
        <span className="flex shrink-0 items-center gap-1.5 pr-2 text-xs text-ink-muted md:pr-0">
          <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-teal" : "bg-gold"}`} />
          {live ? "Live" : "Updating"}
        </span>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex h-full flex-col gap-3 overflow-y-auto bg-paper p-4 md:rounded-lg md:border md:border-line"
        >
          {messages.length === 0 && <p className="text-sm text-ink-muted">No messages in this conversation yet.</p>}
          {messages.map((m) => {
            const own = m.sender === "owner";
            const imageHref = safeHref(m.image_url ?? "");
            return (
              <div
                key={m.id}
                className={`flex max-w-[85%] flex-col md:max-w-[75%] ${own ? "items-end self-end" : "items-start self-start"}`}
              >
                <div className={`min-w-0 max-w-full rounded-md px-3.5 py-2.5 text-sm ${SENDER_STYLE[m.sender]}`}>
                  {imageHref && (
                    <a
                      href={imageHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`block ${m.content ? "mb-2" : ""}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageHref}
                        alt="Attached photo"
                        loading="lazy"
                        onLoad={keepPinned}
                        className="h-44 w-full rounded-sm object-cover"
                      />
                    </a>
                  )}
                  {m.content && <LinkifiedText text={m.content} className="block break-words" />}
                </div>
                <span className="mt-1 min-h-[1rem] px-1 text-[11px] text-ink-muted">
                  {SENDER_LABEL[m.sender]}
                  {now !== null ? formatMessageTime(m.created_at, now) : ""}
                </span>
              </div>
            );
          })}
        </div>

        {unseen > 0 && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 right-3 flex min-h-[44px] items-center rounded-full bg-ink px-4 text-xs font-medium text-paper shadow-md"
          >
            ↓ {unseen} new
          </button>
        )}
      </div>

      <form
        className="shrink-0 border-t border-line bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:mt-3 md:border-0 md:bg-transparent md:p-0"
        onSubmit={handleSubmit}
      >
        <div className="flex gap-2">
          <input
            className="field-input min-h-[44px] min-w-0 flex-1"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply to this customer"
            aria-label="Reply to this customer"
            enterKeyHint="send"
            autoComplete="off"
          />
          <button type="submit" disabled={isPending || !reply.trim()} className="btn-primary min-h-[44px] shrink-0">
            {isPending ? "Sending..." : "Send"}
          </button>
        </div>
        <ActionError message={error} className="mt-2" />
      </form>
    </div>
  );
}
