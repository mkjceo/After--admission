import Link from "next/link";
import { signUp } from "@/lib/actions";
import { flashMessage } from "@/lib/messages";
import { LIMITS } from "@/lib/validation";
import SubmitButton from "@/components/submit-button";

export default function SignupPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  // The URL only carries a short code; the text comes from lib/messages.ts (unknown code = no message).
  const errorMessage = flashMessage("error", searchParams.error);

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
            <input
              className="field-input"
              id="full_name"
              name="full_name"
              autoComplete="name"
              maxLength={LIMITS.fullName}
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input
              className="field-input"
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={LIMITS.email}
              required
            />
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
              autoComplete="new-password"
              minLength={LIMITS.passwordMin}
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
