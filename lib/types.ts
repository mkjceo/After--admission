export type PlanTier = "starter" | "growth" | "business";

export type Business = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  public_key: string;
  industry: string | null;
  description: string | null;
  ai_tone: string;
  ai_instructions: string | null;
  avatar_url: string | null;
  widget_wallpaper_url: string | null;
  widget_theme_color: string;
  location: string | null;
  working_hours: string | null;
  plan_tier: PlanTier;
  conversations_included: number;
  first_order_celebrated_at: string | null;
  payment_failed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type KnowledgeItemType = "product" | "faq" | "policy";

export type KnowledgeItem = {
  id: string;
  business_id: string;
  type: KnowledgeItemType;
  title: string;
  content: string;
  price: number | null;
  currency: string;
  image_url: string | null;
  stock_quantity: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type KnowledgeGap = {
  id: string;
  business_id: string;
  question: string;
  occurrences: number;
  resolved: boolean;
  created_at: string;
  updated_at: string;
};

export type ConversationStatus = "open" | "handed_off" | "resolved";

export type CustomerConversation = {
  id: string;
  business_id: string;
  customer_ref: string;
  status: ConversationStatus;
  // true while a human is handling the chat: the AI stays quiet until the owner hands it back
  ai_paused: boolean;
  created_at: string;
  updated_at: string;
};

export type MessageSender = "customer" | "ai" | "owner";

export type CustomerMessage = {
  id: string;
  conversation_id: string;
  business_id: string;
  sender: MessageSender;
  content: string;
  image_url: string | null;
  created_at: string;
};

export type OrderStatus = "new" | "confirmed" | "fulfilled" | "cancelled";

export type Order = {
  id: string;
  business_id: string;
  conversation_id: string | null;
  customer_ref: string;
  items: string;
  delivery_details: string | null;
  status: OrderStatus;
  payment_status: "unpaid" | "paid" | "failed";
  paystack_reference: string | null;
  amount_paid: number | null;
  payment_link: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentMethodType = "paystack_link" | "flutterwave_link" | "bank_transfer";

export type PaymentMethod = {
  id: string;
  business_id: string;
  method_type: PaymentMethodType;
  label: string | null;
  link: string | null;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type BusinessLink = {
  id: string;
  business_id: string;
  label: string;
  url: string;
  description: string | null;
  created_at: string;
};

export type MemberRole = "owner" | "staff";
export type MemberStatus = "pending" | "active";

export type BusinessMember = {
  id: string;
  business_id: string;
  user_id: string | null;
  invited_email: string;
  role: MemberRole;
  status: MemberStatus;
  created_at: string;
};

export type UsageCounter = {
  business_id: string;
  period_month: string;
  conversations_count: number;
  messages_count: number;
};

// Shared result shape for every mutating server action that doesn't need to
// redirect - lets callers show an error message instead of an unhandled throw.
export type ActionResult = { ok: true } | { ok: false; error: string };
