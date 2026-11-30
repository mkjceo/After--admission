import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { claimPendingInvites } from "@/lib/invites";

// Only ever redirect to a same-site path, so this can't be used as an open
// redirect (e.g. ?next=https://evil.example or ?next=//evil.example).
function safeNextPath(next: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/dashboard";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      // Expired/already-used/invalid code - send them somewhere they can
      // recover from (log in again, or request a fresh reset link) instead
      // of silently landing on /dashboard while still signed out.
      return NextResponse.redirect(`${origin}/login?error=link_expired`);
    }

    // This is where a brand-new signup lands after clicking their
    // confirmation link (see lib/actions.ts signUp / /signup/check-email),
    // and also where a password-reset link lands on its way to
    // /reset-password. Claim invites here rather than in signUp itself
    // whenever confirmation was required to get a session.
    if (data.user?.email && data.user.email_confirmed_at) {
      await claimPendingInvites(supabase, data.user.email.trim().toLowerCase(), data.user.id);
    }
  }

  return NextResponse.redirect(`${origin}${next}`);
}
