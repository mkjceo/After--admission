import Link from "next/link";
import { requestPasswordReset } from "@/lib/actions";
import { flashMessage } from "@/lib/messages";
import SubmitButton from "@/components/submit-button";

export default function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: { success?: string; error?: string };
}) {
  // The URL only carries a short code; the text comes from lib/messages.ts (unknown code = no message).
  const successMessage = flashMessage("success", searchParams.success);
  const errorMessage = flashMessage("error", searchParams.error);

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 block font-display text-lg font-medium text-ink">
          SAMA
        </Link>
        <h1 className="mb-1 text-2xl">Forgot password</h1>
        <p className="mb-8 text-sm text-ink-muted">
          Enter your email and, if we find an account, we'll send a link to reset your password.
        </p>

        {errorMessage && (
          <p className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
            {errorMessage}
          </p>
        )}

        {successMessage ? (
          <p className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
            {successMessage}
          </p>
        ) : (
          <form action={requestPasswordReset} className="space-y-4">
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
                maxLength={254}
                required
              />
            </div>
            <SubmitButton pendingText="Sending...">Send reset link</SubmitButton>
          </form>
        )}

        <p className="mt-6 text-sm text-ink-muted">
          <Link href="/login" className="text-ink underline underline-offset-2">
            Back to login
          </Link>
        </p>
      </div>
    </main>
  );
}
