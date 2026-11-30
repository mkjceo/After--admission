import Link from "next/link";

// Shown when businesses.payment_failed_at is set. Pass `href` where the owner is not already on
// the billing page (a link to the page you are on would do nothing).
export default function PaymentFailedBanner({ href }: { href?: string }) {
  return (
    <div
      role="alert"
      className="mb-6 flex flex-col gap-2 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <p>Your last payment failed. Pay again on the Billing page to keep your plan.</p>
      {href && (
        <Link
          href={href}
          className="flex min-h-[44px] shrink-0 items-center font-medium underline underline-offset-2 sm:justify-end"
        >
          Go to billing
        </Link>
      )}
    </div>
  );
}
