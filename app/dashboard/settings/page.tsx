import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import { getPlan } from "@/lib/plans";
import type { BusinessLink } from "@/lib/types";
import CustomizationForm from "./customization-form";
import LinksManager from "./links-manager";
import NotificationsToggle from "./notifications-toggle";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: { error?: string; success?: string };
}) {
  const { user, business, role } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  // Everyone on the team can still turn on their own notifications, even though
  // branding, hours, and links below are owner-only.
  if (role !== "owner") {
    return (
      <div className="max-w-3xl">
        <h1 className="mb-1 text-2xl">Settings</h1>
        <p className="mb-8 text-sm text-ink-muted">
          Business branding and details are managed by the owner. You can still control your own
          notifications below.
        </p>
        <NotificationsToggle businessId={business.id} />
      </div>
    );
  }

  const plan = getPlan(business.plan_tier);

  const supabase = createClient();
  const { data: links } = await supabase
    .from("business_links")
    .select("*")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false });

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl">Settings</h1>
      <p className="mb-8 text-sm text-ink-muted">
        Customize how your AI's chat looks, and what customers see when they tap its profile.
      </p>

      {searchParams.success && (
        <p role="status" className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
          {searchParams.success}
        </p>
      )}
      {searchParams.error && (
        <p role="alert" className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
          {searchParams.error}
        </p>
      )}

      <div className="mb-8">
        <NotificationsToggle businessId={business.id} />
      </div>

      <CustomizationForm
        businessId={business.id}
        userId={user.id}
        avatarUrl={business.avatar_url ?? null}
        wallpaperUrl={business.widget_wallpaper_url ?? null}
        wallpaperEnabled={plan.wallpaperEnabled}
        themeColor={business.widget_theme_color ?? null}
        location={business.location ?? null}
        workingHours={business.working_hours ?? null}
      />

      <LinksManager businessId={business.id} links={(links ?? []) as BusinessLink[]} />
    </div>
  );
}
