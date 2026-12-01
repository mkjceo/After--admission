import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import type { Order } from "@/lib/types";
import OrdersList from "./orders-list";
import FirstOrderCelebration from "./first-order-celebration";

const PAGE_SIZE = 50;
const MAX_LIMIT = 1000;

// ?limit= is how many orders to show; "Show more" asks for PAGE_SIZE more. Anything that is not
// a sensible number falls back to the first page.
function parseLimit(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(n) || n < PAGE_SIZE) return PAGE_SIZE;
  return Math.min(n, MAX_LIMIT);
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: { limit?: string };
}) {
  const { user, business } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  const supabase = createClient();
  const limit = parseLimit(searchParams.limit);

  // Newest first. One extra row tells us whether there is more to show, without a count query.
  const { data } = await supabase
    .from("orders")
    .select("*")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false })
    .range(0, limit);
  const hasMore = (data?.length ?? 0) > limit;
  const orders = ((data ?? []) as Order[]).slice(0, limit);

  // Whether this is the owner's very first order is decided here (read-only); the celebration
  // is claimed and shown by a client component, never by writing during this render.
  const maybeFirstOrder = orders.length > 0 && !business.first_order_celebrated_at;

  return (
    <div className="max-w-3xl">
      {maybeFirstOrder && <FirstOrderCelebration businessId={business.id} />}

      <h1 className="mb-1 text-2xl">Orders</h1>
      <p className="mb-8 text-sm text-ink-muted">
        When your AI detects a customer has confirmed they want to buy something, it captures it
        here automatically instead of it staying buried in the chat.
      </p>
      <OrdersList orders={orders} />

      {hasMore && (
        <div className="mt-4 text-center">
          <Link
            href={`/dashboard/orders?limit=${Math.min(limit + PAGE_SIZE, MAX_LIMIT)}`}
            scroll={false}
            className="btn-secondary min-h-[44px] w-full sm:w-auto"
          >
            Show more
          </Link>
        </div>
      )}
    </div>
  );
}
