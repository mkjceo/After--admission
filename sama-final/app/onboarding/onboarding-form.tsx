"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const FRIENDLY_ERROR = "We couldn't set up your business just now. Please check your connection and try again.";

export default function OnboardingForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.push("/login");
        return;
      }

      // Routed through a secured edge function using the service role internally -
      // the same proven pattern as the Paystack checkout flow, which has a real
      // verified payment behind it. This bypasses a persistent, unresolved RLS issue
      // specific to direct client inserts on this one table.
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/create-business`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ name: name.trim(), industry: industry.trim(), description: description.trim() }),
      });

      // A timeout or gateway error comes back as an HTML/text page, not JSON. Reading it as
      // JSON used to throw a raw "Unexpected token '<'" message at the owner.
      const data: { business_id?: string; error?: unknown } | null = await res.json().catch(() => null);

      if (!res.ok || !data?.business_id) {
        setError(typeof data?.error === "string" && data.error ? data.error : FRIENDLY_ERROR);
        return;
      }

      router.push("/dashboard");
    } catch {
      // fetch itself failed (offline, DNS, blocked): the browser's message is not user-friendly.
      setError(FRIENDLY_ERROR);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p role="alert" className="rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
          {error}
        </p>
      )}
      <div>
        <label className="field-label" htmlFor="name">
          Business name
        </label>
        <input
          className="field-input min-h-[44px]"
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          autoComplete="organization"
          required
        />
      </div>
      <div>
        <label className="field-label" htmlFor="industry">
          What do you sell or offer?
        </label>
        <input
          className="field-input min-h-[44px]"
          id="industry"
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          placeholder="e.g. Women's fashion, event planning, skincare"
          maxLength={100}
        />
      </div>
      <div>
        <label className="field-label" htmlFor="description">
          A few lines about your business
        </label>
        <textarea
          className="field-input"
          id="description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={600}
        />
      </div>
      <button type="submit" disabled={isSubmitting} className="btn-primary min-h-[44px] w-full">
        {isSubmitting ? "Setting up..." : "Create my AI assistant"}
      </button>
    </form>
  );
}
