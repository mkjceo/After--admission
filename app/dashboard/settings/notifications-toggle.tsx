"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

// Chrome sometimes answers a first registration attempt with an AbortError ("push service
// error") and accepts the next one a moment later, and an old subscription made with a different
// key must be removed before a new one can be made. Handle both, once each.
async function subscribeWithRetry(reg: ServiceWorkerRegistration, publicKey: string) {
  const options = { userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) };
  try {
    return await reg.pushManager.subscribe(options);
  } catch (err) {
    if (err instanceof DOMException && err.name === "InvalidStateError") {
      const existing = await reg.pushManager.getSubscription();
      await existing?.unsubscribe().catch(() => {});
      return await reg.pushManager.subscribe(options);
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return await reg.pushManager.subscribe(options);
    }
    throw err;
  }
}

function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, unknown>;
    if (typeof anyErr.message === "string") return anyErr.message;
    if (typeof anyErr.error_description === "string") return anyErr.error_description;
    try {
      return JSON.stringify(err);
    } catch {
      return "Unknown error (unserializable)";
    }
  }
  return String(err);
}

// iPhones and iPads (including iPads that report themselves as Macs).
function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

// True when launched from the home screen icon rather than a Safari tab.
function isStandalone() {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

type Status =
  | "checking"
  | "idle"
  | "enabling"
  | "enabled"
  | "disabling"
  | "unsupported"
  | "ios-install"
  | "denied";

export default function NotificationsToggle({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<Status>("checking");
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  useEffect(() => {
    // iOS only offers Web Push to an installed home-screen app, and hides PushManager in a
    // plain Safari tab, so this check has to come before the generic "unsupported" one.
    if (isIOS() && !isStandalone()) {
      setStatus("ios-install");
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
      setStatus("unsupported");
      return;
    }

    navigator.serviceWorker
      .getRegistration()
      .then(async (reg) => {
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          // "On" means the browser is registered AND the server has this device on file.
          // (Turning notifications off only removes the server record; see disable().)
          const supabase = createClient();
          const { data } = await supabase
            .from("push_subscriptions")
            .select("id")
            .eq("business_id", businessId)
            .eq("endpoint", sub.endpoint)
            .maybeSingle();
          setStatus(data ? "enabled" : "idle");
        } else {
          setStatus(Notification.permission === "denied" ? "denied" : "idle");
        }
      })
      .catch(() => setStatus("idle"));
  }, [businessId]);

  async function enable() {
    setStatus("enabling");
    setErrorDetail(null);
    try {
      if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
        setErrorDetail("Notifications aren't set up in this build (missing NEXT_PUBLIC_VAPID_PUBLIC_KEY).");
        setStatus("idle");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        return;
      }

      const sub = await subscribeWithRetry(reg, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);

      const subJson = sub.toJSON();
      const supabase = createClient();
      // user_id records whose device this is (nullable column, added by the push_subscriptions migration).
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        // The browser is registered but we can't record it yet, so this device stays "off".
        setErrorDetail("Please log in again, then turn notifications on.");
        setStatus("idle");
        return;
      }

      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          business_id: businessId,
          user_id: user.id,
          endpoint: subJson.endpoint!,
          p256dh: subJson.keys!.p256dh!,
          auth: subJson.keys!.auth!,
        },
        { onConflict: "business_id,endpoint" }
      );

      if (error) {
        console.error("Saving push subscription failed:", error);
        // No server record means this device shows as "off" after a reload, which is accurate.
        setErrorDetail(
          `We couldn't save this device for notifications (${describeError(error)}). Nothing was turned on. Please try again, and contact support if it keeps happening.`
        );
        setStatus("idle");
        return;
      }
      setStatus("enabled");
    } catch (err) {
      console.error("Push subscribe failed:", err);
      setErrorDetail(
        `Something went wrong turning notifications on: ${describeError(err)}` +
          (isStandalone()
            ? " If you're using the installed app, wait a minute and try again, or open the site in Chrome and turn notifications on there."
            : " Wait a minute and try again.")
      );
      setStatus("idle");
    }
  }

  async function disable() {
    setStatus("disabling");
    setErrorDetail(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;

      if (sub) {
        // Remove the server-side row first: if that fails we stop here, still subscribed,
        // instead of leaving a row that keeps pushing to a device the owner thinks is off.
        const supabase = createClient();
        const { error } = await supabase
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", sub.endpoint)
          .eq("business_id", businessId);
        if (error) throw error;

        // Deliberately NOT sub.unsubscribe(): the server no longer has this device, so nothing
        // is sent to it, and keeping the browser registration means turning notifications back
        // on reuses it. On at least one test phone, repeated unsubscribe/subscribe cycles were
        // followed by Chrome refusing new registrations ("push service error") until reset.
      }
      setStatus("idle");
    } catch (err) {
      console.error("Push unsubscribe failed:", err);
      setErrorDetail(`We couldn't turn notifications off: ${describeError(err)}`);
      setStatus("enabled"); // still on: it did not switch off
    }
  }

  return (
    <div className="card p-5 md:p-6">
      <span className="mb-1 block text-xs uppercase tracking-widest text-ink-muted">Notifications</span>
      <p className="mb-4 text-sm text-ink-muted">
        Get an instant alert on this device whenever your AI hands a conversation off to you.
      </p>

      {status === "checking" && <p className="text-sm text-ink-muted">Checking this device...</p>}
      {status === "ios-install" && (
        <p className="text-sm text-ink-muted">
          On iPhone: tap Share, choose Add to Home Screen, then open SAMA from your home screen to turn on
          notifications.
        </p>
      )}
      {status === "unsupported" && <p className="text-sm text-ink-muted">Not supported in this browser.</p>}
      {status === "denied" && (
        <p className="text-sm text-gold">
          Notifications were blocked — enable them in your browser's site settings to turn this on.
        </p>
      )}
      {errorDetail && (
        <p role="alert" className="mb-3 text-sm text-gold">
          {errorDetail}
        </p>
      )}

      {status === "enabled" && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-teal">Notifications are on for this device.</p>
          <button type="button" onClick={disable} className="btn-secondary min-h-[44px] w-full sm:w-auto">
            Turn off on this device
          </button>
        </div>
      )}
      {status === "idle" && (
        <button type="button" onClick={enable} className="btn-secondary min-h-[44px] w-full sm:w-auto">
          Enable notifications on this device
        </button>
      )}
      {(status === "enabling" || status === "disabling") && (
        <button type="button" disabled className="btn-secondary min-h-[44px] w-full opacity-50 sm:w-auto">
          {status === "enabling" ? "Enabling..." : "Turning off..."}
        </button>
      )}
    </div>
  );
}
