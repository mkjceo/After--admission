import Link from "next/link";
import { signIn } from "@/lib/actions";
import { flashMessage } from "@/lib/messages";
import SubmitButton from "@/components/submit-button";

export default function LoginPage({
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
          <div>
            <div className="flex items-center justify-between">
              <label className="field-label" htmlFor="password">
                Password
              </label>
              <Link href="/forgot-password" className="text-xs text-ink-muted underline underline-offset-2">
                Forgot password?
              </Link>
            </div>
            <input
              className="field-input"
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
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
