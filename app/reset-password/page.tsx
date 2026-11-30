import Link from "next/link";
import { updatePassword } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";

// Fixed, short messages keyed by error code - never render the query string
// itself, so nothing arbitrary reaches the page as free text.
const ERROR_MESSAGES: Record<string, string> = {
  weak_password: "Password must be at least 8 characters.",
  mismatch: "Passwords don't match.",
  update_failed: "We couldn't update your password. Please try again.",
  link_expired: "That link has expired. Request a new password reset email.",
};

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  const errorMessage = searchParams.error
    ? ERROR_MESSAGES[searchParams.error] ?? ERROR_MESSAGES.update_failed
    : null;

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
              minLength={8}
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
              minLength={8}
              required
            />
          </div>
          <SubmitButton pendingText="Saving...">Save new password</SubmitButton>
        </form>
      </div>
    </main>
  );
}
