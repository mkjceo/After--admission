import Link from "next/link";
import { signUp } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";

// Fixed, short messages keyed by error code - never render the query string
// itself, so nothing arbitrary (Supabase-specific or otherwise) reaches the
// page as free text.
const ERROR_MESSAGES: Record<string, string> = {
  email_taken: "An account with that email already exists. Try logging in instead.",
  weak_password: "Please choose a password with at least 8 characters.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
  auth_error: "We couldn't create your account. Please try again.",
};

export default function SignupPage({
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
        <h1 className="mb-1 text-2xl">Create your account</h1>
        <p className="mb-8 text-sm text-ink-muted">Set up your business's own AI assistant.</p>

        {errorMessage && (
          <p className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
            {errorMessage}
          </p>
        )}

        <form action={signUp} className="space-y-4">
          <div>
            <label className="field-label" htmlFor="full_name">
              Your name
            </label>
            <input className="field-input" id="full_name" name="full_name" required />
          </div>
          <div>
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input className="field-input" id="email" name="email" type="email" required />
          </div>
          <div>
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <input
              className="field-input"
              id="password"
              name="password"
              type="password"
              minLength={8}
              required
            />
          </div>
          <SubmitButton pendingText="Creating account...">Create account</SubmitButton>
        </form>

        <p className="mt-6 text-sm text-ink-muted">
          Already have an account?{" "}
          <Link href="/login" className="text-ink underline underline-offset-2">
            Log in
          </Link>
        </p>
      </div>
    </main>
  );
}
