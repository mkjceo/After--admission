"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";
import { getPlan } from "@/lib/plans";
import { requireMember } from "@/lib/authz";
import { claimPendingInvites } from "@/lib/invites";
import { normalizeUrl, isHexColor, parsePrice } from "@/lib/validation";
import type { ActionResult } from "@/lib/types";

const SUPABASE_ASSET_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/business-assets/`;

// Empty/null is always allowed (it means "no image"); anything non-empty must
// come from our own Storage bucket, not an arbitrary URL pasted into the form.
function isAllowedAssetUrl(url: string | null): boolean {
  if (!url) return true;
  return url.startsWith(SUPABASE_ASSET_PREFIX);
}

// Maps a raw Supabase Auth error message to a short, stable code. The
// login/signup pages render a fixed message per code - the raw message itself
// is never shown to the user, so nothing Supabase-specific (or attacker
// controlled) ever reaches the query string as free text.
function authErrorCode(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "invalid_credentials";
  if (m.includes("already registered") || m.includes("already exists")) return "email_taken";
  if (m.includes("email not confirmed")) return "email_not_confirmed";
  if (m.includes("password") && (m.includes("short") || m.includes("least") || m.includes("weak"))) {
    return "weak_password";
  }
  if (m.includes("rate limit")) return "rate_limited";
  return "auth_error";
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const fullName = String(formData.get("full_name") || "");

  const supabase = createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (error) redirect(`/signup?error=${encodeURIComponent(authErrorCode(error.message))}`);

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

  if (error) redirect(`/login?error=${encodeURIComponent(authErrorCode(error.message))}`);

  if (data.user?.email_confirmed_at) {
    await claimPendingInvites(supabase, email, data.user.id);
  }

  redirect("/dashboard");
}

export async function signOut() {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();

  if (email) {
    const supabase = createClient();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || getSiteUrl();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
    });
  }

  // Always the same message, whether or not that email has an account -
  // otherwise this endpoint becomes a way to check who has signed up.
  redirect(
    `/forgot-password?success=${encodeURIComponent(
      "If an account exists for that email, we've sent a link to reset the password."
    )}`
  );
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirm_password") || "");

  if (password.length < 8) {
    redirect("/reset-password?error=weak_password");
  }
  if (password !== confirmPassword) {
    redirect("/reset-password?error=mismatch");
  }

  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password });

  if (error) redirect("/reset-password?error=update_failed");

  redirect("/dashboard");
}

// Note: business creation itself now happens directly from the browser
// (app/onboarding/onboarding-form.tsx), not as a Server Action - see that file
// for why. This file no longer has a createBusiness export.

// Stock is a nullable integer: null = not tracked / unlimited. Returns:
//  - null for empty input (not tracked), a non-negative integer otherwise,
//  - undefined when the input is invalid (callers turn that into an error message).
const MAX_STOCK = 1000000;
const STOCK_ERROR = `Stock must be a whole number from 0 to ${MAX_STOCK.toLocaleString("en-US")}, or left blank.`;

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
  if (!auth.ok) redirect(`/dashboard/knowledge?error=${encodeURIComponent(auth.error)}`);

  const type = String(formData.get("type") || "");
  if (type !== "product" && type !== "faq" && type !== "policy") {
    redirect(`/dashboard/knowledge?error=${encodeURIComponent("Invalid type.")}`);
  }

  const title = String(formData.get("title") || "").trim();
  if (!title || title.length > 120) {
    redirect(
      `/dashboard/knowledge?error=${encodeURIComponent("Title is required and must be 120 characters or fewer.")}`
    );
  }

  const content = String(formData.get("content") || "").trim();
  if (!content || content.length > 2000) {
    redirect(
      `/dashboard/knowledge?error=${encodeURIComponent("Details are required and must be 2000 characters or fewer.")}`
    );
  }

  const priceRaw = String(formData.get("price") || "");
  const price = priceRaw ? parsePrice(priceRaw) : null;
  if (priceRaw && price === null) {
    redirect(`/dashboard/knowledge?error=${encodeURIComponent("Enter a valid, non-negative price.")}`);
  }

  // Stock only applies to products; for FAQs/policies it is always null (not tracked).
  const stockQuantity = type === "product" ? parseStockInput(String(formData.get("stock_quantity") ?? "")) : null;
  if (stockQuantity === undefined) {
    redirect(`/dashboard/knowledge?error=${encodeURIComponent(STOCK_ERROR)}`);
  }

  const imageUrlRaw = String(formData.get("image_url") || "") || null;
  if (!isAllowedAssetUrl(imageUrlRaw)) {
    redirect(`/dashboard/knowledge?error=${encodeURIComponent("Invalid image.")}`);
  }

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

  if (error) redirect(`/dashboard/knowledge?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/knowledge");
  redirect(`/dashboard/knowledge?success=${encodeURIComponent("Added to your AI's knowledge")}`);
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

  if (error) return { ok: false, error: error.message };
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

  if (error) return { ok: false, error: error.message };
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

  if (error) return { ok: false, error: error.message };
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

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/knowledge");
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

  const { data: conversation } = await auth.supabase
    .from("customer_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("business_id", auth.business.id)
    .maybeSingle();

  if (!conversation) return { ok: false, error: "Conversation not found." };

  const { error } = await auth.supabase.from("customer_messages").insert({
    conversation_id: conversationId,
    business_id: auth.business.id,
    sender: "owner",
    content: trimmed,
  });

  if (error) return { ok: false, error: error.message };

  await auth.supabase
    .from("customer_conversations")
    .update({ status: "resolved" })
    .eq("id", conversationId)
    .eq("business_id", auth.business.id);

  revalidatePath("/dashboard/conversations");
  return { ok: true };
}

export async function addPaymentMethod(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) redirect(`/dashboard/payments?error=${encodeURIComponent(auth.error)}`);

  const methodType = String(formData.get("method_type") || "");
  if (methodType !== "paystack_link" && methodType !== "flutterwave_link" && methodType !== "bank_transfer") {
    redirect(`/dashboard/payments?error=${encodeURIComponent("Invalid payment method type.")}`);
  }

  const label = String(formData.get("label") || "").trim().slice(0, 60) || null;

  let link: string | null = null;
  let bankName: string | null = null;
  let accountName: string | null = null;
  let accountNumber: string | null = null;

  if (methodType === "bank_transfer") {
    bankName = String(formData.get("bank_name") || "").trim().slice(0, 100) || null;
    accountName = String(formData.get("account_name") || "").trim().slice(0, 100) || null;
    const accountNumberRaw = String(formData.get("account_number") || "").trim();

    if (!bankName || !accountName || !accountNumberRaw) {
      redirect(`/dashboard/payments?error=${encodeURIComponent("All bank details are required.")}`);
    }
    if (!/^[\d\s]{4,40}$/.test(accountNumberRaw)) {
      redirect(
        `/dashboard/payments?error=${encodeURIComponent("Account number must contain only digits and spaces.")}`
      );
    }
    accountNumber = accountNumberRaw;
  } else {
    const normalized = normalizeUrl(String(formData.get("link") || ""));
    if (!normalized) {
      redirect(`/dashboard/payments?error=${encodeURIComponent("Please enter a valid http(s) payment link.")}`);
    }
    link = normalized;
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

  if (error) redirect(`/dashboard/payments?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/payments");
  redirect(`/dashboard/payments?success=${encodeURIComponent("Payment method added")}`);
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

  if (error) return { ok: false, error: error.message };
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

  if (error) return { ok: false, error: error.message };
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

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/orders");
  return { ok: true };
}

export async function updateBusinessCustomization(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) redirect(`/dashboard/settings?error=${encodeURIComponent(auth.error)}`);

  const avatarUrl = String(formData.get("avatar_url") || "") || null;
  if (!isAllowedAssetUrl(avatarUrl)) {
    redirect(`/dashboard/settings?error=${encodeURIComponent("Invalid profile picture.")}`);
  }

  const wallpaperUrl = String(formData.get("widget_wallpaper_url") || "") || null;
  if (!isAllowedAssetUrl(wallpaperUrl)) {
    redirect(`/dashboard/settings?error=${encodeURIComponent("Invalid wallpaper image.")}`);
  }

  const themeColorRaw = String(formData.get("widget_theme_color") || "#14213D");
  const themeColor = isHexColor(themeColorRaw) ? themeColorRaw : "#14213D";

  const location = String(formData.get("location") || "").trim().slice(0, 120) || null;
  const workingHours = String(formData.get("working_hours") || "").trim().slice(0, 120) || null;

  const plan = getPlan(auth.business.plan_tier);

  const update: Record<string, unknown> = {
    avatar_url: avatarUrl,
    widget_theme_color: themeColor,
    location,
    working_hours: workingHours,
  };

  // Plans without wallpaper access never get widget_wallpaper_url touched at
  // all - not even set to null - so downgrading a plan and saving other
  // settings can never silently wipe out a wallpaper saved from an earlier,
  // higher plan.
  if (plan.wallpaperEnabled) {
    update.widget_wallpaper_url = wallpaperUrl;
  }

  const { error } = await auth.supabase.from("businesses").update(update).eq("id", auth.business.id);

  if (error) redirect(`/dashboard/settings?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/settings");
  redirect(`/dashboard/settings?success=${encodeURIComponent("Saved")}`);
}

export async function addBusinessLink(formData: FormData): Promise<ActionResult> {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  const label = String(formData.get("label") || "").trim();
  if (!label) return { ok: false, error: "Label is required." };
  if (label.length > 60) return { ok: false, error: "Label must be 60 characters or fewer." };

  const description = String(formData.get("description") || "").trim() || null;
  if (description && description.length > 200) {
    return { ok: false, error: "Description must be 200 characters or fewer." };
  }

  const url = normalizeUrl(String(formData.get("url") || ""));
  if (!url) return { ok: false, error: "Please enter a valid http(s) URL." };

  const { error } = await auth.supabase
    .from("business_links")
    .insert({ business_id: auth.business.id, label, url, description });

  if (error) return { ok: false, error: error.message };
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

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/settings");
  return { ok: true };
}

export async function inviteTeamMember(formData: FormData) {
  const businessId = String(formData.get("business_id") || "");
  const auth = await requireMember(businessId, { ownerOnly: true });
  if (!auth.ok) redirect(`/dashboard/team?error=${encodeURIComponent(auth.error)}`);

  const invitedEmail = String(formData.get("invited_email") || "").trim().toLowerCase();
  if (!invitedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) {
    redirect(`/dashboard/team?error=${encodeURIComponent("Enter a valid email address.")}`);
  }

  const plan = getPlan(auth.business.plan_tier);
  if (!plan.teamEnabled) {
    redirect(
      `/dashboard/team?error=${encodeURIComponent("Team accounts are available on Growth and Business plans.")}`
    );
  }

  if (invitedEmail === (auth.user.email || "").trim().toLowerCase()) {
    redirect(`/dashboard/team?error=${encodeURIComponent("You can't invite yourself.")}`);
  }

  const { data: existing } = await auth.supabase
    .from("business_members")
    .select("id")
    .eq("business_id", auth.business.id)
    .eq("invited_email", invitedEmail)
    .maybeSingle();

  if (existing) {
    redirect(`/dashboard/team?error=${encodeURIComponent("That email has already been invited.")}`);
  }

  const { error } = await auth.supabase.from("business_members").insert({
    business_id: auth.business.id,
    invited_email: invitedEmail,
    role: "staff",
    status: "pending",
  });

  if (error) redirect(`/dashboard/team?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/team");
  redirect(
    `/dashboard/team?success=${encodeURIComponent("Invited. They'll get access as soon as they sign up.")}`
  );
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

  if (error) return { ok: false, error: error.message };

  if (member.user_id) {
    await auth.supabase
      .from("push_subscriptions")
      .delete()
      .eq("user_id", member.user_id)
      .eq("business_id", auth.business.id);
  }

  revalidatePath("/dashboard/team");
  return { ok: true };
}
