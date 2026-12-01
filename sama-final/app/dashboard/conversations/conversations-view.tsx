"use client";

import type { CustomerConversation, CustomerMessage } from "@/lib/types";
import { useMediaQuery } from "@/components/use-media-query";
import ConversationList from "./conversation-list";
import ConversationDetail from "./conversation-detail";

// Layout switch for the inbox.
//  md and up: two panes, list on the left, thread on the right (the first conversation is
//             selected by default, as before).
//  below md:  one pane at a time. No ?id= shows the list; opening a conversation
//             (?id=...) shows the thread full-screen with a back button to the list.
export default function ConversationsView({
  businessId,
  conversations,
  activeConversation,
  explicitSelection,
  messages,
  hasEarlier,
}: {
  businessId: string;
  conversations: CustomerConversation[];
  activeConversation: CustomerConversation | null;
  explicitSelection: boolean;
  messages: CustomerMessage[];
  hasEarlier: boolean;
}) {
  // The server (and the first hydration pass) answers "not desktop": the default thread is
  // then never mounted on a phone, so it cannot flash in and out or open a subscription it
  // does not need. On a desktop it appears right after hydration. A thread the person opened
  // on purpose (?id=) is shown from the first render on every screen.
  const isDesktop = useMediaQuery("(min-width: 768px)", false);
  const showThread = activeConversation !== null && (explicitSelection || isDesktop);

  return (
    <div
      className={`flex gap-6 md:mx-0 md:my-0 md:h-[calc(100dvh-4rem)] md:max-w-5xl ${
        // Mobile thread view: cancel the page padding so the chat fills the screen under the
        // 3.5rem top bar. The list view keeps the normal padded, scrolling page.
        explicitSelection ? "-mx-4 -my-6 h-[calc(100dvh-3.5rem)]" : ""
      }`}
    >
      <div
        className={`min-w-0 md:block md:w-72 md:shrink-0 md:overflow-y-auto ${
          explicitSelection ? "hidden" : "block w-full"
        }`}
      >
        <h1 className="mb-4 text-2xl">Conversations</h1>
        <ConversationList
          businessId={businessId}
          initial={conversations}
          highlightId={showThread && activeConversation ? activeConversation.id : null}
        />
      </div>

      <div className={`min-w-0 flex-1 md:block ${explicitSelection ? "block" : "hidden"}`}>
        {showThread && activeConversation ? (
          <ConversationDetail
            key={activeConversation.id}
            conversationId={activeConversation.id}
            businessId={businessId}
            customerRef={activeConversation.customer_ref}
            initialStatus={activeConversation.status}
            initialAiPaused={activeConversation.ai_paused}
            messages={messages}
            hasEarlier={hasEarlier}
          />
        ) : activeConversation === null ? (
          <p className="pt-16 text-center text-sm text-ink-muted">Select a conversation to view it.</p>
        ) : null}
      </div>
    </div>
  );
}
