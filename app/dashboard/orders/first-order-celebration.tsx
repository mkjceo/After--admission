"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// The moment the AI captures its very first real order is worth a celebration. The "first time"
// is claimed here, in the browser after the page has loaded, and NOT while the page is being
// rendered on the server: a render must never write to the database (it can run more than
// once, be prefetched, or be thrown away).
//
// The claim is still atomic: the update only matches while first_order_celebrated_at is null,
// and the card is shown only if a row actually came back. So two tabs, or an owner and a staff
// member opening Orders at the same moment, can't both see it - and if RLS doesn't let this
// user update the business (staff), nothing comes back and nothing is shown.
export default function FirstOrderCelebration({ businessId }: { businessId: string }) {
  const [celebrate, setCelebrate] = useState(false);
  // React StrictMode runs effects twice in development: claim only once per mount.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("businesses")
          .update({ first_order_celebrated_at: new Date().toISOString() })
          .eq("id", businessId)
          .is("first_order_celebrated_at", null)
          .select("id");
        if (!error && (data?.length ?? 0) > 0) setCelebrate(true);
      } catch {
        // No celebration is better than an error page.
      }
    })();
  }, [businessId]);

  if (!celebrate) return null;

  return (
    <div role="status" className="mb-6 rounded-lg border border-gold/40 bg-gold-dim p-5 text-center md:p-6">
      <span className="mb-1 block text-2xl" aria-hidden="true">
        🎉
      </span>
      <p className="mb-1 text-lg text-ink">Your AI just captured its first order.</p>
      <p className="text-sm text-ink-muted">
        No form, no back-and-forth from you — it just happened, on its own, in a real conversation.
      </p>
    </div>
  );
}
