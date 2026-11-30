import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";

type UserBusinessResult = Awaited<ReturnType<typeof getUserBusiness>>;

type RequireMemberSuccess = {
  ok: true;
  supabase: ReturnType<typeof createClient>;
  user: NonNullable<UserBusinessResult["user"]>;
  business: NonNullable<UserBusinessResult["business"]>;
  role: "owner" | "staff";
};

type RequireMemberFailure = {
  ok: false;
  error: string;
};

export type RequireMemberResult = RequireMemberSuccess | RequireMemberFailure;

// Every mutating server action should call this first, with the business_id
// it was handed (from a hidden form field, or looked up from the row being
// mutated) - never trusting that id on its own. Confirms there's a signed-in
// user, that the user's own business actually matches the id given, and
// (optionally) that their role on it is "owner". Returns a ready-to-use
// server Supabase client plus the resolved user/business/role on success, or
// a { ok: false, error } to surface directly back to the caller.
export async function requireMember(
  businessId: string,
  options: { ownerOnly?: boolean } = {}
): Promise<RequireMemberResult> {
  if (!businessId) {
    return { ok: false, error: "Missing business." };
  }

  const { user, business, role } = await getUserBusiness();

  if (!user || !business || !role) {
    return { ok: false, error: "You must be signed in." };
  }

  if (business.id !== businessId) {
    return { ok: false, error: "Not authorized for this business." };
  }

  if (options.ownerOnly && role !== "owner") {
    return { ok: false, error: "Only the business owner can do this." };
  }

  return { ok: true, supabase: createClient(), user, business, role };
}
