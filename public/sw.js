/* Bazar do Bié — push notification service worker (no app caching). */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { body: event.data && event.data.text() }; }
  const title = data.title || "Bazar do Bié";
  const url = data.url || "/";
  event.waitUntil((async () => {
    // Avoid duplicates: skip chat pushes when the messages page is open and visible.
    if (data.type === "chat") {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const visible = wins.some((c) => c.visibilityState === "visible" && new URL(c.url).pathname.startsWith("/mensagens"));
      if (visible) return;
    }
    const options = {
      body: data.body || "",
      icon: "/bazar-do-bie-logo.svg",
      badge: "/bazar-do-bie-logo.svg",
      tag: data.tag,
      renotify: !!data.tag,
      data: { url },
    };
    try {
      await self.registration.showNotification(title, options);
    } catch (error) {
      // Older browsers may reject optional icon/badge/tag fields; retry with
      // the minimal NotificationOptions supported by more implementations.
      console.warn("[push] navegador rejeitou opções avançadas; a tentar formato simples", error);
      await self.registration.showNotification(title, {
        body: data.body || "",
        data: { url },
      });
    }
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of wins) {
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        await c.focus();
        if ("navigate" in c) await c.navigate(target).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener("pushsubscriptionchange", () => {
  // The app re-syncs the subscription on next visit (usePush hook).
});
