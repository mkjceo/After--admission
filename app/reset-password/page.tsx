import Link from "next/link";
import { updatePassword } from "@/lib/actions";
import { flashMessage } from "@/lib/messages";
import { LIMITS } from "@/lib/validation";
import SubmitButton from "@/components/submit-button";

export default function ResetPasswordPage({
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
        <h1 className="mb-1 text-2xl">Reset your password</h1>
        <p className="mb-8 text-sm text-ink-muted">Choose a new password for your account.</p>

        {errorMessage && (
          <p className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
            {errorMessage}
          </p>
        )}

        <form action={updatePassword} className="space-y-4">
          <div>
            <label className="field-label" htmlFor="password">
              New password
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
          <div>
            <label className="field-label" htmlFor="confirm_password">
              Confirm new password
            </label>
            <input
              className="field-input"
              id="confirm_password"
              name="confirm_password"
              type="password"
              autoComplete="new-password"
              minLength={LIMITS.passwordMin}
              required
            />
          </div>
          <SubmitButton pendingText="Saving...">Save new password</SubmitButton>
        </form>
      </div>
    </main>
  );
}
