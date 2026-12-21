import { apiFetch, apiOrigin } from "@/lib/api";

const enrollmentErrors: Record<string, string> = {
  PUSH_DEVICE_LIMIT: "Remove an old device in Notifications and try again.",
  PUSH_ENDPOINT_UNSUPPORTED:
    "This browser's push provider is unsupported. Try another supported browser.",
  PUSH_SUBSCRIPTION_UNAVAILABLE:
    "This browser subscription belongs to another ProBu installation. Try a separate browser profile.",
};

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
  if (!response.ok) {
    if (path === "installations" && method === "POST") {
      const body: unknown = await response.json().catch(() => null);
      if (
        body &&
        typeof body === "object" &&
        "code" in body &&
        typeof body.code === "string" &&
        Object.hasOwn(enrollmentErrors, body.code)
      )
        throw new Error(enrollmentErrors[body.code]);
      throw new Error(
        "ProBu could not register this device. Try enabling it again.",
      );
    }
    throw new Error("Notification settings are unavailable. Try again.");
  }
  return response.status === 204 ? null : response.json();
}

export function installationId() {
  try {
    return localStorage.getItem("probu:push-installation");
  } catch {
    return null;
  }
}

export async function readyNotificationWorker() {
  await navigator.serviceWorker.register("/notifications-worker.js", {
    updateViaCache: "none",
  });
  return waitForPushStep(
    navigator.serviceWorker.ready,
    "Reload ProBu to finish setting up notifications.",
  );
}

export function waitForPushStep<T>(operation: Promise<T>, failure: string) {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error(failure)), 45000);
    operation.then(
      (value) => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

function workerConfig(id: string) {
  return {
    v: 1,
    apiOrigin: apiOrigin ?? location.origin,
    installationId: id,
    privatePreview: privatePreviewEnabled(),
  };
}

const privatePreviewKey = "probu:private-push-preview";
export function privatePreviewEnabled() {
  const account = document.documentElement.dataset.probuAccount;
  try {
    return Boolean(
      account && localStorage.getItem(privatePreviewKey) === account,
    );
  } catch {
    return false;
  }
}

export async function setPrivatePreview(
  registration: ServiceWorkerRegistration,
  id: string,
  enabled: boolean,
) {
  const account = document.documentElement.dataset.probuAccount;
  if (!account) throw new Error("Sign in again to update this device.");
  if (enabled) localStorage.setItem(privatePreviewKey, account);
  else localStorage.removeItem(privatePreviewKey);
  try {
    await configureNotificationWorker(registration, id, enabled);
  } catch (error) {
    localStorage.removeItem(privatePreviewKey);
    if (document.documentElement.dataset.probuAccount === account)
      registration.active?.postMessage(workerConfig(id));
    throw error;
  }
}

export async function notificationWorker() {
  const id = installationId();
  const account = document.documentElement.dataset.probuAccount;
  if (
    !id ||
    !account ||
    localStorage.getItem("probu:push-session-account") !== account
  )
    return;
  const registration = await readyNotificationWorker();
  if (account === document.documentElement.dataset.probuAccount)
    registration.active?.postMessage(workerConfig(id));
}

export async function configureNotificationWorker(
  registration: ServiceWorkerRegistration,
  id: string,
  privatePreview = privatePreviewEnabled(),
) {
  const worker = registration.active;
  if (!worker)
    throw new Error("Reload ProBu to finish setting up notifications.");
  const channel = new MessageChannel();
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = AbortSignal.timeout(3000);
      timeout.addEventListener(
        "abort",
        () => {
          reject(new Error("Reload ProBu to finish setting up notifications."));
        },
        { once: true },
      );
      channel.port1.onmessage = (event) => {
        if (event.data === true) resolve();
      };
      worker.postMessage({ ...workerConfig(id), privatePreview }, [
        channel.port2,
      ]);
    });
  } finally {
    channel.port1.close();
  }
}
