"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";
import { getPlan } from "@/lib/plans";
import { requireMember, type RequireMemberResult } from "@/lib/authz";
import { ACTIVE_BUSINESS_COOKIE, getUserBusinesses } from "@/lib/get-user-business";
import { claimPendingInvites } from "@/lib/invites";
import { flashMessage, type ErrorCode, type SuccessCode } from "@/lib/messages";
import {
  LIMITS,
  checkPaymentLink,
  checkPrice,
  isHexColor,
  isValidEmail,
  normalizeAccountNumber,
  normalizeUrl,
} from "@/lib/validation";
import type { ActionResult } from "@/lib/types";

const SUPABASE_ASSET_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/business-assets/`;

// Redirect with a short flash code only (see lib/messages.ts) - never free text, never a
// database message. The page turns the code into text.
function redirectError(path: string, code: ErrorCode): never {
  redirect(`${path}?error=${code}`);
}
function redirectSuccess(path: string, code: SuccessCode): never {
  redirect(`${path}?success=${code}`);
}

// A database error is logged here on the server and never shown to the user.
const GENERIC_ERROR = flashMessage("error", "something_went_wrong") ?? "Something went wrong. Please try again.";
function dbFailure(context: string, error: { message: string }): ActionResult {
  console.error(`${context}:`, error.message);
  return { ok: false, error: GENERIC_ERROR };
}
function dbRedirect(path: string, context: string, error: { message: string }): never {
  console.error(`${context}:`, error.message);
  return redirectError(path, "something_went_wrong");
}

// Empty/null is always allowed (it means "no image"); anything non-empty must
// come from our own Storage bucket AND from the signed-in user's own folder
// (business-assets/<user id>/...), with no "." / ".." path tricks - not an
// arbitrary URL, and not another person's file.
function isAllowedAssetUrl(url: string | null, userId: string): boolean {
  if (!url) return true;
  if (!url.startsWith(SUPABASE_ASSET_PREFIX)) return false;

  const path = url.slice(SUPABASE_ASSET_PREFIX.length).split(/[?#]/)[0];
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  if (decoded.includes("\\")) return false;

  const segments = decoded.split("/");
  if (segments.length < 2 || segments[0] !== userId) return false;
  return !segments.some((segment) => segment === "" || segment === "." || segment === "..");
}

// Maps a Supabase Auth error to a short, stable flash code (see lib/messages.ts). The login/signup
// pages render a fixed message per code - the raw message itself is never shown to the user, so
// nothing Supabase-specific (or attacker controlled) ever reaches the query string as free text.
function authErrorCode(error: { message: string; code?: string }, fallback: ErrorCode): ErrorCode {
  const m = error.message.toLowerCase();
  const c = error.code ?? "";
  if (c === "invalid_credentials" || m.includes("invalid login credentials")) return "invalid_credentials";
  if (c === "user_already_exists" || c === "email_exists" || m.includes("already registered") || m.includes("already exists")) {
    return "email_taken";
  }
  if (c === "email_not_confirmed" || m.includes("email not confirmed")) return "email_not_confirmed";
  if (c === "weak_password" || (m.includes("password") && (m.includes("short") || m.includes("least") || m.includes("weak")))) {
    return "weak_password";
  }
  if (c.includes("rate_limit") || m.includes("rate limit")) return "rate_limited";
  return fallback;
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const fullName = String(formData.get("full_name") || "").trim();

  if (!isValidEmail(email)) redirectError("/signup", "email_invalid");
  if (password.length < LIMITS.passwordMin) redirectError("/signup", "weak_password");
  if (!fullName) redirectError("/signup", "full_name_required");
  if (fullName.length > LIMITS.fullName) redirectError("/signup", "full_name_too_long");

  const supabase = createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (error) redirectError("/signup", authErrorCode(error, "signup_failed"));

  if (!data.session) {
    // Confirm email = ON: Supabase didn't hand back a session, so there's no
    // signed-in user yet to claim invites as. That happens in
    // app/auth/callback/route.ts once they click the confirmation link.
    redirect("/signup/check-email");
  }

  // Confirm email = OFF (or somehow already confirmed): claim invites right
  // away. NOTE - see report: with confirmation OFF, this claims invites for
  // an email nobody has proven ownership of yet.
  if (data.user?.email_confirmed_at) {
    await claimPendingInvites(supabase, email, data.user.id);
  }

  redirect("/onboarding");
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");

  const supabase = createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) redirectError("/login", authErrorCode(error, "login_failed"));

  if (data.user?.email_confirmed_at) {
    await claimPendingInvites(supabase, email, data.user.id);
  }

  redirect("/dashboard");
}

export async function signOut() {
  const supabase = createClient();

  // Remove this person's push-notification registrations first, so a device keeps getting no
  // alerts after logout. This must never block signing out, so any failure is only logged.
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { error } = await supabase.from("push_subscriptions").delete().eq("user_id", user.id);
      if (error) console.error("signOut: could not remove push subscriptions:", error.message);
    }
  } catch (err) {
    console.error("signOut: could not remove push subscriptions:", err instanceof Error ? err.message : err);
  }

  const { error: signOutError } = await supabase.auth.signOut();
  if (signOutError) console.error("signOut failed:", signOutError.message);
  redirect("/login");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();

  if (!isValidEmail(email)) redirectError("/forgot-password", "email_invalid");

  const supabase = createClient();
  // getSiteUrl() ignores a missing or placeholder NEXT_PUBLIC_SITE_URL and uses the request's own address.
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${getSiteUrl()}/auth/callback?next=/reset-password`,
  });
  // Logged only: telling the person about it would show whether that email has an account.
  if (error) console.error("requestPasswordReset failed:", error.message);

  // Always the same message, whether or not that email has an account -
  // otherwise this endpoint becomes a way to check who has signed up.
  redirectSuccess("/forgot-password", "reset_email_sent");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirm_password") || "");

  if (password.length < LIMITS.passwordMin) redirectError("/reset-password", "weak_password");
  if (password !== confirmPassword) redirectError("/reset-password", "password_mismatch");

  const supabase = createClient();

  // The reset link signs the person in; without a session (expired or already-used link) there
  // is nobody to change the password for.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirectError("/login", "link_expired");

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    console.error("updatePassword failed:", error.message);
    redirectError(
      "/reset-password",
      authErrorCode(error, "password_update_failed") === "weak_password" ? "weak_password" : "password_update_failed"
    );
  }

  redirect("/dashboard");
}

// Note: business creation itself now happens directly from the browser
// (app/onboarding/onboarding-form.tsx), not as a Server Action - see that file
// for why. This file no longer has a createBusiness export.

// Stock is a nullable integer: null = not tracked / unlimited. Returns:
//  - null for empty input (not tracked), a non-negative integer otherwise,
//  - undefined when the input is invalid (callers turn that into an error message).
const MAX_STOCK = 1000000;
const STOCK_ERROR = flashMessage("error", "stock_invalid") ?? "Invalid stock.";

function parseStockInput(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n <= MAX_STOCK ? n : undefined;
}

export async function addKnowledgeItem(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId);
  if (!auth.ok) redirectError("/dashboard/knowledge", auth.code);

  const type = String(formData.get("type") || "");
  if (type !== "product" && type !== "faq" && type !== "policy") {
    redirectError("/dashboard/knowledge", "type_invalid");
  }

  const title = String(formData.get("title") || "").trim();
  if (!title) redirectError("/dashboard/knowledge", "title_required");
  if (title.length > LIMITS.knowledgeTitle) redirectError("/dashboard/knowledge", "title_too_long");

  const content = String(formData.get("content") || "").trim();
  if (!content) redirectError("/dashboard/knowledge", "details_required");
  if (content.length > LIMITS.knowledgeDetails) redirectError("/dashboard/knowledge", "details_too_long");

  // Price only applies to products; for FAQs/policies it is always null. A blank (or all-spaces)
  // price on a product is fine and means "no price".
  let price: number | null = null;
  if (type === "product") {
    const priceCheck = checkPrice(String(formData.get("price") || ""));
    if (!priceCheck.ok) {
      redirectError(
        "/dashboard/knowledge",
        priceCheck.reason === "decimals" ? "price_decimals" : priceCheck.reason === "too_high" ? "price_too_high" : "price_invalid"
      );
    }
    price = priceCheck.value;
  }

  // Stock only applies to products; for FAQs/policies it is always null (not tracked).
  const stockQuantity = type === "product" ? parseStockInput(String(formData.get("stock_quantity") ?? "")) : null;
  if (stockQuantity === undefined) redirectError("/dashboard/knowledge", "stock_invalid");

  const imageUrlRaw = String(formData.get("image_url") || "").trim() || null;
  if (!isAllowedAssetUrl(imageUrlRaw, auth.user.id)) redirectError("/dashboard/knowledge", "image_invalid");

  // A fingerprint of the photo (computed in the browser), used to recognize a customer sending
  // this exact picture back later. Optional and best-effort: a missing or malformed value just
  // means that recognition won't be available for this item, never a reason to fail the save.
  const imagePhashRaw = String(formData.get("image_phash") || "").trim().toLowerCase();
  const imagePhash = /^[0-9a-f]{16}$/.test(imagePhashRaw) ? imagePhashRaw : null;

  const { error } = await auth.supabase.from("knowledge_items").insert({
    business_id: auth.business.id,
    type,
    title,
    content,
    price,
    image_url: type === "product" ? imageUrlRaw : null,
    image_phash: type === "product" ? imagePhash : null,
    stock_quantity: stockQuantity,
  });

  if (error) dbRedirect("/dashboard/knowledge", "addKnowledgeItem", error);
  revalidatePath("/dashboard/knowledge");
  redirectSuccess("/dashboard/knowledge", "item_added");
}

export async function toggleKnowledgeItem(id: string, isActive: boolean): Promise<ActionResult> {
  const supabase = createClient();
  const { data: item } = await supabase.from("knowledge_items").select("business_id").eq("id", id).single();
  if (!item) return { ok: false, error: "Item not found." };

  const auth = await requireMember(item.business_id);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("knowledge_items")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("toggleKnowledgeItem", error);
  revalidatePath("/dashboard/knowledge");
  return { ok: true };
}

// Owner/staff correct stock by hand (e.g. after a phone sale). null = stop tracking (unlimited).
export async function updateStock(itemId: string, newQuantity: number | null): Promise<ActionResult> {
  if (
    newQuantity !== null &&
    (typeof newQuantity !== "number" || !Number.isInteger(newQuantity) || newQuantity < 0 || newQuantity > MAX_STOCK)
  ) {
    return { ok: false, error: STOCK_ERROR };
  }

  const supabase = createClient();
  const { data: item } = await supabase
    .from("knowledge_items")
    .select("business_id, type")
    .eq("id", itemId)
    .single();
  if (!item) return { ok: false, error: "Item not found." };
  if (item.type !== "product") return { ok: false, error: "Stock can only be set on products." };

  const auth = await requireMember(item.business_id);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("knowledge_items")
    .update({ stock_quantity: newQuantity })
    .eq("id", itemId)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("updateStock", error);
  revalidatePath("/dashboard/knowledge");
  return { ok: true };
}

export async function deleteKnowledgeItem(id: string): Promise<ActionResult> {
  const supabase = createClient();
  const { data: item } = await supabase.from("knowledge_items").select("business_id").eq("id", id).single();
  if (!item) return { ok: false, error: "Item not found." };

  const auth = await requireMember(item.business_id);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("knowledge_items")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("deleteKnowledgeItem", error);
  revalidatePath("/dashboard/knowledge");
  return { ok: true };
}

export async function resolveKnowledgeGap(id: string): Promise<ActionResult> {
  const supabase = createClient();
  const { data: gap } = await supabase.from("knowledge_gaps").select("business_id").eq("id", id).single();
  if (!gap) return { ok: false, error: "Knowledge gap not found." };

  const auth = await requireMember(gap.business_id);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("knowledge_gaps")
    .update({ resolved: true })
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("resolveKnowledgeGap", error);
  revalidatePath("/dashboard/knowledge");
  return { ok: true };
}

// Conversation control (contract C1): when a human replies, the AI stays quiet until the owner
// clicks "Hand back to AI". The chat function must not call the AI while ai_paused = true.
// Sets status + ai_paused on one conversation of this business and checks that a row really
// changed (RLS or a wrong id would otherwise "succeed" with zero rows updated).
async function setConversationControl(
  auth: Extract<RequireMemberResult, { ok: true }>,
  conversationId: string,
  values: { status: "open" | "handed_off" | "resolved"; ai_paused: boolean },
  context: string
): Promise<ActionResult> {
  const { data, error } = await auth.supabase
    .from("customer_conversations")
    .update(values)
    .eq("id", conversationId)
    .eq("business_id", auth.business.id)
    .select("id");

  if (error) return dbFailure(context, error);
  if (!data || data.length === 0) return { ok: false, error: "Conversation not found." };

  revalidatePath("/dashboard/conversations");
  return { ok: true };
}

export async function sendOwnerReply(
  conversationId: string,
  businessId: string,
  content: string
): Promise<ActionResult> {
  const auth = await requireMember(businessId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const trimmed = content.trim();
  if (!trimmed) return { ok: false, error: "Reply can't be empty." };
  if (trimmed.length > 2000) return { ok: false, error: "Reply must be 2000 characters or fewer." };

  const { data: conversation, error: lookupError } = await auth.supabase
    .from("customer_conversations")
    .select("id, status, ai_paused")
    .eq("id", conversationId)
    .eq("business_id", auth.business.id)
    .maybeSingle();

  if (lookupError) return dbFailure("sendOwnerReply (find conversation)", lookupError);
  if (!conversation) return { ok: false, error: "Conversation not found." };

  // Pause the AI BEFORE the reply is saved, so the AI can't answer the customer in between.
  const paused = await setConversationControl(
    auth,
    conversationId,
    { status: "handed_off", ai_paused: true },
    "sendOwnerReply (pause AI)"
  );
  if (!paused.ok) return paused;

  const { error } = await auth.supabase.from("customer_messages").insert({
    conversation_id: conversationId,
    business_id: auth.business.id,
    sender: "owner",
    content: trimmed,
  });

  if (error) {
    // The reply was not saved, so put the conversation back the way it was (best effort).
    const { error: revertError } = await auth.supabase
      .from("customer_conversations")
      .update({ status: conversation.status, ai_paused: conversation.ai_paused })
      .eq("id", conversationId)
      .eq("business_id", auth.business.id);
    if (revertError) console.error("sendOwnerReply (undo pause):", revertError.message);
    return dbFailure("sendOwnerReply (save reply)", error);
  }

  revalidatePath("/dashboard/conversations");
  return { ok: true };
}

export async function handBackToAi(conversationId: string, businessId: string): Promise<ActionResult> {
  const auth = await requireMember(businessId);
  if (!auth.ok) return { ok: false, error: auth.error };
  if (!conversationId) return { ok: false, error: "Conversation not found." };

  return setConversationControl(auth, conversationId, { status: "open", ai_paused: false }, "handBackToAi");
}

export async function resolveConversation(conversationId: string, businessId: string): Promise<ActionResult> {
  const auth = await requireMember(businessId);
  if (!auth.ok) return { ok: false, error: auth.error };
  if (!conversationId) return { ok: false, error: "Conversation not found." };

  return setConversationControl(auth, conversationId, { status: "resolved", ai_paused: false }, "resolveConversation");
}

export async function addPaymentMethod(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) redirectError("/dashboard/payments", auth.code);

  const methodType = String(formData.get("method_type") || "");
  if (methodType !== "paystack_link" && methodType !== "flutterwave_link" && methodType !== "bank_transfer") {
    redirectError("/dashboard/payments", "payment_type_invalid");
  }

  const labelRaw = String(formData.get("label") || "").trim();
  if (labelRaw.length > LIMITS.paymentLabel) redirectError("/dashboard/payments", "payment_label_too_long");
  const label = labelRaw || null;

  let link: string | null = null;
  let bankName: string | null = null;
  let accountName: string | null = null;
  let accountNumber: string | null = null;

  if (methodType === "bank_transfer") {
    bankName = String(formData.get("bank_name") || "").trim();
    accountName = String(formData.get("account_name") || "").trim();
    const accountNumberRaw = String(formData.get("account_number") || "").trim();

    if (!bankName || !accountName || !accountNumberRaw) {
      redirectError("/dashboard/payments", "bank_details_required");
    }
    if (bankName.length > LIMITS.bankName) redirectError("/dashboard/payments", "bank_name_too_long");
    if (accountName.length > LIMITS.accountName) redirectError("/dashboard/payments", "account_name_too_long");

    // Nigerian account numbers (NUBAN) are exactly 10 digits; spaces/dashes are ignored and only
    // the digits are stored.
    accountNumber = normalizeAccountNumber(accountNumberRaw);
    if (!accountNumber) redirectError("/dashboard/payments", "account_number_invalid");
  } else {
    const linkCheck = checkPaymentLink(methodType, String(formData.get("link") || ""));
    if (!linkCheck.ok) {
      const code: ErrorCode =
        linkCheck.reason === "not_https"
          ? "payment_link_not_https"
          : linkCheck.reason === "wrong_host"
            ? methodType === "paystack_link"
              ? "payment_link_wrong_host_paystack"
              : "payment_link_wrong_host_flutterwave"
            : linkCheck.reason === "too_long"
              ? "payment_link_too_long"
              : "payment_link_invalid";
      redirectError("/dashboard/payments", code);
    }
    link = linkCheck.url;
  }

  const { error } = await auth.supabase.from("payment_methods").insert({
    business_id: auth.business.id,
    method_type: methodType,
    label,
    link,
    bank_name: bankName,
    account_name: accountName,
    account_number: accountNumber,
  });

  if (error) dbRedirect("/dashboard/payments", "addPaymentMethod", error);
  revalidatePath("/dashboard/payments");
  redirectSuccess("/dashboard/payments", "payment_added");
}

export async function deletePaymentMethod(id: string): Promise<ActionResult> {
  const supabase = createClient();
  const { data: method } = await supabase.from("payment_methods").select("business_id").eq("id", id).single();
  if (!method) return { ok: false, error: "Payment method not found." };

  const auth = await requireMember(method.business_id, { ownerOnly: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("payment_methods")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("deletePaymentMethod", error);
  revalidatePath("/dashboard/payments");
  return { ok: true };
}

export async function togglePaymentMethod(id: string, isActive: boolean): Promise<ActionResult> {
  const supabase = createClient();
  const { data: method } = await supabase.from("payment_methods").select("business_id").eq("id", id).single();
  if (!method) return { ok: false, error: "Payment method not found." };

  const auth = await requireMember(method.business_id, { ownerOnly: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("payment_methods")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("togglePaymentMethod", error);
  revalidatePath("/dashboard/payments");
  return { ok: true };
}

const ORDER_STATUSES = ["new", "confirmed", "fulfilled", "cancelled"];

export async function updateOrderStatus(id: string, status: string): Promise<ActionResult> {
  if (!ORDER_STATUSES.includes(status)) return { ok: false, error: "Invalid status." };

  const supabase = createClient();
  const { data: order } = await supabase.from("orders").select("business_id").eq("id", id).single();
  if (!order) return { ok: false, error: "Order not found." };

  const auth = await requireMember(order.business_id);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("orders")
    .update({ status })
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("updateOrderStatus", error);
  revalidatePath("/dashboard/orders");
  return { ok: true };
}

export async function updateBusinessCustomization(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) redirectError("/dashboard/settings", auth.code);

  const avatarUrl = String(formData.get("avatar_url") || "").trim() || null;
  if (!isAllowedAssetUrl(avatarUrl, auth.user.id)) redirectError("/dashboard/settings", "avatar_invalid");

  const wallpaperUrl = String(formData.get("widget_wallpaper_url") || "").trim() || null;
  if (!isAllowedAssetUrl(wallpaperUrl, auth.user.id)) redirectError("/dashboard/settings", "wallpaper_invalid");

  // The widget colour must be #RRGGBB. A bad value is an error, never quietly replaced by the
  // default. (If the form didn't send a colour at all, the saved one is left alone.)
  const themeColorField = formData.get("widget_theme_color");
  const themeColor = themeColorField === null ? null : String(themeColorField).trim();
  if (themeColor !== null && !isHexColor(themeColor)) redirectError("/dashboard/settings", "color_invalid");

  const location = String(formData.get("location") || "").trim();
  if (location.length > LIMITS.location) redirectError("/dashboard/settings", "location_too_long");
  const workingHours = String(formData.get("working_hours") || "").trim();
  if (workingHours.length > LIMITS.workingHours) redirectError("/dashboard/settings", "working_hours_too_long");

  const plan = getPlan(auth.business.plan_tier);

  const update: Record<string, unknown> = {
    avatar_url: avatarUrl,
    location: location || null,
    working_hours: workingHours || null,
  };
  if (themeColor !== null) update.widget_theme_color = themeColor;

  // Plans without wallpaper access never get widget_wallpaper_url touched at
  // all - not even set to null - so downgrading a plan and saving other
  // settings can never silently wipe out a wallpaper saved from an earlier,
  // higher plan.
  if (plan.wallpaperEnabled) {
    update.widget_wallpaper_url = wallpaperUrl;
  }

  const { error } = await auth.supabase.from("businesses").update(update).eq("id", auth.business.id);

  if (error) dbRedirect("/dashboard/settings", "updateBusinessCustomization", error);
  revalidatePath("/dashboard/settings");
  redirectSuccess("/dashboard/settings", "saved");
}

export async function addBusinessLink(formData: FormData): Promise<ActionResult> {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  const label = String(formData.get("label") || "").trim();
  if (!label) return { ok: false, error: "Label is required." };
  if (label.length > LIMITS.linkLabel) {
    return { ok: false, error: `Label must be ${LIMITS.linkLabel} characters or fewer.` };
  }

  const description = String(formData.get("description") || "").trim() || null;
  if (description && description.length > LIMITS.linkDescription) {
    return { ok: false, error: `Description must be ${LIMITS.linkDescription} characters or fewer.` };
  }

  const url = normalizeUrl(String(formData.get("url") || ""));
  if (!url) {
    return { ok: false, error: "Please enter a valid web address (like https://instagram.com/yourshop), email link or phone link." };
  }
  if (url.length > LIMITS.linkUrl) {
    return { ok: false, error: `The link must be ${LIMITS.linkUrl} characters or fewer.` };
  }

  const { error } = await auth.supabase
    .from("business_links")
    .insert({ business_id: auth.business.id, label, url, description });

  if (error) return dbFailure("addBusinessLink", error);
  revalidatePath("/dashboard/settings");
  return { ok: true };
}

export async function deleteBusinessLink(id: string): Promise<ActionResult> {
  const supabase = createClient();
  const { data: link } = await supabase.from("business_links").select("business_id").eq("id", id).single();
  if (!link) return { ok: false, error: "Link not found." };

  const auth = await requireMember(link.business_id, { ownerOnly: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from("business_links")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("deleteBusinessLink", error);
  revalidatePath("/dashboard/settings");
  return { ok: true };
}

export async function inviteTeamMember(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) redirectError("/dashboard/team", auth.code);

  const invitedEmail = String(formData.get("invited_email") || "").trim().toLowerCase();
  if (!isValidEmail(invitedEmail)) redirectError("/dashboard/team", "invite_email_invalid");

  const plan = getPlan(auth.business.plan_tier);
  if (!plan.teamEnabled) redirectError("/dashboard/team", "team_plan_required");

  if (invitedEmail === (auth.user.email || "").trim().toLowerCase()) {
    redirectError("/dashboard/team", "invite_self");
  }

  // Everyone on this team (active members AND pending invites). Compared in code, in lower
  // case, because older rows may have been saved with capital letters.
  const { data: members, error: membersError } = await auth.supabase
    .from("business_members")
    .select("invited_email, status")
    .eq("business_id", auth.business.id);
  if (membersError) dbRedirect("/dashboard/team", "inviteTeamMember (list team)", membersError);

  const rows: { invited_email: string | null; status: string }[] = members ?? [];
  const existing = rows.find((row) => (row.invited_email || "").trim().toLowerCase() === invitedEmail);
  if (existing) {
    redirectError("/dashboard/team", existing.status === "active" ? "invite_already_member" : "invite_already_invited");
  }
  if (rows.length >= LIMITS.teamMax) redirectError("/dashboard/team", "team_full");

  const { error } = await auth.supabase.from("business_members").insert({
    business_id: auth.business.id,
    invited_email: invitedEmail,
    role: "staff",
    status: "pending",
  });

  if (error) {
    // 23505 = the same email was invited at the same moment (unique index on business + lower(email)).
    if (error.code === "23505") redirectError("/dashboard/team", "invite_already_invited");
    // Only if a database-side team cap exists (see report): its error text is exactly "team_full".
    if (error.message === "team_full") redirectError("/dashboard/team", "team_full");
    dbRedirect("/dashboard/team", "inviteTeamMember", error);
  }
  revalidatePath("/dashboard/team");
  redirectSuccess("/dashboard/team", "invite_sent");
}

export async function removeTeamMember(id: string, _formData?: FormData): Promise<ActionResult> {
  const supabase = createClient();
  const { data: member } = await supabase
    .from("business_members")
    .select("business_id, role, user_id")
    .eq("id", id)
    .single();

  if (!member) return { ok: false, error: "Team member not found." };

  const auth = await requireMember(member.business_id, { ownerOnly: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  if (member.role === "owner") return { ok: false, error: "The owner can't be removed." };
  if (member.user_id && member.user_id === auth.user.id) {
    return { ok: false, error: "You can't remove yourself." };
  }

  const { error } = await auth.supabase
    .from("business_members")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.business.id);

  if (error) return dbFailure("removeTeamMember", error);

  if (member.user_id) {
    const { error: pushError } = await auth.supabase
      .from("push_subscriptions")
      .delete()
      .eq("user_id", member.user_id)
      .eq("business_id", auth.business.id);
    if (pushError) console.error("removeTeamMember (push subscriptions):", pushError.message);
  }

  revalidatePath("/dashboard/team");
  return { ok: true };
}

// Several businesses per user (contract C3): remembers which business the person is working in,
// in an httpOnly cookie that getUserBusiness() reads (and only honours for a business they are an
// active member of). The form posts business_id.
export async function switchBusiness(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");

  const businesses = await getUserBusinesses();
  if (!businesses.some((b) => b.id === businessId)) {
    // Not signed in (the dashboard sends them to log in) or not a member of that business.
    redirect(businesses.length === 0 ? "/dashboard" : "/dashboard?error=not_authorized");
  }

  cookies().set(ACTIVE_BUSINESS_COOKIE, businessId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect("/dashboard");
}
