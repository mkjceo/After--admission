import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserBusiness } from "@/lib/get-user-business";
import OnboardingForm from "./onboarding-form";

export const metadata: Metadata = { manifest: "/manifest.json" };

export default async function OnboardingPage() {
  // If a team invite already gave this person a business, skip straight to the
  // dashboard instead of prompting them to create a new one.
  const { business } = await getUserBusiness();
  if (business) redirect("/dashboard");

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
