/* global indexedDB, self, URL, fetch, AbortSignal */
/* Event-only worker. Authenticated responses and application builds are never cached. */
const stateDatabase = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("probu-notification-worker", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
async function state(value) {
  const db = await stateDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("state", value ? "readwrite" : "readonly");
      const request = value
        ? tx.objectStore("state").put(value, "config")
        : tx.objectStore("state").get("config");
      tx.oncomplete = () => resolve(value ?? request.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
self.addEventListener("message", (event) => {
  if (
    event.data?.v !== 1 ||
    !event.source?.url ||
    new URL(event.source.url).origin !== self.location.origin
  )
    return;
  event.waitUntil(
    (async () => {
      if (event.data.clear) {
        await state({ cleared: true });
        await self.navigator?.clearAppBadge?.();
        for (const notification of await self.registration.getNotifications())
          notification.close();
        return;
      }
      const apiOrigin = event.data.apiOrigin;
      if (![self.location.origin, "https://api.probu.dev"].includes(apiOrigin))
        return;
      if (!/^[a-f0-9-]{36}$/.test(event.data.installationId ?? "")) return;
      await state({ apiOrigin, installationId: event.data.installationId });
    })(),
  );
});
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const payload = event.data?.json();
        if (
          payload?.v !== 1 ||
          !/^[a-f0-9-]{36}$/.test(payload.deliveryId ?? "")
        )
          return;
        const config = await state();
        if (!config || config.cleared) return;
        const response = await fetch(
          config.apiOrigin +
            "/api/notifications/deliveries/" +
            payload.deliveryId +
            "/display",
          {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ installationId: config.installationId }),
            signal: AbortSignal.timeout(7000),
          },
        );
        if (!response.ok) return;
        const message = await response.json();
        await self.registration.showNotification(
          String(message.title).slice(0, 120),
          {
            body: message.preview
              ? String(message.preview).slice(0, 160)
              : "Open ProBu to view your message.",
            tag: payload.deliveryId,
            icon: self.location.origin + "/pwa-192.png",
            data: { deliveryId: payload.deliveryId },
          },
        );
        if (self.navigator?.setAppBadge) {
          const summary = await fetch(
            config.apiOrigin + "/api/notifications/summary",
            {
              credentials: "include",
              cache: "no-store",
              signal: AbortSignal.timeout(5000),
            },
          );
          if (summary.ok) {
            const data = await summary.json();
            if (
              Array.isArray(data.projects) &&
              data.projects.every(
                (row) => Number.isSafeInteger(row.unread) && row.unread >= 0,
              )
            ) {
              const total = data.projects.reduce(
                (sum, row) => sum + row.unread,
                0,
              );
              if (total) await self.navigator.setAppBadge(total);
              else await self.navigator.clearAppBadge?.();
            }
          }
        }
      } catch {
        /* Expired or unauthorized notifications reveal no content. */
      }
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.deliveryId;
  if (!/^[a-f0-9-]{36}$/.test(id ?? "")) return;
  event.waitUntil(
    (async () => {
      const url = self.location.origin + "/notifications/open/" + id;
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = windows.find(
        (item) => new URL(item.url).origin === self.location.origin,
      );
      if (client) {
        await client.navigate(url);
        await client.focus();
      } else await self.clients.openWindow(url);
    })(),
  );
});
