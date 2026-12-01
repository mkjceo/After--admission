"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConversationStatus, CustomerConversation, CustomerMessage } from "@/lib/types";
import { handBackToAi, resolveConversation, sendOwnerReply } from "@/lib/actions";
import { safeHref } from "@/lib/validation";
import { createClient } from "@/lib/supabase/client";
import LinkifiedText from "@/components/linkified-text";
import ActionError from "@/components/action-error";
import { customerLabel } from "@/components/customer-label";
import { formatMessageTime } from "@/components/time-format";
import { useAction } from "@/components/use-action";
import { useNow } from "@/components/use-now";
import { useVisibleInterval } from "@/components/use-visible-interval";
import { conversationBadge, MESSAGES_PAGE_SIZE } from "./conversation-shared";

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
// Upper bound for one poll after a long gap (tab hidden for an hour on a busy chat).
const POLL_BATCH = 200;

// The two fields that decide who is answering: status, and whether the AI is held back.
type ConversationControl = Pick<CustomerConversation, "status" | "ai_paused">;

function isControl(row: unknown): row is ConversationControl {
  const r = row as Partial<ConversationControl> | null;
  return (
    !!r &&
    (r.status === "open" || r.status === "handed_off" || r.status === "resolved") &&
    typeof r.ai_paused === "boolean"
  );
}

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
  initialStatus,
  initialAiPaused,
  messages: initialMessages,
  hasEarlier: initialHasEarlier,
}: {
  conversationId: string;
  businessId: string;
  customerRef: string;
  initialStatus: ConversationStatus;
  initialAiPaused: boolean;
  messages: CustomerMessage[];
  // True when the server stopped at its page size, so older messages may exist.
  hasEarlier: boolean;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<CustomerMessage[]>(initialMessages);
  const [reply, setReply] = useState("");
  const [live, setLive] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [convo, setConvo] = useState<ConversationControl>({ status: initialStatus, ai_paused: initialAiPaused });
  const [acting, setActing] = useState<"handback" | "resolve" | null>(null);
  const [hasEarlier, setHasEarlier] = useState(initialHasEarlier);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState<string | null>(null);
  // Two separate action states: sending a reply and the Hand back / Mark resolved buttons
  // each show their own pending state and their own error.
  const { run, isPending, error } = useAction();
  const control = useAction();
  const now = useNow(60_000);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const isFirstLayout = useRef(true);
  const seenCount = useRef(initialMessages.length);
  const latestCreatedAt = useRef<string | null>(null);
  const pollInFlight = useRef(false);
  const messagesRef = useRef<CustomerMessage[]>(initialMessages);
  // Scroll position taken just before older messages are added above, so the reader stays
  // on the message they were looking at.
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  // Bumped by every write to `convo` that did not come from a fetch. A fetch only applies if
  // nothing newer happened since it started, so a slow, stale answer can never undo a button
  // press or a Realtime update.
  const convoSeq = useRef(0);

  const addMessages = useCallback((incoming: CustomerMessage[]) => {
    setMessages((prev) => mergeMessages(prev, incoming));
  }, []);

  // A server re-render (e.g. after replying) can hand us newer messages: merge, never replace.
  useEffect(() => {
    addMessages(initialMessages);
  }, [initialMessages, addMessages]);

  useEffect(() => {
    messagesRef.current = messages;
    latestCreatedAt.current = messages.length ? messages[messages.length - 1].created_at : null;
  }, [messages]);

  // Status / ai_paused as the single source of truth for the banner, the badge and the buttons.
  const setControl = useCallback((next: ConversationControl) => {
    convoSeq.current += 1;
    setConvo((prev) => (prev.status === next.status && prev.ai_paused === next.ai_paused ? prev : next));
  }, []);

  const refreshControl = useCallback(async () => {
    const ticket = ++convoSeq.current;
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from("customer_conversations")
        .select("status, ai_paused")
        .eq("id", conversationId)
        .eq("business_id", businessId)
        .maybeSingle();
      if (!isControl(data) || ticket !== convoSeq.current) return;
      setConvo((prev) => (prev.status === data.status && prev.ai_paused === data.ai_paused ? prev : data));
    } catch {
      // The next poll tries again.
    }
  }, [conversationId, businessId]);

  useEffect(() => {
    if (!control.isPending) setActing(null);
  }, [control.isPending]);

  // Stick to the newest message only if the reader is already at (or near) the bottom.
  // If they scrolled up to read history, don't yank them down: count what arrived instead.
  useIsoLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const added = messages.length - seenCount.current;
    seenCount.current = messages.length;

    // Older messages were just added above: keep the reader where they were, and do not count
    // them as "new".
    const anchor = prependAnchor.current;
    if (anchor) {
      prependAnchor.current = null;
      el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
      return;
    }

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
        // The banner must follow the conversation row: another tab, a teammate, or the AI
        // handing the chat off can change it while this thread is open.
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "customer_conversations",
            filter: `id=eq.${conversationId}`,
          },
          (payload) => {
            if (isControl(payload.new)) setControl({ status: payload.new.status, ai_paused: payload.new.ai_paused });
          }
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
  }, [conversationId, addMessages, setControl]);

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
      // The conversation row is read on the same tick, so Hand back / Mark resolved done
      // elsewhere show up here even when Realtime is not delivering.
      const [{ data }] = await Promise.all([
        query.order("created_at", { ascending: true }).limit(POLL_BATCH),
        refreshControl(),
      ]);
      if (data && data.length > 0) addMessages(data as CustomerMessage[]);
    } finally {
      pollInFlight.current = false;
    }
  }, [conversationId, addMessages, refreshControl]);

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
        // Replying puts the owner in charge: the AI is paused and the chat is handed off.
        // Show that straight away; the poll below then confirms it from the database.
        setControl({ status: "handed_off", ai_paused: true });
        void poll(); // show our reply now instead of waiting for the next tick
        router.refresh(); // and bring the list's badge up to date
      }
    );
  }

  function handleHandBack() {
    setActing("handback");
    control.run(
      () => handBackToAi(conversationId, businessId),
      () => {
        setControl({ status: "open", ai_paused: false });
        router.refresh();
      }
    );
  }

  function handleResolve() {
    setActing("resolve");
    control.run(
      () => resolveConversation(conversationId, businessId),
      () => {
        setControl({ status: "resolved", ai_paused: false });
        router.refresh();
      }
    );
  }

  async function loadEarlier() {
    const oldest = messagesRef.current[0];
    if (!oldest || loadingEarlier) return;
    setLoadingEarlier(true);
    setEarlierError(null);
    try {
      const supabase = createClient();
      // "<=" (not "<"): messages written together can share a created_at. The id check below
      // drops the ones we already have.
      const { data, error: loadError } = await supabase
        .from("customer_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .lte("created_at", oldest.created_at)
        .order("created_at", { ascending: false })
        .limit(MESSAGES_PAGE_SIZE);
      if (loadError) throw loadError;
      const rows = (data ?? []) as CustomerMessage[];
      const known = new Set(messagesRef.current.map((m) => m.id));
      const fresh = rows.filter((m) => !known.has(m.id));
      setHasEarlier(rows.length >= MESSAGES_PAGE_SIZE && fresh.length > 0);
      if (fresh.length > 0) {
        const el = scrollerRef.current;
        prependAnchor.current = el ? { height: el.scrollHeight, top: el.scrollTop } : null;
        addMessages(fresh);
      }
    } catch {
      setEarlierError("Couldn't load earlier messages. Please try again.");
    } finally {
      setLoadingEarlier(false);
    }
  }

  const badge = conversationBadge(convo);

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

      {/* Who is answering this chat right now, and the way to end it. */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-white px-4 py-2 md:mb-2 md:border-0 md:bg-transparent md:px-0 md:py-0">
        <span
          className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] ${badge.className}`}
          aria-label={`Conversation status: ${badge.label}`}
        >
          {badge.label}
        </span>
        {convo.status !== "resolved" && (
          <button
            type="button"
            onClick={handleResolve}
            disabled={control.isPending}
            className="btn-secondary min-h-[44px] px-4 text-xs"
          >
            {acting === "resolve" ? "Saving..." : "Mark resolved"}
          </button>
        )}
      </div>

      {convo.ai_paused && (
        <div
          role="status"
          className="flex shrink-0 flex-col gap-2 border-b border-gold/40 bg-gold-dim px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 md:mb-2 md:rounded-lg md:border"
        >
          <p className="text-sm font-medium text-ink">You are handling this chat. The AI is paused.</p>
          <button
            type="button"
            onClick={handleHandBack}
            disabled={control.isPending}
            className="btn-primary min-h-[44px] w-full shrink-0 sm:w-auto"
          >
            {acting === "handback" ? "Handing back..." : "Hand back to AI"}
          </button>
        </div>
      )}
      <ActionError message={control.error} className="shrink-0 px-4 py-1 md:px-0" />

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex h-full flex-col gap-3 overflow-y-auto bg-paper p-4 md:rounded-lg md:border md:border-line"
        >
          {hasEarlier && (
            <button
              type="button"
              onClick={loadEarlier}
              disabled={loadingEarlier}
              className="btn-secondary min-h-[44px] shrink-0 self-center px-4 text-xs"
            >
              {loadingEarlier ? "Loading..." : "Load earlier messages"}
            </button>
          )}
          <ActionError message={earlierError} className="shrink-0 text-center" />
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
            maxLength={2000}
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
