import Link from "next/link";

export default function CheckEmailPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm text-center">
        <Link href="/" className="mb-8 inline-block font-display text-lg font-medium text-ink">
          SAMA
        </Link>
        <h1 className="mb-1 text-2xl">Check your inbox</h1>
        <p className="mb-8 text-sm text-ink-muted">
          We've sent a confirmation link to the email you signed up with. Click it to activate
          your account, then come back here to log in.
        </p>
        <Link href="/login" className="text-sm text-ink underline underline-offset-2">
          Back to login
        </Link>
      </div>
    </main>
  );
}
