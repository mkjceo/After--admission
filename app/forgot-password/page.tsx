import Link from "next/link";
import { requestPasswordReset } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";

export default function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: { success?: string };
}) {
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

        {searchParams.success ? (
          <p className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
            {searchParams.success}
          </p>
        ) : (
          <form action={requestPasswordReset} className="space-y-4">
            <div>
              <label className="field-label" htmlFor="email">
                Email
              </label>
              <input className="field-input" id="email" name="email" type="email" required />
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
