import Link from "next/link";
import { signIn } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";

// Fixed, short messages keyed by error code - never render the query string
// itself, so nothing arbitrary (Supabase-specific or otherwise) reaches the
// page as free text.
const ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Please confirm your email first - check your inbox for the link.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
  auth_error: "We couldn't log you in. Please try again.",
  link_expired: "That link has expired. Please try again.",
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  const errorMessage = searchParams.error
    ? ERROR_MESSAGES[searchParams.error] ?? ERROR_MESSAGES.auth_error
    : null;

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 block font-display text-lg font-medium text-ink">
          SAMA
        </Link>
        <h1 className="mb-1 text-2xl">Log in</h1>
        <p className="mb-8 text-sm text-ink-muted">Welcome back to your dashboard.</p>

        {errorMessage && (
          <p className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
            {errorMessage}
          </p>
        )}

        <form action={signIn} className="space-y-4">
          <div>
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input className="field-input" id="email" name="email" type="email" required />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="field-label" htmlFor="password">
                Password
              </label>
              <Link href="/forgot-password" className="text-xs text-ink-muted underline underline-offset-2">
                Forgot password?
              </Link>
            </div>
            <input className="field-input" id="password" name="password" type="password" required />
          </div>
          <SubmitButton pendingText="Logging in...">Log in</SubmitButton>
        </form>

        <p className="mt-6 text-sm text-ink-muted">
          New here?{" "}
          <Link href="/signup" className="text-ink underline underline-offset-2">
            Create a business account
          </Link>
        </p>
      </div>
    </main>
  );
}
