import { apiFetch, apiOrigin } from "@/lib/api";

export async function notificationRequest(
  path: string,
  method = "GET",
  body?: unknown,
) {
  const response = await apiFetch(`/api/notifications/${path}`, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new Error("Notification settings are unavailable. Try again.");
  return response.status === 204 ? null : response.json();
}

export function installationId() {
  try {
    return localStorage.getItem("probu:push-installation");
  } catch {
    return null;
  }
}

export async function notificationWorker() {
  const registration = await navigator.serviceWorker.register(
    "/notifications-worker.js",
    { updateViaCache: "none" },
  );
  await navigator.serviceWorker.ready;
  const worker = registration.active;
  worker?.postMessage({
    v: 1,
    apiOrigin: apiOrigin ?? location.origin,
    installationId: installationId(),
  });
  return registration;
}
