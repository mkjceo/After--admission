import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import type { CustomerConversation, CustomerMessage } from "@/lib/types";
import ConversationsView from "./conversations-view";

export default async function ConversationsPage({
  searchParams,
}: {
  searchParams: { id?: string };
}) {
  const { user, business } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  const supabase = createClient();

  const { data } = await supabase
    .from("customer_conversations")
    .select("*")
    .eq("business_id", business.id)
    .order("updated_at", { ascending: false });
  const conversations = (data ?? []) as CustomerConversation[];

  // ?id= only counts if it is one of this business's conversations. On a phone that decides
  // list vs thread; on desktop, with no valid id, the most recent conversation is shown.
  const requested = searchParams.id ? conversations.find((c) => c.id === searchParams.id) : undefined;
  const activeConversation = requested ?? conversations[0] ?? null;

  let messages: CustomerMessage[] = [];
  if (activeConversation) {
    const { data: rows } = await supabase
      .from("customer_messages")
      .select("*")
      .eq("conversation_id", activeConversation.id)
      .order("created_at", { ascending: true });
    messages = (rows ?? []) as CustomerMessage[];
  }

  return (
    <ConversationsView
      businessId={business.id}
      conversations={conversations}
      activeConversation={activeConversation}
      explicitSelection={requested !== undefined}
      messages={messages}
    />
  );
}
