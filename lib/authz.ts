import { createClient } from "@/lib/supabase/server";
import { getMembership } from "@/lib/get-user-business";

type MembershipResult = Awaited<ReturnType<typeof getMembership>>;

type RequireMemberSuccess = {
  ok: true;
  supabase: ReturnType<typeof createClient>;
  user: NonNullable<MembershipResult["user"]>;
  business: NonNullable<MembershipResult["business"]>;
  role: "owner" | "staff";
};

// `error` is readable text (for actions that return a result to the browser); `code` is the
// short flash code from lib/messages.ts (for actions that redirect - the URL only ever gets the code).
type RequireMemberFailure = {
  ok: false;
  error: string;
  code: "missing_business" | "not_signed_in" | "not_authorized" | "owner_only" | "something_went_wrong";
};

export type RequireMemberResult = RequireMemberSuccess | RequireMemberFailure;

// Every mutating server action should call this first, with the business_id
// it was handed (from a hidden form field, or looked up from the row being
// mutated) - never trusting that id on its own. Confirms there's a signed-in
// user, that they are an active member of exactly that business (it does not
// have to be the one currently selected in the dashboard - a person can belong to
// several), and (optionally) that their role on it is "owner". Returns a
// ready-to-use server Supabase client plus the resolved user/business/role on
// success, or a { ok: false, error, code } to surface directly back to the caller.
export async function requireMember(
  businessId: string,
  options: { ownerOnly?: boolean } = {}
): Promise<RequireMemberResult> {
  if (!businessId) {
    return { ok: false, error: "Missing business.", code: "missing_business" };
  }

  let membership: MembershipResult;
  try {
    membership = await getMembership(businessId);
  } catch {
    // Already logged by getMembership's loader. A temporary database problem is not "not allowed".
    return { ok: false, error: "Something went wrong. Please try again.", code: "something_went_wrong" };
  }
  const { user, business, role } = membership;

  if (!user) {
    return { ok: false, error: "You must be signed in.", code: "not_signed_in" };
  }

  if (!business || !role) {
    return { ok: false, error: "Not authorized for this business.", code: "not_authorized" };
  }

  if (options.ownerOnly && role !== "owner") {
    return { ok: false, error: "Only the business owner can do this.", code: "owner_only" };
  }

  return { ok: true, supabase: createClient(), user, business, role };
}
