import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserBusiness, getUserBusinesses } from "@/lib/get-user-business";
import { signOut, switchBusiness } from "@/lib/actions";
import DashboardNav from "@/components/dashboard-nav";

// The manifest is only attached to the app itself (dashboard + onboarding), not to the
// public landing page or the customer widget.
export const metadata: Metadata = { manifest: "/manifest.json" };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, business, role } = await getUserBusiness();

  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  // Every business this person belongs to (as owner or staff). Only used to offer a
  // "Switch business" control; if this lookup fails the dashboard still loads without it.
  let businesses: { id: string; name: string; role: "owner" | "staff" }[] = [];
  try {
    businesses = await getUserBusinesses();
  } catch (err) {
    console.error("getUserBusinesses failed:", err);
  }

  const navItems = [
    { href: "/dashboard", label: "Overview" },
    { href: "/dashboard/knowledge", label: "AI knowledge" },
    { href: "/dashboard/orders", label: "Orders" },
    { href: "/dashboard/conversations", label: "Conversations" },
    { href: "/dashboard/analytics", label: "Analytics" },
    { href: "/dashboard/recap", label: "Weekly recap" },
    // Owner-only: sensitive (payment details) or business-level settings.
    // Staff get one entry, "Notifications": the Settings page shows them only their own
    // notification switch.
    ...(role === "owner"
      ? [
          { href: "/dashboard/payments", label: "Payment methods" },
          { href: "/dashboard/billing", label: "Billing" },
          { href: "/dashboard/team", label: "Team" },
          { href: "/dashboard/settings", label: "Settings" },
        ]
      : [{ href: "/dashboard/settings", label: "Notifications" }]),
  ];

  return (
    // Below md this is a normal block (sticky top bar, then content); from md up it is
    // the familiar sidebar + content row.
    <div className="min-h-screen md:flex">
      <DashboardNav
        items={navItems}
        businessName={business.name}
        role={role === "owner" ? "owner" : "staff"}
        signOutAction={signOut}
        businesses={businesses}
        activeBusinessId={business.id}
        switchBusinessAction={switchBusiness}
      />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
