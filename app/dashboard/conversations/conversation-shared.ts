import type { CustomerConversation } from "@/lib/types";

// One place for what every conversation query asks for, so ai_paused can never be left out of
// the server page, the list polling, a "load more", or the detail's own refresh.
export const CONVERSATION_COLUMNS = "id, business_id, customer_ref, status, ai_paused, created_at, updated_at";

export const CONVERSATIONS_PAGE_SIZE = 50;
export const MESSAGES_PAGE_SIZE = 100;

// What the owner should see for a conversation, in order of importance:
//  - the owner is handling it (AI paused)          -> "You're replying"
//  - the AI handed it off and nobody has stepped in -> "Needs you"
//  - otherwise the plain status.
export function conversationBadge(c: Pick<CustomerConversation, "status" | "ai_paused">): {
  label: string;
  className: string;
} {
  if (c.ai_paused) return { label: "You're replying", className: "bg-ink text-paper" };
  if (c.status === "handed_off") return { label: "Needs you", className: "bg-gold-dim text-gold" };
  if (c.status === "resolved") return { label: "Resolved", className: "bg-line text-ink-muted" };
  return { label: "Open", className: "bg-teal-dim text-teal" };
}
