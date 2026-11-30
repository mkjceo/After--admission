"use client";

import { useState } from "react";

// Push notification diagnostic. Public page, shows no secrets: only lengths, the first and
// last characters of the PUBLIC key, and the host name of the push service.
// A widely used public demo key, used only to tell "our key is the problem" apart from
// "this phone/browser cannot register push at all".
const DEMO_KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

function toBytes(b64url: string) {
  const padding = "=".repeat((4 - (b64url.length % 4)) % 4);
  const base64 = (b64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function PushTestPage() {
  const [lines, setLines] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  function log(message: string) {
    setLines((prev) => [...prev, message]);
  }

  async function trySubscribe(reg: ServiceWorkerRegistration, key: string, label: string): Promise<boolean> {
    try {
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await existing.unsubscribe();
        log("(removed an existing registration first)");
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toBytes(key),
      });
      let host = "unknown";
      try {
        host = new URL(sub.endpoint).host;
      } catch {
        // ignore
      }
      log(`OK   ${label}: registered (push service: ${host})`);
      await sub.unsubscribe();
      return true;
    } catch (e) {
      const err = e as { name?: string; message?: string };
      log(`FAIL ${label}: ${err.name ?? "Error"}: ${err.message ?? String(e)}`);
      return false;
    }
  }

  async function run() {
    setLines([]);
    setCopied(false);
    setRunning(true);
    try {
      log(`Time: ${new Date().toISOString()}`);
      log(`Address: ${window.location.origin}`);
      log(`Secure page (https): ${window.isSecureContext}`);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true;
      log(`Running as installed app: ${standalone}`);
      log(`Browser: ${navigator.userAgent}`);

      const hasSw = "serviceWorker" in navigator;
      const hasPush = "PushManager" in window;
      const hasNotif = "Notification" in window;
      log(`Supports service worker / push / notifications: ${hasSw} / ${hasPush} / ${hasNotif}`);
      if (!hasSw || !hasPush || !hasNotif) {
        log("STOP: this browser does not support web push.");
        return;
      }

      // Permission first, while the tap is still fresh.
      log(`Permission before: ${Notification.permission}`);
      let permission = Notification.permission;
      if (permission === "default") {
        permission = await Notification.requestPermission();
        log(`Permission after asking: ${permission}`);
      }
      if (permission !== "granted") {
        log("STOP: notifications are not allowed for this site. Allow them in Chrome site settings, then run again.");
        return;
      }

      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) {
        log("FAIL: this build has no NEXT_PUBLIC_VAPID_PUBLIC_KEY (add it in Vercel, then redeploy).");
      } else {
        const bytes = toBytes(key.trim());
        log(
          `Our key: ${key.length} chars, starts ${key.slice(0, 6)}, ends ${key.slice(-6)}, ` +
            `spaces/line breaks inside: ${/\s/.test(key)}, decodes to ${bytes.length} bytes (65 expected), first byte ${bytes[0]} (4 expected)`
        );
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      log(`Service worker ready. Scope: ${reg.scope}`);

      const ours = key ? await trySubscribe(reg, key.trim(), "OUR key") : false;
      const demo = await trySubscribe(reg, DEMO_KEY, "DEMO key");

      log("");
      if (ours) {
        log("RESULT: push registration WORKS with our key. If Settings still fails, tell me exactly what it says.");
      } else if (demo) {
        log("RESULT: the demo key works but ours does not. The problem is our key (check the value in Vercel).");
      } else {
        log("RESULT: NEITHER key can register. The problem is this phone/browser/site state, not our key. Send me this report.");
      }
      log("Note: this test removes any notification registration on this device. Turn notifications on again in Settings afterwards.");
    } catch (e) {
      const err = e as { name?: string; message?: string };
      log(`UNEXPECTED: ${err.name ?? "Error"}: ${err.message ?? String(e)}`);
    } finally {
      setRunning(false);
    }
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Push diagnostic</h1>
      <p className="mt-2 text-sm text-gray-600">
        Tap the button once. It tries to register this device for notifications and reports exactly what happens.
      </p>
      <button
        type="button"
        onClick={run}
        disabled={running}
        className="mt-4 rounded-md bg-black px-4 py-3 text-base font-medium text-white disabled:opacity-50"
      >
        {running ? "Running..." : "Run push test"}
      </button>
      {lines.length > 0 && (
        <>
          <pre className="mt-4 whitespace-pre-wrap break-words rounded-md bg-gray-100 p-3 text-xs">{lines.join("\n")}</pre>
          <button
            type="button"
            onClick={copyReport}
            className="mt-3 rounded-md border border-gray-400 px-4 py-2 text-sm"
          >
            {copied ? "Copied" : "Copy report"}
          </button>
        </>
      )}
    </main>
  );
}
