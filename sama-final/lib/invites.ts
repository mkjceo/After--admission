import type { createClient } from "@/lib/supabase/server";

// Claims all pending team invites for the currently authenticated user by
// calling the public.claim_pending_invites() Postgres function
// (SECURITY DEFINER). That function checks the caller's own confirmed email
// itself via the caller's session, so it takes no arguments - email/userId
// are kept as parameters here only so call sites (signIn, signUp, the auth
// callback/confirm routes) don't need to change; they're unused by the RPC.
// Those call sites should keep guarding this call on email_confirmed_at,
// since the RPC assumes it's only invoked for a confirmed user.
export async function claimPendingInvites(
  supabase: ReturnType<typeof createClient>,
  _email: string,
  _userId: string
): Promise<number> {
  const { data, error } = await supabase.rpc("claim_pending_invites");

  if (error) {
    console.error("claim_pending_invites failed:", error.message);
    return 0;
  }

  return typeof data === "number" ? data : 0;
}
