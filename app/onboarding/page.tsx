import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import { claimPendingInvites } from "@/lib/invites";
import OnboardingForm from "./onboarding-form";

export const metadata: Metadata = { manifest: "/manifest.json" };

export default async function OnboardingPage() {
  // If a team invite already gave this person a business, skip straight to the
  // dashboard instead of prompting them to create a new one.
  const { user, business } = await getUserBusiness();
  if (!user) redirect("/login");
  if (business) redirect("/dashboard");

  // Invited after they last signed in? Claim any pending invites now (it only works for a
  // confirmed email) so they land in that business instead of creating a second one by mistake.
  const claimed = await claimPendingInvites(createClient(), user.email ?? "", user.id);
  if (claimed > 0) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-md">
        <span className="mb-2 block text-xs uppercase tracking-widest text-gold">Step 1 of 1</span>
        <h1 className="mb-1 text-2xl">Tell us about your business</h1>
        <p className="mb-8 text-sm text-ink-muted">
          This becomes the foundation your AI assistant is trained on. You can add products, prices,
          and FAQs right after.
        </p>
        <OnboardingForm />
      </div>
    </main>
  );
}
