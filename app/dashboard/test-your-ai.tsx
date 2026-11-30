"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Msg = {
  sender: "customer" | "ai";
  content: string;
  image_url?: string | null;
  flag?: string | null;
  isError?: boolean; // shown to the owner, never sent back to the AI as conversation history
};

const GENERIC_ERROR = "Sorry, something went wrong testing this.";
const LOGIN_ERROR = "Please log in again.";
const RATE_LIMIT_ERROR = "Slow down for a moment.";

export default function TestYourAI({ publicKey, businessName }: { publicKey: string; businessName: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || isSending) return;

    const history = messages.filter((m) => !m.isError).map((m) => ({ sender: m.sender, content: m.content }));
    setMessages((prev) => [...prev, { sender: "customer", content: text }]);
    setInput("");
    setIsSending(true);

    const fail = (content: string) => setMessages((prev) => [...prev, { sender: "ai", content, isError: true }]);

    try {
      // The chat function only accepts action "test" with the signed-in owner's token.
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        fail(LOGIN_ERROR);
        return;
      }

      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ public_key: publicKey, action: "test", message: text, history }),
      });
      // An error page from a gateway is not JSON; decide on the status first, never on the body.
      const data = await res.json().catch(() => null);

      if (res.status === 401 || res.status === 403) {
        fail(LOGIN_ERROR);
        return;
      }
      if (res.status === 429 || data?.error === "rate_limited") {
        fail(RATE_LIMIT_ERROR);
        return;
      }
      if (!res.ok || !data) {
        fail(GENERIC_ERROR);
        return;
      }

      let flag: string | null = null;
      if (data.needs_human) flag = "Would hand off to you";
      else if (data.would_create_order) flag = "Would create an order";

      setMessages((prev) => [
        ...prev,
        { sender: "ai", content: data.reply, image_url: data.image_url, flag },
      ]);
    } catch {
      fail(GENERIC_ERROR);
    } finally {
      setIsSending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="card mb-6 flex w-full items-center justify-between gap-3 p-5 text-left md:p-6"
      >
        <div>
          <span className="mb-1 block text-xs uppercase tracking-widest text-gold">Try it yourself</span>
          <span className="text-ink">Test your AI right here — ask it anything a customer might.</span>
        </div>
        <span aria-hidden="true" className="shrink-0 text-ink-muted">→</span>
      </button>
    );
  }

  return (
    <div className="card mb-6 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line pl-5 pr-4">
        <span className="text-sm font-medium text-ink">Test your AI</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="-mr-2 min-h-[44px] px-2 text-xs text-ink-muted underline underline-offset-2"
        >
          Close
        </button>
      </div>

      <div ref={scrollRef} className="max-h-72 space-y-3 overflow-y-auto bg-paper p-4">
        {messages.length === 0 && (
          <p className="text-sm text-ink-muted">
            Try asking {businessName}'s AI a real question — nothing here counts toward your usage or
            shows up in your real conversations.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[80%] ${m.sender === "customer" ? "ml-auto" : ""}`}>
            <div
              className={`rounded-md px-3.5 py-2.5 text-sm ${
                m.sender === "customer" ? "ml-auto bg-ink text-paper" : "border border-line bg-white text-ink"
              } ${m.image_url ? "mb-1.5" : ""}`}
            >
              {m.content}
            </div>
            {m.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.image_url} alt="" className="max-h-40 w-full rounded-md border border-line object-cover" />
            )}
            {m.flag && (
              <span className="mt-1 inline-block rounded-sm bg-gold-dim px-1.5 py-0.5 font-mono text-[10px] text-gold">
                {m.flag}
              </span>
            )}
          </div>
        ))}
        {isSending && <p className="text-xs text-ink-muted">Typing…</p>}
      </div>

      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          className="field-input min-h-[44px] min-w-0 flex-1"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask your AI something..."
          disabled={isSending}
        />
        <button type="submit" className="btn-primary min-h-[44px]" disabled={isSending}>
          Send
        </button>
      </form>
    </div>
  );
}
