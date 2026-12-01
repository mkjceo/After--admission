import { cache } from "react";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Business } from "@/lib/types";

// Exactly the columns the app is allowed to read off `businesses`. Deliberately
// an explicit list rather than "*" - internal Paystack token/secret columns on
// this table must never be selected here (or anywhere else in the app).
export const BUSINESS_COLUMNS =
  "id, owner_id, name, slug, public_key, industry, description, ai_tone, ai_instructions, working_hours, plan_tier, conversations_included, created_at, updated_at, avatar_url, widget_theme_color, location, widget_wallpaper_url, first_order_celebrated_at, payment_failed_at";

// httpOnly cookie that remembers which of their businesses a person is working in.
// Written by the switchBusiness action; only honoured if they are an active member of it.
export const ACTIVE_BUSINESS_COOKIE = "sama_active_business";

type Role = "owner" | "staff";
type Membership = { role: Role; business: Business };

// Same shape getUserBusiness() has always returned: signed out = all null.
type UserBusiness =
  | { user: null; business: null; role: null }
  | { user: User; business: Business | null; role: Role | null };

// Every active membership of the signed-in user, oldest first - one auth + one DB round trip
// per request (React cache), shared by everything below. Throws on a database error: a
// temporary problem must show the error page, never look like "you have no business" (which
// would send an existing owner to onboarding).
const loadMemberships = cache(async (): Promise<{ user: User | null; memberships: Membership[] }> => {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // "No session" is a normal signed-out state. A server/network failure is not.
  if (authError && (authError.name === "AuthRetryableFetchError" || (authError.status ?? 0) >= 500)) {
    console.error("getUserBusiness: auth lookup failed:", authError.message);
    throw new Error("Could not check your login. Please try again.");
  }
  if (!user) return { user: null, memberships: [] };

  const { data, error } = await supabase
    .from("business_members")
    .select(`role, businesses(${BUSINESS_COLUMNS})`)
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at", { ascending: true });

  if (error) {
    console.error("getUserBusiness: could not load memberships:", error.message);
    throw new Error("Could not load your business. Please try again.");
  }

  const memberships: Membership[] = [];
  for (const row of data ?? []) {
    const business = row.businesses as unknown as Business | null;
    if (business) memberships.push({ role: row.role as Role, business });
  }
  return { user, memberships };
});

// Resolves the business the current user is working in - as owner or invited staff. Used across
// every dashboard page. A person can belong to several businesses: the one named in the
// sama_active_business cookie wins (if they are an active member of it), otherwise their oldest
// membership. Throws on a database error (see above).
//
// Wrapped in React's cache() so that, within a single request/render pass,
// every server component and server action that calls this only pays for the
// underlying work once, no matter how many times it's called.
export const getUserBusiness = cache(async (): Promise<UserBusiness> => {
  const { user, memberships } = await loadMemberships();

  if (!user) return { user: null, business: null, role: null };

  const activeId = cookies().get(ACTIVE_BUSINESS_COOKIE)?.value;
  const chosen: Membership | undefined =
    (activeId ? memberships.find((m) => m.business.id === activeId) : undefined) ?? memberships[0];

  return {
    user,
    business: chosen?.business ?? null,
    role: chosen?.role ?? null,
  };
});

// All businesses the signed-in user is an active member of (for a "Switch business" control).
// Empty when signed out. Throws on a database error.
export async function getUserBusinesses(): Promise<{ id: string; name: string; role: Role }[]> {
  const { memberships } = await loadMemberships();
  return memberships.map((m) => ({ id: m.business.id, name: m.business.name, role: m.role }));
}

// The signed-in user's membership in one specific business, whichever one is "active" -
// used by requireMember so an action works on the business it was given. Null if they aren't an
// active member of it. Throws on a database error.
export async function getMembership(businessId: string) {
  const { user, memberships } = await loadMemberships();
  const found = memberships.find((m) => m.business.id === businessId);
  return { user, business: found?.business ?? null, role: found?.role ?? null };
}
