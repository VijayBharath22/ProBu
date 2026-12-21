/* global indexedDB, self, URL, fetch, AbortSignal, setTimeout */
/* Event-only worker. Authenticated responses and application builds are never cached. */
let presenting = Promise.resolve();
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);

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
      const previous = await state();
      const privatePreview = event.data.privatePreview === true;
      await state({
        apiOrigin,
        installationId: event.data.installationId,
        privatePreview,
      });
      if (previous?.privatePreview && !privatePreview) {
        for (const notification of await self.registration.getNotifications())
          notification.close();
      }
      event.ports?.[0]?.postMessage(true);
    })(),
  );
});
async function requestDisplay(config, deliveryId) {
  const signal = AbortSignal.timeout(55000);
  const url =
    config.apiOrigin +
    "/api/notifications/deliveries/" +
    deliveryId +
    "/display";
  const request = () =>
    fetch(url, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        installationId: config.installationId,
        ...(config.privatePreview ? { privatePreview: true } : {}),
      }),
      signal,
    });
  const first = await request().catch(() => null);
  if (first && ![502, 503, 504].includes(first.status)) return first;
  if (!signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    return request();
  }
  return first;
}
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
        const response = await requestDisplay(config, payload.deliveryId);
        if (!response?.ok) return;
        const message = await response.json();
        if (
          typeof message.title !== "string" ||
          (message.preview !== null && typeof message.preview !== "string")
        )
          return;
        const display = presenting.then(async () => {
          const visible = await self.registration.getNotifications();
          const rich =
            /^[a-f0-9]{64}$/.test(message.group ?? "") &&
            Number.isSafeInteger(message.sentAt);
          const grouped =
            !rich && (message.delayed === true || visible.length >= 3);
          const tag = rich
            ? `probu-chat-${message.group}`
            : grouped
              ? "probu-chat-catch-up"
              : payload.deliveryId;
          if (
            rich &&
            visible.some(
              (notice) =>
                notice.tag === tag && notice.data?.sentAt > message.sentAt,
            )
          )
            return;
          const current = await state();
          if (
            current?.apiOrigin !== config.apiOrigin ||
            current?.installationId !== config.installationId ||
            current?.privatePreview !== config.privatePreview
          )
            return;
          await self.registration.showNotification(
            grouped ? "New ProBu messages" : message.title.slice(0, 120),
            {
              body: grouped
                ? "Open ProBu to catch up on Chat."
                : message.preview?.slice(0, 160) ||
                  "Open ProBu to view your message.",
              tag,
              ...(rich
                ? { timestamp: message.sentAt, renotify: !message.delayed }
                : {}),
              icon: self.location.origin + "/pwa-192.png",
              actions: [
                {
                  action: "reply",
                  title: "Reply",
                  type: "text",
                  placeholder: "Type a reply",
                },
              ],
              data: {
                deliveryId: payload.deliveryId,
                ...(rich ? { sentAt: message.sentAt } : {}),
              },
            },
          );
        });
        presenting = display.catch(() => {});
        await display;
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
        /* A failed display must never fall back to unverified content. */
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
      const reply = event.action === "reply";
      if (reply && typeof event.reply === "string" && event.reply.trim()) {
        try {
          const config = await state();
          if (config && !config.cleared) {
            const response = await fetch(
              config.apiOrigin +
                "/api/notifications/deliveries/" +
                id +
                "/reply",
              {
                method: "POST",
                credentials: "include",
                cache: "no-store",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  installationId: config.installationId,
                  text: event.reply,
                }),
                signal: AbortSignal.timeout(7000),
              },
            );
            if (response.ok) return;
          }
        } catch {
          // Open the composer if the inline send could not be confirmed.
        }
      }
      const url =
        self.location.origin +
        "/notifications/open/" +
        id +
        (reply ? "?reply=1" : "");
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
