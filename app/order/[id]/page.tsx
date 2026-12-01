import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/types";
import RefreshButton from "@/components/refresh-button";

// Public page: no login. The order's own UUID is the lookup token, so the link itself is the
// secret. Never add a listing, search, or "recent orders" view here.
export const dynamic = "force-dynamic";

// The link is a bearer token: keep it out of search engines and out of Referer headers.
export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const DEFAULT_THEME_COLOR = "#14213D"; // same fallback the chat widget uses
const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Dates are rendered on the server, where the runtime timezone is usually UTC. An explicit
// zone keeps the "placed on" date right for customers near midnight. Change this if the
// product ever serves businesses outside West Africa.
const DISPLAY_TIME_ZONE = "Africa/Lagos";

// Shape returned by the get_order_public() database function (see the report for its SQL).
type PublicOrder = {
  id: string;
  items: string;
  delivery_details: string | null;
  status: string;
  created_at: string;
  business_id: string;
  business_name: string | null;
  business_slug: string | null;
  business_avatar_url: string | null;
  business_theme_color: string | null;
};

// Real values of OrderStatus in lib/types.ts: "new" | "confirmed" | "fulfilled" | "cancelled".
// There is no "preparing" or "out for delivery" status, so this page never claims either.
const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "Received",
  confirmed: "Confirmed",
  fulfilled: "Completed",
  cancelled: "Cancelled",
};

// Steps shown in the progress bar for a live (non-cancelled) order.
const PROGRESS_STEPS: OrderStatus[] = ["new", "confirmed", "fulfilled"];

function isOrderStatus(value: string): value is OrderStatus {
  // Object.hasOwn, not `in`: `in` also matches inherited keys such as "toString".
  return Object.hasOwn(STATUS_LABEL, value);
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: DISPLAY_TIME_ZONE,
  });
}

function statusMessage(status: string, placedOn: string, businessName: string): string {
  const placed = placedOn ? `Your order was placed on ${placedOn}.` : "Your order has been placed.";
  switch (status) {
    case "new":
      return `${placed} ${businessName} will confirm it soon.`;
    case "confirmed":
      return `${placed} ${businessName} has confirmed it.`;
    case "fulfilled":
      return `${placed} It's complete. Thank you!`;
    case "cancelled":
      return `${placed} It has since been cancelled. Chat with us if you have questions.`;
    default:
      return placed;
  }
}

export default async function OrderPage({ params }: { params: { id: string } }) {
  // A non-UUID would make Postgres throw "invalid input syntax for type uuid"; treat it as
  // simply not found without touching the database.
  if (!UUID.test(params.id)) notFound();

  const supabase = createClient();

  // One lookup by id through a narrow database function, NOT a direct select on `orders`.
  // Row-level security can't limit an anon SELECT policy to "the id being asked for", so a
  // plain policy would let anyone list every order. The function returns one row, and only
  // these columns: id, items, delivery_details, status, created_at, business_id, plus the
  // business's name, slug, avatar_url and widget_theme_color. It never returns customer_ref.
  const { data, error } = await supabase.rpc("get_order_public", { p_id: params.id }).maybeSingle();

  if (error || !data) notFound();
  const order = data as PublicOrder;

  const businessName = order.business_name ?? "Your order";
  const themeColor =
    order.business_theme_color && HEX_COLOR.test(order.business_theme_color.trim())
      ? order.business_theme_color.trim()
      : DEFAULT_THEME_COLOR;
  const business = { slug: order.business_slug, avatar_url: order.business_avatar_url };

  const placedOn = formatDate(order.created_at);
  const isCancelled = order.status === "cancelled";
  const known = isOrderStatus(order.status);
  const statusLabel = known ? STATUS_LABEL[order.status as OrderStatus] : "Order placed";
  const currentStep = PROGRESS_STEPS.indexOf(order.status as OrderStatus);

  return (
    <main className="min-h-screen min-h-[100dvh] bg-paper px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-md">
        <header className="mb-5 flex items-center gap-3">
          {business.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={business.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover" />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-full font-display text-lg text-white"
              style={{ backgroundColor: themeColor }}
            >
              {businessName.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">Order from</p>
            <h1 className="break-words text-lg leading-tight text-ink">{businessName}</h1>
          </div>
        </header>

        <section className="card overflow-hidden" aria-labelledby="order-status">
          <div className="h-1.5" style={{ backgroundColor: themeColor }} />
          <div className="p-5">
            <p className="text-xs uppercase tracking-wide text-ink-muted">Status</p>
            <h2 id="order-status" className="mt-1 text-2xl text-ink">
              {statusLabel}
            </h2>
            <p className="mt-2 text-sm text-ink-muted">{statusMessage(order.status, placedOn, order.business_name ?? "The business")}</p>

            {known && !isCancelled && (
              <ol className="mt-5 flex items-center gap-2" aria-label="Order progress">
                {PROGRESS_STEPS.map((step, i) => {
                  const reached = i <= currentStep;
                  return (
                    <li key={step} className="flex-1" aria-current={i === currentStep ? "step" : undefined}>
                      <div
                        className={`h-1.5 rounded-full ${reached ? "" : "bg-line"}`}
                        style={reached ? { backgroundColor: themeColor } : undefined}
                      />
                      <p className={`mt-1.5 text-xs ${reached ? "font-medium text-ink" : "text-ink-muted"}`}>
                        {STATUS_LABEL[step]}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>

        <section className="card mt-4 p-5" aria-labelledby="order-items">
          <h2 id="order-items" className="text-sm text-ink-muted">
            Items
          </h2>
          {/* whitespace-pre-line: items is free text and may contain line breaks. */}
          <p className="mt-1 whitespace-pre-line break-words text-ink">{order.items}</p>

          {order.delivery_details && (
            <>
              <h2 className="mt-5 text-sm text-ink-muted">Delivery details</h2>
              <p className="mt-1 whitespace-pre-line break-words text-ink">{order.delivery_details}</p>
            </>
          )}
        </section>

        {/* v1: the customer reloads to see changes. To add live updates later, poll here
            (e.g. a small client component that calls router.refresh() every 30-60s while the
            tab is visible and status is "new" or "confirmed"; components/use-visible-interval.ts
            already exists for that). The Server Component above needs no changes. */}
        <div className="mt-4 flex justify-center">
          <RefreshButton />
        </div>

        {business.slug && (
          <div className="mt-8 border-t border-line pt-6 text-center">
            <p className="mb-3 text-sm text-ink-muted">Questions about your order?</p>
            <Link href={`/widget/${business.slug}`} className="btn-primary min-h-[44px]">
              Chat with us
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
