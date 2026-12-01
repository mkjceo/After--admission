import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import type { CustomerConversation, CustomerMessage } from "@/lib/types";
import ConversationsView from "./conversations-view";
import { CONVERSATION_COLUMNS, CONVERSATIONS_PAGE_SIZE, MESSAGES_PAGE_SIZE } from "./conversation-shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConversationsPage({
  searchParams,
}: {
  searchParams: { id?: string };
}) {
  const { user, business } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  const supabase = createClient();

  // Only the most recent conversations; the list client polls the same window and can load
  // older ones on request.
  const { data } = await supabase
    .from("customer_conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("business_id", business.id)
    .order("updated_at", { ascending: false })
    .limit(CONVERSATIONS_PAGE_SIZE);
  const conversations = (data ?? []) as CustomerConversation[];

  // ?id= only counts if it is one of this business's conversations. On a phone that decides
  // list vs thread; on desktop, with no valid id, the most recent conversation is shown.
  // A link to an older conversation (outside the first page) is looked up on its own, so it
  // still opens. It is deliberately NOT added to the list, which must stay a gap-free run of
  // the newest conversations for "load more" to continue from.
  let requested: CustomerConversation | undefined = searchParams.id
    ? conversations.find((c) => c.id === searchParams.id)
    : undefined;
  if (!requested && searchParams.id && UUID.test(searchParams.id)) {
    const { data: one } = await supabase
      .from("customer_conversations")
      .select(CONVERSATION_COLUMNS)
      .eq("id", searchParams.id)
      .eq("business_id", business.id)
      .maybeSingle();
    if (one) requested = one as CustomerConversation;
  }
  const activeConversation = requested ?? conversations[0] ?? null;

  // The latest messages: newest first from the database, then reversed into reading order.
  let messages: CustomerMessage[] = [];
  let hasEarlier = false;
  if (activeConversation) {
    const { data: rows } = await supabase
      .from("customer_messages")
      .select("*")
      .eq("conversation_id", activeConversation.id)
      .order("created_at", { ascending: false })
      .limit(MESSAGES_PAGE_SIZE);
    const latest = (rows ?? []) as CustomerMessage[];
    hasEarlier = latest.length >= MESSAGES_PAGE_SIZE;
    messages = latest.reverse();
  }

  return (
    <ConversationsView
      businessId={business.id}
      conversations={conversations}
      activeConversation={activeConversation}
      explicitSelection={requested !== undefined}
      messages={messages}
      hasEarlier={hasEarlier}
    />
  );
}
