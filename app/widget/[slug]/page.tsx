import type { Metadata } from "next";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getPlan } from "@/lib/plans";
import ChatWidget from "./chat-widget";

// generateMetadata and the page both need the business; cache() makes it one query per request.
// Reads the public view (no owner/AI fields), never the businesses table.
const getBusiness = cache(async (slug: string) => {
  const supabase = createClient();
  const { data } = await supabase
    .from("public_business_profiles")
    .select(
      "id, name, slug, public_key, description, industry, avatar_url, widget_theme_color, widget_wallpaper_url, location, working_hours, plan_tier"
    )
    .eq("slug", slug)
    .single();
  return data;
});

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const business = await getBusiness(params.slug);

  // noindex: this is a customer chat page, not marketing content, and search engines
  // shouldn't index or follow into it. Remove `robots` if a business should be findable.
  const robots = { index: false, follow: false };

  if (!business) return { title: "Assistant unavailable", robots };

  return {
    title: business.name,
    description: `Chat with ${business.name}'s AI assistant.`,
    robots,
  };
}

export default async function WidgetPage({ params }: { params: { slug: string } }) {
  const business = await getBusiness(params.slug);

  if (!business) {
    return (
      <main className="flex min-h-screen min-h-[100dvh] items-center justify-center px-6">
        <p className="text-sm text-ink-muted">This assistant isn't available.</p>
      </main>
    );
  }

  const supabase = createClient();
  const { data: links } = await supabase
    .from("business_links")
    .select("id, label, url, description")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false });

  // Enforced at display time, not just hidden in settings - if a business is on a
  // plan without wallpaper access, the wallpaper never actually renders, even if
  // one is still saved from a previous plan.
  const plan = getPlan(business.plan_tier);
  const wallpaperUrl = plan.wallpaperEnabled ? business.widget_wallpaper_url : null;

  return (
    // Phones: full-bleed, no padding. sm and up: centred card.
    <main className="flex min-h-screen min-h-[100dvh] items-center justify-center bg-paper sm:px-4 sm:py-8">
      <ChatWidget
        businessName={business.name}
        publicKey={business.public_key}
        avatarUrl={business.avatar_url}
        themeColor={business.widget_theme_color}
        wallpaperUrl={wallpaperUrl}
        description={business.description}
        location={business.location}
        workingHours={business.working_hours}
        links={links ?? []}
      />
    </main>
  );
}
