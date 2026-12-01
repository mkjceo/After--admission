// Take control of open pages straight away, so a notification tap can navigate a tab that
// was already open when this worker was installed (WindowClient.navigate() only works on
// pages this worker controls). There is no fetch handler / cache here, so this is safe.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "SAMA", body: event.data ? event.data.text() : "" };
  }

  const title = data.title || "SAMA";
  const options = {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: data.url || "/dashboard" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Resolve the notification's URL against our own origin. Anything that points at another
// origin is ignored and replaced by the dashboard, so a tampered payload can't send the
// owner off to somewhere else.
function resolveTarget(rawUrl) {
  const fallback = new URL("/dashboard", self.location.origin);
  try {
    const target = new URL(rawUrl || "/dashboard", self.location.origin);
    return target.origin === self.location.origin ? target : fallback;
  } catch {
    return fallback;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = resolveTarget(event.notification.data && event.notification.data.url);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const sameOrigin = windows.filter((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });

      // Prefer the window the owner is most likely looking at.
      const existing =
        sameOrigin.find((c) => c.focused) ||
        sameOrigin.find((c) => c.visibilityState === "visible") ||
        sameOrigin[0];

      if (existing) {
        try {
          await existing.focus();
          // Focusing alone would leave them on whatever page they were on: go to the conversation.
          await existing.navigate(target.href);
          return;
        } catch {
          // navigate() can refuse (e.g. a page this worker doesn't control): open a new window instead.
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(target.href);
    })()
  );
});
