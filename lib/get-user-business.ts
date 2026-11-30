import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Business } from "@/lib/types";

// Exactly the columns the app is allowed to read off `businesses`. Deliberately
// an explicit list rather than "*" - internal Paystack token/secret columns on
// this table must never be selected here (or anywhere else in the app).
export const BUSINESS_COLUMNS =
  "id, owner_id, name, slug, public_key, industry, description, ai_tone, ai_instructions, working_hours, plan_tier, conversations_included, created_at, updated_at, avatar_url, widget_theme_color, location, widget_wallpaper_url, first_order_celebrated_at, payment_failed_at";

// Resolves the business the current user belongs to - as owner or invited staff -
// instead of the old owner-only lookup. Used across every dashboard page.
//
// Wrapped in React's cache() so that, within a single request/render pass,
// every server component and server action that calls this only pays for the
// underlying auth + DB round trip once, no matter how many times it's called.
export const getUserBusiness = cache(async () => {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { user: null, business: null, role: null as "owner" | "staff" | null };

  // No .maybeSingle() here on purpose: that throws an error (not just returns
  // null) when a user unexpectedly has more than one active membership row.
  // Ordering + limiting to the oldest membership keeps behavior predictable
  // instead of failing the whole page load in that edge case.
  const { data: memberships } = await supabase
    .from("business_members")
    .select(`role, businesses(${BUSINESS_COLUMNS})`)
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1);

  const membership = memberships?.[0];

  return {
    user,
    business: (membership?.businesses as unknown as Business) ?? null,
    role: (membership?.role as "owner" | "staff") ?? null,
  };
});
