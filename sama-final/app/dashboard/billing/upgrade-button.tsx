"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { PlanTier } from "@/lib/types";

export default function UpgradeButton({
  businessId,
  planTier,
  label = "Upgrade to this plan",
}: {
  businessId: string;
  planTier: PlanTier;
  label?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpgrade() {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setError("Please log in again.");
        return;
      }

      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/paystack-checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ business_id: businessId, plan_tier: planTier }),
      });

      // A gateway error page is HTML, not JSON: don't let that turn into a confusing crash.
      const data: { authorization_url?: string; error?: string } | null = await res.json().catch(() => null);

      if (!res.ok || !data?.authorization_url) {
        setError(data?.error || "Could not start checkout. Please try again.");
        return;
      }

      window.location.href = data.authorization_url;
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={handleUpgrade} disabled={loading} className="btn-primary min-h-[44px] w-full">
        {loading ? "Starting checkout..." : label}
      </button>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-gold">
          {error}
        </p>
      )}
    </div>
  );
}
