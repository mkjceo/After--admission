import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Order not found",
  robots: { index: false, follow: false },
};

export default function OrderNotFound() {
  return (
    <main className="flex min-h-screen min-h-[100dvh] items-center justify-center bg-paper px-6">
      <div className="max-w-sm text-center">
        <h1 className="text-xl text-ink">We couldn't find that order</h1>
        <p className="mt-2 text-sm text-ink-muted">
          The link may be incomplete or mistyped. Please check that you copied the whole link, or ask the business
          to send it again.
        </p>
      </div>
    </main>
  );
}
