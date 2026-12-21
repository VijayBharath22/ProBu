import { AccountSocket } from "./account-realtime";
import { useCallback, useContext, useEffect, useState } from "react";
import { notificationPreferences } from "@probu/contracts";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { useHumanSession } from "../auth/session-context";
import {
  configureNotificationWorker,
  installationId,
  notificationRequest,
  privatePreviewEnabled,
  readyNotificationWorker,
  setPrivatePreview,
  waitForPushStep,
} from "./client";

const settingsSchema = z.object({
  preferences: notificationPreferences,
  push: z.object({ publicKey: z.string(), keyId: z.string() }).nullable(),
  devices: z.array(
    z.object({
      id: z.string(),
      installationId: z.string(),
      label: z.string(),
      lastUsedAt: z.string().nullable(),
      currentSession: z.boolean().optional(),
    }),
  ),
});

function enrollmentFailure(reason: unknown) {
  if (Notification.permission === "denied")
    return "Allow notifications for ProBu in your browser's site settings, then try again.";
  if (reason instanceof DOMException)
    return "Your browser could not subscribe to push. Check your connection and browser push settings, then try again. In Brave, enable Use Google services for push messaging under Privacy and security.";
  return reason instanceof Error
    ? reason.message
    : "Push could not be enabled.";
}

export function NotificationSettings() {
  const socket = useContext(AccountSocket);
  const { profile } = useHumanSession();
  const accountId = profile?.id;
  const [settings, setSettings] = useState<z.infer<typeof settingsSchema>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [privatePreview, setPrivatePreviewChecked] = useState(() =>
    privatePreviewEnabled(accountId),
  );
  const [browser, setBrowser] = useState<{
    registration: ServiceWorkerRegistration;
    subscription: PushSubscription | null;
  }>();
  const [workerFailed, setWorkerFailed] = useState(false);
  const supported =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  const canEnroll = supported && Boolean(settings?.push);
  useEffect(() => {
    const syncPreview = () =>
      setPrivatePreviewChecked(privatePreviewEnabled(accountId));
    syncPreview();
    window.addEventListener("storage", syncPreview);
    return () => window.removeEventListener("storage", syncPreview);
  }, [accountId]);
  useEffect(() => {
    if (!canEnroll) return;
    let active = true;
    const prepare = async () => {
      try {
        const registration = await readyNotificationWorker();
        const subscription = await registration.pushManager.getSubscription();
        if (active) {
          setBrowser({ registration, subscription });
          setWorkerFailed(false);
        }
      } catch {
        if (active) setWorkerFailed(true);
      }
    };
    void prepare();
    window.addEventListener("focus", prepare);
    return () => {
      active = false;
      window.removeEventListener("focus", prepare);
    };
  }, [canEnroll]);
  const load = useCallback(async () => {
    try {
      setSettings(settingsSchema.parse(await notificationRequest("settings")));
      setError("");
    } catch {
      setError("Notification settings could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
    const changed = () => {
      void load();
    };
    socket?.on("notifications:settings", changed);
    return () => {
      socket?.off("notifications:settings", changed);
    };
  }, [load, socket]);
  async function save(next: z.infer<typeof notificationPreferences>) {
    const previous = settings;
    setSettings((value) => (value ? { ...value, preferences: next } : value));
    setBusy(true);
    try {
      await notificationRequest("settings", "PUT", next);
      await load();
    } catch {
      setSettings(previous);
      setError("Settings could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function enableDevice() {
    if (!settings?.push || !browser) return;
    setBusy(true);
    setError("");
    try {
      if (Notification.permission === "denied")
        throw new DOMException("Permission denied", "NotAllowedError");
      const account = document.documentElement.dataset.probuAccount;
      if (!account) throw new Error("Sign in again to enable this device.");
      let id = installationId();
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("probu:push-installation", id);
      }
      const { registration } = browser;
      const key = settings.push.publicKey.replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(atob(key), (letter) =>
        letter.charCodeAt(0),
      );
      let subscription = browser.subscription;
      const oldAccount = localStorage.getItem("probu:push-session-account");
      if (
        subscription &&
        (oldAccount !== account ||
          localStorage.getItem("probu:push-key-id") !== settings.push.keyId)
      ) {
        await subscription.unsubscribe();
        subscription = null;
        setBrowser({ registration, subscription });
      }
      subscription ??= await waitForPushStep(
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes,
        }),
        "Your browser's push service did not respond. Check your connection and browser push settings, then try again.",
      );
      setBrowser({ registration, subscription });
      await configureNotificationWorker(registration, id);
      localStorage.setItem("probu:push-session-account", account);
      localStorage.setItem("probu:push-key-id", settings.push.keyId);
      const json = subscription.toJSON();
      await notificationRequest("installations", "POST", {
        installationId: id,
        label: /Mobile/.test(navigator.userAgent)
          ? "Mobile browser"
          : "Desktop browser",
        endpoint: json.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
      });
      await save({ ...settings.preferences, push: true });
    } catch (reason) {
      setError(enrollmentFailure(reason));
    } finally {
      setBusy(false);
    }
  }
  const thisDevice = settings?.devices.some(
    (device) =>
      device.installationId === installationId() &&
      device.currentSession !== false,
  );
  async function savePrivatePreview(enabled: boolean) {
    const id = installationId();
    if (!id || !browser || !thisDevice) return;
    setBusy(true);
    setError("");
    try {
      await setPrivatePreview(browser.registration, id, enabled);
      setPrivatePreviewChecked(enabled);
    } catch {
      setPrivatePreviewChecked(privatePreviewEnabled(accountId));
      setError("The preview setting could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="notification-settings-title">
      <h2 id="notification-settings-title">Notifications</h2>
      {error && <p role="alert">{error}</p>}
      {!settings ? (
        error ? (
          <Button onClick={() => void load()}>Retry</Button>
        ) : (
          <p role="status">Loading notifications…</p>
        )
      ) : (
        <>
          <fieldset disabled={busy}>
            {(
              [
                ["inApp", "In-app notifications"],
                ["push", "Native notifications"],
                ["sound", "In-app sounds"],
                ["inAppPreview", "In-app message previews"],
                ["nativePreview", "Native previews for shared channels"],
              ] as const
            ).map(([name, label]) => (
              <label key={name} style={{ display: "block", marginBlock: 12 }}>
                <input
                  type="checkbox"
                  checked={settings.preferences[name]}
                  onChange={(event) =>
                    void save({
                      ...settings.preferences,
                      [name]: event.target.checked,
                    })
                  }
                />{" "}
                {label}
              </label>
            ))}
            <label>
              Notify me about{" "}
              <select
                value={settings.preferences.audience}
                onChange={(event) =>
                  void save({
                    ...settings.preferences,
                    audience: event.target
                      .value as typeof settings.preferences.audience,
                  })
                }
              >
                <option value="all">All messages</option>
                <option value="dm-mentions">DMs and mentions only</option>
                <option value="none">None</option>
              </select>
            </label>
            {thisDevice && browser?.subscription && (
              <label style={{ display: "block", marginBlock: 12 }}>
                <input
                  type="checkbox"
                  checked={privatePreview}
                  onChange={(event) =>
                    void savePrivatePreview(event.target.checked)
                  }
                  aria-describedby="dm-preview-description"
                />{" "}
                Direct message previews on this device
                <span id="dm-preview-description" style={{ display: "block" }}>
                  Shows the sender and message on this device, including its
                  lock screen.
                </span>
              </label>
            )}
            {!settings.push && (
              <p>Native delivery is currently unavailable on this server.</p>
            )}
            {!supported && (
              <p>
                Use a browser that supports Web Push. On iPhone or iPad, add
                ProBu to your Home Screen and open it from there.
              </p>
            )}
            {canEnroll && (
              <>
                <p role="status">
                  {workerFailed
                    ? "Reload ProBu to prepare this browser for notifications."
                    : !browser
                      ? "Preparing this browser for notifications…"
                      : Notification.permission === "denied"
                        ? "Notifications are blocked in this browser's site settings."
                        : thisDevice && browser.subscription
                          ? settings.preferences.push
                            ? "This device is enrolled. Allow browser notifications in your system settings to see alerts."
                            : "This device is enrolled. Turn on Native notifications above to receive alerts."
                          : "Enable this device to get notifications when ProBu is closed."}
                </p>
                <Button
                  disabled={!browser || Notification.permission === "denied"}
                  onClick={() => void enableDevice()}
                >
                  {thisDevice && browser?.subscription
                    ? "Reconnect this device"
                    : "Enable this device"}
                </Button>
              </>
            )}
            <ul>
              {settings.devices.map((device) => (
                <li key={device.id}>
                  {device.label}
                  {device.installationId === installationId()
                    ? " (this device)"
                    : ""}
                  <Button
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await notificationRequest(
                          "installations/" + device.id,
                          "DELETE",
                        );
                        if (device.installationId === installationId()) {
                          const registration =
                            await navigator.serviceWorker.getRegistration();
                          await (
                            await registration?.pushManager.getSubscription()
                          )?.unsubscribe();
                          registration?.active?.postMessage({
                            v: 1,
                            clear: true,
                          });
                          if (registration)
                            setBrowser({ registration, subscription: null });
                        }
                        await load();
                      } catch {
                        setError("Device could not be removed.");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          </fieldset>
        </>
      )}
    </section>
  );
}

export function ConversationNotificationControls({
  projectId,
  conversationId,
}: {
  projectId: string;
  conversationId: string;
}) {
  const socket = useContext(AccountSocket);
  const [muted, setMuted] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  const path = `mutes/${projectId}/${conversationId}`;
  useEffect(() => {
    let active = true;
    setMuted(undefined);
    setFailed(false);
    const load = () => {
      void notificationRequest(path)
        .then((value) => {
          if (active) setMuted(Boolean(value.muted));
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    };
    load();
    socket?.on("notifications:settings", load);
    return () => {
      active = false;
      socket?.off("notifications:settings", load);
    };
  }, [path, socket]);
  return (
    <button
      type="button"
      disabled={muted === undefined}
      onClick={async () => {
        try {
          const value = await notificationRequest(path, "PUT", {
            muted: !muted,
          });
          setMuted(value.muted);
          setFailed(false);
        } catch {
          setFailed(true);
        }
      }}
    >
      {failed
        ? "Mute unavailable"
        : muted
          ? "Unmute conversation"
          : "Mute conversation"}
    </button>
  );
}
