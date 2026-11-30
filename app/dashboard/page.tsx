import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserBusiness } from "@/lib/get-user-business";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";
import { getPlan, currency } from "@/lib/plans";
import TestYourAI from "./test-your-ai";
import SetupChecklist from "./setup-checklist";
import ShareWidgetCard from "@/components/share-widget-card";
import PaymentFailedBanner from "@/components/payment-failed-banner";

function currentPeriod() {
  return new Date().toISOString().slice(0, 7) + "-01";
}

export default async function DashboardOverviewPage() {
  const { user, business, role } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  const supabase = createClient();

  const [{ data: usage }, { count: knowledgeCount }, { count: conversationCount }] = await Promise.all([
    supabase
      .from("usage_counters")
      .select("conversations_count, messages_count")
      .eq("business_id", business.id)
      .eq("period_month", currentPeriod())
      .maybeSingle(),
    supabase.from("knowledge_items").select("id", { count: "exact", head: true }).eq("business_id", business.id),
    // All-time, not this month's usage counter: a quiet month must not un-tick "first conversation".
    supabase
      .from("customer_conversations")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id),
  ]);

  const plan = getPlan(business.plan_tier);
  const used = usage?.conversations_count ?? 0;
  const messagesHandled = usage?.messages_count ?? 0;
  const included = plan.includedConversations;
  const percent = included > 0 ? Math.min(100, Math.round((used / included) * 100)) : 0;
  const overage = Math.max(0, used - included);
  const hasKnowledge = (knowledgeCount ?? 0) > 0;
  const hasConversation = (conversationCount ?? 0) > 0;

  // A rough, honest estimate: about 2 minutes saved per AI-handled message, which is
  // roughly how long typing a reply by hand takes. Framed as an estimate, not a promise.
  const minutesSaved = messagesHandled * 2;
  const hoursSaved = (minutesSaved / 60).toFixed(1);

  const widgetUrl = getSiteUrl() + "/widget/" + business.slug;

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl">Overview</h1>
      <p className="mb-8 text-sm text-ink-muted">
        Here's how {business.name}'s AI assistant is doing this month.
      </p>

      {/* Only the owner can fix billing, so only the owner is told about it. */}
      {role === "owner" && business.payment_failed_at && <PaymentFailedBanner href="/dashboard/billing" />}

      {hasKnowledge && <TestYourAI publicKey={business.public_key} businessName={business.name} />}

      {/* Stays until all three steps are done, then disappears. */}
      {!(hasKnowledge && hasConversation) && (
        <SetupChecklist businessId={business.id} hasKnowledge={hasKnowledge} hasConversation={hasConversation} />
      )}

      <div id="your-link" className="scroll-mt-20 md:scroll-mt-8">
        <ShareWidgetCard url={widgetUrl} businessId={business.id} slug={business.slug} />
      </div>

      {messagesHandled > 0 && (
        <div className="card mb-6 p-5 md:p-6">
          <span className="mb-1 block text-xs uppercase tracking-widest text-gold">Time back in your day</span>
          <span className="text-lg text-ink">
            Your AI has handled {messagesHandled} messages this month — an estimated{" "}
            <span className="font-mono">{hoursSaved} hours</span> you didn't spend typing replies.
          </span>
        </div>
      )}

      {/* Signature element: the usage ledger */}
      <div className="card mb-6 p-5 md:p-6">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <span className="text-xs uppercase tracking-widest text-ink-muted">
            This month's usage
          </span>
          <span className="shrink-0 rounded-sm bg-teal-dim px-2 py-1 font-mono text-xs text-teal">
            {plan.name} plan
          </span>
        </div>
        <div className="mb-2 flex items-end justify-between gap-3">
          <span className="font-mono text-3xl text-ink">{used}</span>
          <span className="font-mono text-sm text-ink-muted">of {included} conversations</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-gold transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="mt-3 text-xs text-ink-muted">
          {messagesHandled} messages handled · resets on the 1st
        </p>
        {overage > 0 && (
          <p className="mt-3 rounded-sm bg-gold-dim px-3 py-2 text-xs text-ink">
            {overage} over your plan this month, roughly {currency(overage * plan.overageRate)} extra.
            {role === "owner" && (
              <>
                {" "}
                <Link href="/dashboard/billing" className="underline underline-offset-2">
                  See billing
                </Link>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
