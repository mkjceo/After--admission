import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { claimPendingInvites } from "@/lib/invites";

// Only ever redirect to a same-site path, so this can't be used as an open
// redirect (e.g. ?next=https://evil.example or ?next=//evil.example).
function safeNextPath(next: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/dashboard";
}

// Kept local rather than imported from @supabase/supabase-js since we can't
// verify (no network access in this environment) that the installed version
// exports this exact type name - see report. Only the two values actually
// used by our email templates ("signup", "recovery") matter here, but the
// full set is accepted in case other Supabase-issued links use this route.
type EmailOtpType = "signup" | "recovery" | "invite" | "email_change" | "email";
const VALID_OTP_TYPES: EmailOtpType[] = ["signup", "recovery", "invite", "email_change", "email"];

// Handles Supabase's token_hash-based email confirmation links (used by the
// "Confirm signup" and "Reset password" email templates - see report for the
// exact template URLs to paste into the Supabase dashboard). This is
// distinct from app/auth/callback/route.ts, which handles PKCE "code"-based
// links.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const typeParam = searchParams.get("type");
  const next = safeNextPath(searchParams.get("next"));

  const type = VALID_OTP_TYPES.find((candidate) => candidate === typeParam);

  if (tokenHash && type) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });

    if (!error) {
      if (data.user?.email && data.user.email_confirmed_at) {
        await claimPendingInvites(supabase, data.user.email.trim().toLowerCase(), data.user.id);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Missing/invalid token_hash, unrecognized type, or a failed verifyOtp
  // (expired/already-used link) all land here.
  return NextResponse.redirect(`${origin}/login?error=link_expired`);
}
