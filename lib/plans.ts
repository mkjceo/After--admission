export type PlanTier = "starter" | "growth" | "business";

export const PLANS: Record<PlanTier, {
  name: string;
  basePrice: number;
  includedConversations: number;
  overageRate: number;
  description: string;
  wallpaperEnabled: boolean;
  teamEnabled: boolean;
}> = {
  starter: {
    name: "Starter",
    basePrice: 15000,
    includedConversations: 300,
    overageRate: 20,
    description: "For a business just getting going with AI-handled conversations.",
    wallpaperEnabled: false,
    teamEnabled: false,
  },
  growth: {
    name: "Growth",
    basePrice: 45000,
    includedConversations: 1500,
    overageRate: 15,
    description: "For a business with steady, regular customer traffic.",
    wallpaperEnabled: true,
    teamEnabled: true,
  },
  business: {
    name: "Business",
    basePrice: 120000,
    includedConversations: 5000,
    overageRate: 10,
    description: "For high-volume businesses that need room to grow.",
    wallpaperEnabled: true,
    teamEnabled: true,
  },
};

export function currency(amount: number) {
  return `\u20a6${amount.toLocaleString("en-NG")}`;
}

// Safe lookup for a plan tier that might be null, undefined, or a stale/unknown
// string (e.g. read straight off a DB row without a strict type). Always falls
// back to starter instead of throwing or returning undefined.
export function getPlan(tier: string | null | undefined) {
  if (tier && Object.prototype.hasOwnProperty.call(PLANS, tier)) {
    return PLANS[tier as PlanTier];
  }
  return PLANS.starter;
}
