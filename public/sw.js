// Notifications push du portail REISETÜR 237
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { titre: "REISETÜR 237", message: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.titre || "REISETÜR 237", {
    body: d.message || "",
    icon: "/logo.png",
    badge: "/logo.png",
    data: { url: d.url || "/situation" },
    tag: "reisetur-annonce",
    renotify: true,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/situation";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUninstalled: false }).then((list) => {
    for (const c of list) { if ("focus" in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
