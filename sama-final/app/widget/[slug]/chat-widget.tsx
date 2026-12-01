"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import LinkifiedText from "@/components/linkified-text";
import BusinessProfilePanel from "./business-profile-panel";
import { computeDHash } from "@/lib/perceptual-hash";

type Sender = "customer" | "ai" | "owner";

// What we render. Every message always has a unique string id (see mergeMessages).
type ChatMessage = {
  id: string;
  sender: Sender;
  content: string;
  image_url?: string | null;
  // From the send response's `quick_replies` field (or, for old stored messages, a legacy trailing
  // QUICK_REPLIES:[...] tag); absent/empty means none.
  quickReplies?: string[];
};

// What arrives from the server / the send response. `replaces` is client-only: the temp id
// of the optimistic bubble this message is the server copy of.
type IncomingMessage = {
  id?: string | number | null;
  sender: Sender;
  content?: string | null;
  image_url?: string | null;
  replaces?: string;
  quickReplies?: string[];
};

type BusinessLink = { id: string; label: string; url: string; description: string | null };

const CHAT_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/chat`;
const POLL_MIN_MS = 3000;
const POLL_MAX_MS = 15000;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_TEXTAREA_LINES = 4;
const MAX_QUICK_REPLIES = 4;

const GREETING_ID = "greeting";
const TEMP_PREFIX = "temp-"; // optimistic customer bubble, not yet confirmed by the server
const LOCAL_PREFIX = "local-"; // client-only bubble (error notices, replies the server gave no id for)

// A 5xx/gateway/rate-limit answer says nothing about whether the conversation still exists.
// (500 is included: a server hiccup must not make the widget forget a perfectly good conversation.)
const TRANSIENT_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

// Error codes the chat function returns as { error: "<code>" }
const ERR_CONVERSATION_NOT_FOUND = "conversation_not_found";
const ERR_RATE_LIMITED = "rate_limited";
const ERR_MESSAGE_TOO_LONG = "message_too_long";
const ERR_IMAGE_TOO_LARGE = "image_too_large";
const ERR_INVALID_IMAGE = "invalid_image";

const NOTICE_GENERIC = "Sorry, something went wrong. Please try again.";
const NOTICE_RATE_LIMITED = "You're sending messages quickly. Please wait a few minutes and try again.";
const NOTICE_TOO_LONG = "That message is too long. Please shorten it and try again.";
const NOTICE_IMAGE_TOO_LARGE = "That photo is too large even after shrinking it. Please try a different one.";
const NOTICE_INVALID_IMAGE = "That file couldn't be sent as a photo. Please try a different image.";
const NOTICE_AI_UNAVAILABLE = "Sorry, we couldn't get a reply just now. Your message was received. Please try again in a moment.";

const HEADER_STATUS_AI = "Usually replies instantly";
const HEADER_STATUS_HUMAN = "A team member is replying";

// Kept comfortably under the server's 4MB storage limit, since base64 text is ~33% bigger
// than the original bytes.
const MAX_IMAGE_DIMENSION = 1280; // longest side, in pixels, after resizing
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024; // reject an original file bigger than this outright
const IMAGE_JPEG_QUALITY = 0.82;

// Resizes/compresses an image file in the browser to a small JPEG data URL, so a phone photo
// (often 3-8MB) never has to travel anywhere near that size. Returns null if the browser
// can't decode the file as an image, or if the result is still too big to send.
async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; hash: string | null } | null> {
  if (!file.type.startsWith("image/")) return null;
  if (file.size > MAX_RAW_IMAGE_BYTES) return null;

  let bitmap: ImageBitmap;
  try {
    // imageOrientation: "from-image" applies the photo's own EXIF rotation, so a phone photo
    // taken in portrait doesn't come out sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }

  // Computed from the original decoded photo, before any resizing here, matching how a
  // business's product photo is hashed on upload (see image-upload-field.tsx).
  const hash = computeDHash(bitmap);

  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return null;
  }
  // JPEG has no transparency: paint white first so a transparent PNG doesn't turn black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL("image/jpeg", IMAGE_JPEG_QUALITY);
  // Rough byte size of the base64 payload; bail out rather than sending something the server
  // will just reject anyway.
  const approxBytes = Math.round((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75);
  if (approxBytes > 4 * 1024 * 1024) return null;
  return { dataUrl, hash };
}

/* ------------------------------------------------------------------ ids */

function uid(): string {
  try {
    if (typeof crypto !== "undefined") {
      // randomUUID only exists in secure contexts / newer browsers
      if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
      if (typeof crypto.getRandomValues === "function") {
        const b = crypto.getRandomValues(new Uint8Array(16));
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
      }
    }
  } catch {
    // fall through to the Math.random path
  }
  // UUID-v4-shaped, so it is also safe if the backend column is typed uuid
  let t = Date.now();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (t + Math.random() * 16) % 16 | 0;
    t = Math.floor(t / 16);
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* -------------------------------------------------------------- storage */

// localStorage can throw on access (blocked cookies, private modes, sandboxed embeds).
// Everything is mirrored in memory so the widget keeps working for the life of the page.
const memoryStore = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    const value = window.localStorage.getItem(key);
    if (value !== null) return value;
  } catch {
    // blocked: use memory
  }
  return memoryStore.get(key) ?? null;
}

function storageSet(key: string, value: string) {
  memoryStore.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // blocked or full: the in-memory copy is enough for this session
  }
}

function storageRemove(key: string) {
  memoryStore.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

const refKey = (businessKey: string) => `sama_customer_ref_${businessKey}`;
const conversationKey = (businessKey: string) => `sama_conversation_id_${businessKey}`;

function getCustomerRef(businessKey: string) {
  let ref = storageGet(refKey(businessKey));
  if (!ref) {
    ref = uid();
    storageSet(refKey(businessKey), ref);
  }
  return ref;
}

/* ------------------------------------------------------------- messages */

const isPending = (id: string) => id.startsWith(TEMP_PREFIX) || id.startsWith(LOCAL_PREFIX);
const normalise = (s: string) => s.replace(/\r\n/g, "\n").trim();

// LEGACY: the server now strips tags and sends chips as `quick_replies`. This only cleans up AI
// messages stored before that change, which can still end in a "QUICK_REPLIES:[a|b|c]" tag.
// Matches a trailing "QUICK_REPLIES:[a|b|c]" tag. Anchored to the end of the string so it
// only ever strips a genuine trailing tag, never text that merely mentions it mid-sentence.
// Deliberately narrow: a missing bracket, missing colon, etc. simply fails to match, which is
// exactly what we want (leave the text alone, show no buttons) rather than throwing.
const QUICK_REPLIES_RE = /\s*QUICK_REPLIES:\s*\[([^\]]*)\]\s*$/i;

function extractQuickReplies(raw: string): { text: string; quickReplies: string[] } {
  if (typeof raw !== "string" || !raw) return { text: raw ?? "", quickReplies: [] };
  const match = raw.match(QUICK_REPLIES_RE);
  if (!match) return { text: raw, quickReplies: [] };

  const quickReplies = match[1]
    .split("|")
    .map((option) => option.trim())
    .filter(Boolean)
    .slice(0, MAX_QUICK_REPLIES);
  const text = raw.slice(0, match.index).trimEnd();
  return { text, quickReplies };
}

/**
 * Single place where server messages enter the list (history load, poll, send response).
 *  - dedupes by id, so no duplicate React keys
 *  - swaps a pending (temp/local) bubble for its server copy: by `replaces` when known,
 *    otherwise by same sender + same text
 *  - anything genuinely new goes before the trailing run of pending bubbles, so an owner
 *    reply or old history never lands after the message the customer is still sending
 * Returns `prev` itself when nothing changed.
 */
function mergeMessages(prev: ChatMessage[], incoming: IncomingMessage[]): ChatMessage[] {
  if (incoming.length === 0) return prev;

  let next = prev;
  const own = () => {
    if (next === prev) next = prev.slice();
    return next;
  };
  const known = new Set(prev.map((m) => m.id));
  const fresh: ChatMessage[] = [];

  for (const raw of incoming) {
    if (raw.id === undefined || raw.id === null || raw.id === "") continue;
    const id = String(raw.id);

    if (known.has(id)) {
      // Already shown. If its optimistic twin is still there (a poll delivered the server copy
      // first and the text didn't match), drop the twin instead of leaving a duplicate.
      if (raw.replaces) {
        const at = next.findIndex((m) => m.id === raw.replaces);
        if (at !== -1) own().splice(at, 1);
      }
      continue;
    }

    const msg: ChatMessage = {
      id,
      sender: raw.sender,
      content: raw.content ?? "",
      image_url: raw.image_url ?? null,
      quickReplies: raw.quickReplies && raw.quickReplies.length ? raw.quickReplies : undefined,
    };
    const text = normalise(msg.content);
    const at = next.findIndex((m) =>
      raw.replaces
        ? m.id === raw.replaces
        : text !== "" && isPending(m.id) && m.sender === msg.sender && normalise(m.content) === text
    );

    if (at !== -1) own()[at] = msg;
    else fresh.push(msg);
    known.add(id);
  }

  if (fresh.length) {
    const list = own();
    let at = list.length;
    while (at > 0 && isPending(list[at - 1].id)) at--;
    list.splice(at, 0, ...fresh);
  }
  return next;
}

// Chips from the server's `quick_replies` field: only strings, trimmed, at most 4.
function toQuickReplies(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const option of value) {
    if (typeof option !== "string") continue;
    const trimmed = option.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    if (out.length >= MAX_QUICK_REPLIES) break;
  }
  return out;
}

function toIncoming(list: unknown): IncomingMessage[] {
  if (!Array.isArray(list)) return [];
  const out: IncomingMessage[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    if (typeof m.id !== "string" && typeof m.id !== "number") continue;
    const sender: Sender = m.sender === "customer" ? "customer" : m.sender === "owner" ? "owner" : "ai";
    const rawContent = typeof m.content === "string" ? m.content : "";
    // Only (old) AI messages ever carry the tag; leave customer/owner text exactly as typed.
    const { text, quickReplies } =
      sender === "ai" ? extractQuickReplies(rawContent) : { text: rawContent, quickReplies: [] as string[] };
    out.push({
      id: m.id,
      sender,
      content: text,
      image_url: typeof m.image_url === "string" ? m.image_url : null,
      quickReplies,
    });
  }
  return out;
}

/* -------------------------------------------------------------- history */

type HistoryResult =
  | {
      kind: "ok";
      messages: IncomingMessage[];
      // Whether the business has taken over (the AI stays quiet); undefined if the server didn't say.
      aiPaused?: boolean;
      // created_at of the newest message in this response, exactly as the server wrote it; sent back
      // as `since` so the next poll only returns what is newer. Undefined when nothing came back.
      latestCreatedAt?: string;
    }
  | { kind: "gone"; explicit: boolean } // this conversation isn't valid for us; explicit = the server said conversation_not_found
  | { kind: "error" }; // network trouble / transient server trouble: says nothing about the conversation

async function fetchHistory(
  publicKey: string,
  customerRef: string,
  conversationId: string,
  signal?: AbortSignal,
  since?: string | null
): Promise<HistoryResult> {
  try {
    const res = await fetch(CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        public_key: publicKey,
        customer_ref: customerRef,
        action: "history",
        conversation_id: conversationId,
        ...(since ? { since } : {}),
      }),
      signal,
    });
    const data = await res.json().catch(() => null);
    if (data && typeof data === "object" && data.error === ERR_CONVERSATION_NOT_FOUND) {
      return { kind: "gone", explicit: true };
    }
    if (!res.ok) return TRANSIENT_STATUSES.has(res.status) ? { kind: "error" } : { kind: "gone", explicit: false };
    if (!data || typeof data !== "object") return { kind: "error" };
    if (data.error) return { kind: "gone", explicit: false };
    // The server returns messages oldest first, so the last one carries the newest created_at.
    const raw: unknown[] = Array.isArray(data.messages) ? data.messages : [];
    let latestCreatedAt: string | undefined;
    for (const item of raw) {
      const createdAt = item && typeof item === "object" ? (item as Record<string, unknown>).created_at : undefined;
      if (typeof createdAt === "string" && createdAt) latestCreatedAt = createdAt;
    }
    return {
      kind: "ok",
      messages: toIncoming(data.messages),
      aiPaused: typeof data.ai_paused === "boolean" ? data.ai_paused : undefined,
      latestCreatedAt,
    };
  } catch {
    return { kind: "error" };
  }
}

/* --------------------------------------------------------------- widget */

export default function ChatWidget({
  businessName,
  publicKey,
  avatarUrl,
  themeColor,
  wallpaperUrl,
  description,
  location,
  workingHours,
  links,
}: {
  businessName: string;
  publicKey: string;
  avatarUrl?: string | null;
  themeColor?: string | null;
  wallpaperUrl?: string | null;
  description?: string | null;
  location?: string | null;
  workingHours?: string | null;
  links: BusinessLink[];
}) {
  const color = themeColor || "#14213D";
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: GREETING_ID, sender: "ai", content: `Hi, I'm ${businessName}'s assistant. How can I help?` },
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  // The photo attached but not yet sent: dataUrl is what actually gets sent, and doubles as
  // the preview source (it's already a small compressed JPEG, so no separate object URL needed).
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; name: string; hash: string | null } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  // True once the business has taken over the chat: the AI stays quiet until they hand it back.
  const [aiPaused, setAiPaused] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sendButtonRef = useRef<HTMLButtonElement>(null);
  const conversationIdRef = useRef<string | null>(null);
  // created_at of the newest message the history endpoint has returned for the CURRENT conversation.
  // null = the next history call loads everything (first load, or the conversation changed).
  const sinceRef = useRef<string | null>(null);
  const isSendingRef = useRef(false);
  // True while an IME composition (e.g. Japanese/Chinese input) is in progress, so the
  // Enter keystroke that confirms a candidate doesn't also submit the message.
  const isComposingRef = useRef(false);
  // Mirror of `messages` so history/poll/send can all update it synchronously and know
  // whether anything was actually added.
  const messagesRef = useRef<ChatMessage[]>(messages);
  const pollDelayRef = useRef(POLL_MIN_MS);
  const kickPollRef = useRef<() => void>(() => {});

  const commit = useCallback((update: (prev: ChatMessage[]) => ChatMessage[]) => {
    const prev = messagesRef.current;
    const next = update(prev);
    if (next !== prev) {
      messagesRef.current = next;
      setMessages(next);
    }
  }, []);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isSending, scrollToBottom]);

  // Auto-grow the composer up to ~4 lines, then scroll internally. Re-runs on every value
  // change, so it also resets to one line when `input` is cleared or restored after an error.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const computed = window.getComputedStyle(el);
    const lineHeight = parseFloat(computed.lineHeight) || 20;
    const paddingY = (parseFloat(computed.paddingTop) || 0) + (parseFloat(computed.paddingBottom) || 0);
    const maxHeight = lineHeight * MAX_TEXTAREA_LINES + paddingY;
    const next = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxHeight + 1 ? "auto" : "hidden";
  }, [input]);

  // Drop a conversation that isn't valid for this device, unless a newer one has replaced it.
  const forgetConversation = useCallback(
    (id: string) => {
      if (conversationIdRef.current === id) {
        conversationIdRef.current = null;
        sinceRef.current = null;
        setAiPaused(false);
        storageRemove(conversationKey(publicKey));
      }
    },
    [publicKey]
  );

  // Restore a stored conversation.
  useEffect(() => {
    const stored = storageGet(conversationKey(publicKey));
    if (!stored) return;
    conversationIdRef.current = stored;

    const controller = new AbortController();
    (async () => {
      const result = await fetchHistory(publicKey, getCustomerRef(publicKey), stored, controller.signal);
      if (controller.signal.aborted) return;

      const gone = result.kind === "gone" || (result.kind === "ok" && result.messages.length === 0);
      if (gone) {
        forgetConversation(stored); // no-op if a send already moved us onto a newer conversation
        return;
      }
      if (result.kind === "ok") {
        // Only keep the cursor if this is still the current conversation.
        if (conversationIdRef.current === stored && result.latestCreatedAt) sinceRef.current = result.latestCreatedAt;
        if (result.aiPaused !== undefined) setAiPaused(result.aiPaused);
        commit((prev) => mergeMessages(prev, result.messages));
      }
      kickPollRef.current();
    })();

    return () => controller.abort();
  }, [publicKey, commit, forgetConversation]);

  // Poll for owner replies: skips while a send is running, pauses in background tabs,
  // backs off 3s -> 15s while nothing arrives, snaps back to 3s on a send or a new message.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight: AbortController | null = null;
    let epoch = 0; // bumped by every reset so an in-flight poll doesn't back off over it

    const isVisible = () => document.visibilityState === "visible";
    const cancelTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const schedule = (ms: number) => {
      cancelTimer();
      if (stopped || !isVisible()) return;
      timer = setTimeout(poll, ms);
    };

    async function poll() {
      timer = null;
      if (stopped || inFlight || !isVisible()) return;
      const id = conversationIdRef.current;
      if (!id) return; // nothing to poll until a conversation exists; kickPoll starts us
      if (isSendingRef.current) {
        schedule(POLL_MIN_MS);
        return;
      }

      const controller = new AbortController();
      inFlight = controller;
      const startedInEpoch = epoch;
      let gotNew = false;
      try {
        const result = await fetchHistory(publicKey, getCustomerRef(publicKey), id, controller.signal, sinceRef.current);
        if (stopped || controller.signal.aborted) return;
        if (result.kind === "gone" && result.explicit) {
          // The server says this conversation isn't ours: forget it; the next send starts fresh.
          forgetConversation(id);
          return;
        }
        if (result.kind === "ok") {
          // Ignore the answer if the conversation changed while this poll was in flight.
          if (conversationIdRef.current === id) {
            if (result.latestCreatedAt) sinceRef.current = result.latestCreatedAt;
            if (result.aiPaused !== undefined) setAiPaused(result.aiPaused);
            if (result.messages.length) {
              const before = messagesRef.current.length;
              commit((prev) => mergeMessages(prev, result.messages));
              gotNew = messagesRef.current.length > before;
            }
          }
        }
      } finally {
        if (inFlight === controller) inFlight = null;
      }

      if (startedInEpoch !== epoch || gotNew) pollDelayRef.current = POLL_MIN_MS;
      else pollDelayRef.current = Math.min(POLL_MAX_MS, Math.round(pollDelayRef.current * 1.5));
      schedule(pollDelayRef.current);
    }

    kickPollRef.current = () => {
      epoch++;
      pollDelayRef.current = POLL_MIN_MS;
      schedule(POLL_MIN_MS);
    };

    const onVisibilityChange = () => {
      if (isVisible()) {
        epoch++;
        pollDelayRef.current = POLL_MIN_MS;
        cancelTimer();
        void poll(); // resume with an immediate poll
      } else {
        cancelTimer();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopped = true;
      cancelTimer();
      inFlight?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      kickPollRef.current = () => {};
    };
  }, [publicKey, commit, forgetConversation]);

  function addNotice(content: string) {
    commit((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.id.startsWith(LOCAL_PREFIX) && last.content === content) return prev; // no stacking
      return [...prev, { id: `${LOCAL_PREFIX}${uid()}`, sender: "ai", content }];
    });
  }

  // Shared by the composer and by tapping a quick-reply chip. `restoreOnFailure` is false for
  // quick replies: that text never lived in the box, so a failure shouldn't dump it in there
  // and clobber whatever the customer may have started typing in the meantime.
  async function submitText(
    text: string,
    restoreOnFailure: boolean,
    image?: { dataUrl: string; name: string; hash: string | null } | null
  ) {
    if ((!text && !image) || isSendingRef.current) return;

    isSendingRef.current = true;
    setIsSending(true);
    // Still inside the tap/Enter gesture here, which is what lets iOS keep the keyboard open.
    inputRef.current?.focus();

    const tempId = `${TEMP_PREFIX}${uid()}`;
    // The optimistic bubble shows the photo immediately using the same compressed data URL
    // that's about to be sent - no separate preview/object URL to manage or clean up.
    commit((prev) => [
      ...prev,
      { id: tempId, sender: "customer", content: text, image_url: image?.dataUrl ?? null },
    ]);
    if (restoreOnFailure) {
      setInput("");
      setPendingImage(null);
    }

    // The send didn't go through: take the optimistic bubble back and, for the composer,
    // give the text and photo back to the person rather than clearing them before confirmed sent.
    function fail(notice: string) {
      commit((prev) => prev.filter((m) => m.id !== tempId));
      if (restoreOnFailure) {
        setInput((current) => (current === "" ? text : current));
        setPendingImage((current) => current ?? image ?? null);
      }
      addNotice(notice);
    }

    try {
      const customerRef = getCustomerRef(publicKey);
      // customer_ref always travels with conversation_id (send and history)
      const post = async (conversationId: string | null) => {
        const r = await fetch(CHAT_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            public_key: publicKey,
            customer_ref: customerRef,
            message: text,
            conversation_id: conversationId,
            ...(image ? { image: image.dataUrl, image_phash: image.hash } : {}),
          }),
        });
        return { res: r, data: await r.json().catch(() => null) };
      };

      const sentId = conversationIdRef.current;
      let { res, data } = await post(sentId);

      // Stored conversation isn't valid for this device: forget it and quietly start a fresh one.
      if (sentId && data && typeof data === "object" && data.error === ERR_CONVERSATION_NOT_FOUND) {
        forgetConversation(sentId);
        ({ res, data } = await post(null));
      }

      // The server hands back the conversation id even when it could not finish the job (the AI was
      // unavailable, or an unexpected error after the message was saved). Remember it straight away,
      // so a retry continues THIS conversation instead of starting a duplicate.
      const rememberConversation = (d: unknown) => {
        if (!d || typeof d !== "object") return;
        const id = (d as Record<string, unknown>).conversation_id;
        if (typeof id !== "string" || !id) return;
        if (conversationIdRef.current !== id) sinceRef.current = null; // a different conversation: next history call is a full load
        conversationIdRef.current = id;
        storageSet(conversationKey(publicKey), id);
      };

      if (!res.ok || !data || typeof data !== "object") {
        const code = data && typeof data === "object" ? data.error : null;
        rememberConversation(data);
        const savedId = data && typeof data === "object" ? (data as Record<string, unknown>).customer_message_id : null;
        if (typeof savedId === "string" && savedId) {
          // The customer's message IS saved on the server (only the AI's answer is missing): keep the
          // bubble, swapped for its server copy, and invite a retry rather than pretending it failed.
          commit((prev) =>
            mergeMessages(prev, [
              {
                id: savedId,
                sender: "customer",
                content: text,
                image_url: image?.dataUrl ?? null,
                replaces: tempId,
              },
            ])
          );
          addNotice(NOTICE_AI_UNAVAILABLE);
          return;
        }
        if (res.status === 429 || code === ERR_RATE_LIMITED) fail(NOTICE_RATE_LIMITED);
        else if (code === ERR_MESSAGE_TOO_LONG) fail(NOTICE_TOO_LONG);
        else if (code === ERR_IMAGE_TOO_LARGE) fail(NOTICE_IMAGE_TOO_LARGE);
        else if (code === ERR_INVALID_IMAGE) fail(NOTICE_INVALID_IMAGE);
        // Any other non-ok/unparseable response is just as much a failed send as a network
        // error below: it must not leave an unconfirmed bubble sitting in the thread with
        // no way to retell, and (for the composer) must not leave the customer's text/photo gone.
        else fail(NOTICE_GENERIC);
        return;
      }

      rememberConversation(data);
      if (typeof data.ai_paused === "boolean") setAiPaused(data.ai_paused);

      // `reply` is null when the business has taken over (the AI stays quiet): nothing to show.
      const rawReply = typeof data.reply === "string" ? data.reply : "";
      // The server sends clean text plus a separate `quick_replies` list. The legacy tag parser only
      // matters for an old server version and is harmless on clean text.
      const legacy = extractQuickReplies(rawReply);
      const reply = legacy.text;
      const fromServer = toQuickReplies(data.quick_replies);
      const quickReplies = fromServer.length ? fromServer : legacy.quickReplies;
      const imageUrl = typeof data.image_url === "string" ? data.image_url : null;
      const incoming: IncomingMessage[] = [
        {
          id: data.customer_message_id,
          sender: "customer",
          content: text,
          // Kept from the local compressed copy rather than re-fetched: it's the exact same
          // photo, and this way the bubble doesn't flicker or disappear once the temp id swaps.
          image_url: image?.dataUrl ?? null,
          replaces: tempId,
        },
      ];
      // No reply and no image means the AI stayed quiet (e.g. the business took over): nothing to show.
      if (reply || imageUrl) {
        incoming.push({
          id: data.ai_message_id ?? `${LOCAL_PREFIX}${uid()}`,
          sender: "ai",
          content: reply,
          image_url: imageUrl,
          quickReplies,
        });
      }
      commit((prev) => mergeMessages(prev, incoming));
    } catch {
      // Network failure, aborted request, etc: same treatment as a rejected send above.
      fail(NOTICE_GENERIC);
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
      kickPollRef.current();

      // Put the caret back unless the person has deliberately moved on (e.g. opened the profile).
      const active = document.activeElement;
      if (!active || active === document.body || active === sendButtonRef.current) {
        inputRef.current?.focus();
      }
    }
  }

  function send() {
    const image = pendingImage;
    setImageError(null);
    void submitText(input.trim(), true, image);
  }

  function clearPendingImage() {
    setPendingImage(null);
    setImageError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setImageError(null);
    setIsCompressingImage(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      if (!compressed) {
        setImageError(NOTICE_INVALID_IMAGE);
        return;
      }
      setPendingImage({ dataUrl: compressed.dataUrl, name: file.name, hash: compressed.hash });
    } finally {
      setIsCompressingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = ""; // allow re-selecting the same file
    }
  }

  function sendQuickReply(option: string) {
    void submitText(option.trim(), false);
  }

  return (
    <div className="relative flex h-screen h-[100dvh] w-full flex-col overflow-hidden bg-white sm:h-[min(600px,calc(100dvh-4rem))] sm:max-w-md sm:rounded-lg sm:border sm:border-line">
      {showProfile && (
        <BusinessProfilePanel
          businessName={businessName}
          avatarUrl={avatarUrl}
          themeColor={color}
          description={description}
          location={location}
          workingHours={workingHours}
          links={links}
          onClose={() => setShowProfile(false)}
        />
      )}

      <button
        type="button"
        onClick={() => setShowProfile(true)}
        aria-label="View business profile"
        className="flex min-h-[44px] items-center gap-3 border-b border-line px-4 py-3 text-left"
        style={{ backgroundColor: color }}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-medium text-white">
            {businessName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-white">{businessName}</p>
          <p className="flex items-center gap-1.5 text-xs text-white/70">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
            <span className="truncate">{aiPaused ? HEADER_STATUS_HUMAN : HEADER_STATUS_AI}</span>
          </p>
        </div>
      </button>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        className="flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain bg-paper bg-cover bg-center p-4"
        style={wallpaperUrl ? { backgroundImage: `url(${wallpaperUrl})` } : undefined}
      >
        {messages.map((m, index) => {
          // A message that was *only* the QUICK_REPLIES tag still has chips to show, even
          // though stripping the tag left its content empty - so it isn't nothing to render.
          const hasQuickReplies = Boolean(m.quickReplies && m.quickReplies.length);
          if (!m.content && !m.image_url && !hasQuickReplies) return null;
          // Quick-reply chips only ever sit under the most recent AI message: once anything
          // newer exists (including the customer's own reply), tapping an old one no longer
          // makes sense, so they simply stop being rendered.
          const isLastMessage = index === messages.length - 1;
          return (
            <div key={m.id} className={`max-w-[80%] ${m.sender === "customer" ? "ml-auto" : ""}`}>
              {m.content && (
                <div
                  // chat-bubble-text (globals.css) is the belt-and-suspenders guarantee that a
                  // long unbroken string (a URL, a product code, one 200-character word) wraps
                  // inside the bubble instead of stretching it - and the page - sideways.
                  className={`chat-bubble-text rounded-md px-3.5 py-2.5 text-sm shadow-sm ${
                    m.sender === "customer" ? "text-white" : "border border-line bg-white text-ink"
                  } ${m.image_url ? "mb-1.5" : ""}`}
                  style={m.sender === "customer" ? { backgroundColor: color } : undefined}
                >
                  <LinkifiedText text={m.content} />
                </div>
              )}
              {m.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={m.image_url}
                  alt=""
                  onLoad={() => scrollToBottom(false)}
                  className="max-h-64 w-full rounded-md border border-line object-cover shadow-sm"
                />
              )}
              {m.id === GREETING_ID && (
                <p className="mt-1.5 inline-block rounded-md bg-white/80 px-2 py-1 text-xs text-ink-muted">
                  You&apos;re chatting with an AI assistant. Messages are stored by {businessName}.{" "}
                  <NextLink
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-ink"
                  >
                    Privacy
                  </NextLink>
                </p>
              )}
              {m.sender === "ai" && isLastMessage && hasQuickReplies && m.quickReplies && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {m.quickReplies.map((option, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={isSending}
                      onClick={() => sendQuickReply(option)}
                      className="quick-reply-btn"
                      style={{ borderColor: color }}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {/* No typing dots while the business has the chat: the AI will not answer, so there is nothing to wait for. */}
        {isSending && !aiPaused && (
          <div className="max-w-[80%]" role="status">
            <div className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-3.5 py-3 shadow-sm">
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-muted" style={{ animationDelay: "0ms" }} />
              <span
                className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-muted"
                style={{ animationDelay: "160ms" }}
              />
              <span
                className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-muted"
                style={{ animationDelay: "320ms" }}
              />
              <span className="sr-only">{businessName} is typing…</span>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-line pb-[env(safe-area-inset-bottom)]">
        {(pendingImage || imageError || isCompressingImage) && (
          <div className="flex items-center gap-2 border-b border-line px-3 pt-2">
            {isCompressingImage && <p className="text-xs text-ink-muted">Preparing photo...</p>}
            {!isCompressingImage && pendingImage && (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingImage.dataUrl}
                  alt=""
                  className="h-14 w-14 rounded-md border border-line object-cover"
                />
                <button
                  type="button"
                  onClick={clearPendingImage}
                  aria-label="Remove photo"
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-xs leading-none text-white shadow-sm"
                >
                  &times;
                </button>
              </div>
            )}
            {!isCompressingImage && imageError && <p className="text-xs text-red-600">{imageError}</p>}
          </div>
        )}
        <form
          className="flex items-end gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isCompressingImage || Boolean(pendingImage)}
            aria-label="Attach a photo"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line text-ink-muted disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
              <path
                d="M8 12l2.5-2.5a2 2 0 0 1 2.8 0L18 14M4 6.8A2.8 2.8 0 0 1 6.8 4h10.4A2.8 2.8 0 0 1 20 6.8v10.4A2.8 2.8 0 0 1 17.2 20H6.8A2.8 2.8 0 0 1 4 17.2V6.8Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="9" cy="9" r="1.4" fill="currentColor" />
            </svg>
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            className="field-input min-h-[44px] min-w-0 flex-1 resize-none overflow-hidden leading-snug"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter inserts a newline; never submit mid IME-composition
              // (e.g. while a Japanese/Chinese candidate is still being chosen).
              if (e.key === "Enter" && !e.shiftKey && !isComposingRef.current) {
                e.preventDefault();
                send();
              }
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              isComposingRef.current = false;
            }}
            placeholder="Ask a question..."
            aria-label="Type your message"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={MAX_MESSAGE_LENGTH}
            // Not disabled while sending: a disabled input drops focus, which closes the
            // mobile keyboard on every send. isSendingRef guards against a duplicate send.
          />
          <button
            ref={sendButtonRef}
            type="submit"
            // keep focus (and the mobile keyboard) in the input when Send is tapped
            onMouseDown={(e) => e.preventDefault()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-md px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            style={{ backgroundColor: color }}
            disabled={isSending || isCompressingImage}
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
