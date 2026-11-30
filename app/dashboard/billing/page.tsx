import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import { getPlan, currency } from "@/lib/plans";
import type { PlanTier } from "@/lib/types";
import PaymentFailedBanner from "@/components/payment-failed-banner";
import RefreshButton from "@/components/refresh-button";
import UpgradeButton from "./upgrade-button";

// Cheapest to most expensive. Position in this list is what "above your plan" means.
const TIER_ORDER: PlanTier[] = ["starter", "growth", "business"];

function currentPeriod() {
  return new Date().toISOString().slice(0, 7) + "-01";
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: { checkout?: string };
}) {
  const { user, business, role } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");
  if (role !== "owner") redirect("/dashboard");

  const supabase = createClient();
  const { data: usage } = await supabase
    .from("usage_counters")
    .select("conversations_count")
    .eq("business_id", business.id)
    .eq("period_month", currentPeriod())
    .maybeSingle();

  const plan = getPlan(business.plan_tier);
  // getPlan() falls back to Starter for an unknown tier, so treat an unknown tier as Starter here too.
  const currentIndex = Math.max(0, TIER_ORDER.indexOf(business.plan_tier));
  const used = usage?.conversations_count ?? 0;
  const overage = Math.max(0, used - plan.includedConversations);
  const overageCost = overage * plan.overageRate;
  const estimatedTotal = plan.basePrice + overageCost;
  const percent =
    plan.includedConversations > 0 ? Math.min(100, Math.round((used / plan.includedConversations) * 100)) : 0;

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl">Billing</h1>
      <p className="mb-8 text-sm text-ink-muted">Your plan, this month's usage, and what it costs.</p>

      {business.payment_failed_at && <PaymentFailedBanner />}

      {searchParams.checkout === "complete" && (
        // Deliberately neutral: coming back from Paystack does not prove the payment succeeded.
        <div
          role="status"
          className="mb-4 flex flex-col gap-3 rounded-sm border border-line bg-white px-3.5 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <p>We'll update your plan as soon as Paystack confirms the payment. Refresh in a few seconds.</p>
          <RefreshButton className="btn-secondary shrink-0 px-4 text-xs" />
        </div>
      )}

      <div className="card mb-6 p-5 md:p-6">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <span className="text-xs uppercase tracking-widest text-ink-muted">Current plan</span>
          <span className="rounded-sm bg-teal-dim px-2 py-1 font-mono text-xs text-teal">{plan.name}</span>
        </div>

        <div className="mb-3 flex items-end justify-between gap-3">
          <span className="font-mono text-3xl text-ink">{used}</span>
          <span className="font-mono text-sm text-ink-muted">of {plan.includedConversations} included</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-gold" style={{ width: `${percent}%` }} />
        </div>

        {overage > 0 && (
          <p className="mt-3 rounded-sm bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
            {overage} conversations over your plan this month, at {currency(plan.overageRate)} each ={" "}
            {currency(overageCost)} extra.
          </p>
        )}

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm">
          <span className="text-ink-muted">Base plan</span>
          <span className="font-mono text-ink">{currency(plan.basePrice)}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-muted">Estimated total this month</span>
          <span className="font-mono text-ink">{currency(estimatedTotal)}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TIER_ORDER.map((tier, index) => {
          const p = getPlan(tier);
          const isCurrent = index === currentIndex;
          return (
            <div key={tier} className={`card flex flex-col p-5 ${isCurrent ? "border-ink/40" : ""}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{p.name}</span>
                {isCurrent && (
                  <span className="rounded-sm bg-teal-dim px-1.5 py-0.5 font-mono text-[10px] text-teal">Current</span>
                )}
              </div>
              <p className="mb-3 font-mono text-xl text-ink">
                {currency(p.basePrice)}
                <span className="text-sm text-ink-muted">/mo</span>
              </p>
              <p className="mb-3 text-xs text-ink-muted">{p.description}</p>
              <p className="text-xs text-ink-muted">{p.includedConversations.toLocaleString()} conversations included</p>
              <p className="mb-3 text-xs text-ink-muted">{currency(p.overageRate)} per conversation after</p>
              {p.wallpaperEnabled && <p className="text-xs text-teal">✓ Custom chat wallpaper</p>}
              {p.teamEnabled && <p className="mb-3 text-xs text-teal">✓ Team accounts</p>}
              <div className="mt-auto pt-3">
                {/* Only plans above the current one can be bought here. Moving down is not
                    self-serve (it would need proration/downgrade handling), so it is a note. */}
                {index > currentIndex && <UpgradeButton businessId={business.id} planTier={tier} />}
                {/* A failed payment can be fixed by paying for the current plan again: the
                    payment webhook clears the warning once Paystack confirms it. */}
                {index === currentIndex && business.payment_failed_at && (
                  <UpgradeButton businessId={business.id} planTier={tier} label="Pay now to keep this plan" />
                )}
                {index < currentIndex && (
                  <p className="text-xs text-ink-muted">Contact us to switch to this plan</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-6 text-xs text-ink-muted">
        Payments are processed securely by Paystack. Your plan is updated once Paystack confirms a
        payment.
      </p>
    </div>
  );
}
