import { AccountSocket } from "./account-realtime";
import { useCallback, useContext, useEffect, useState } from "react";
import { notificationPreferences } from "@probu/contracts";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  installationId,
  notificationRequest,
  notificationWorker,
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
    }),
  ),
});

export function NotificationSettings() {
  const socket = useContext(AccountSocket);
  const [settings, setSettings] = useState<z.infer<typeof settingsSchema>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
    if (!settings?.push) return;
    setBusy(true);
    setError("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted")
        throw new Error(
          "Allow notifications in your browser settings. On iPhone, add ProBu to your Home Screen first.",
        );
      let id = installationId();
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("probu:push-installation", id);
      }
      const registration = await notificationWorker();
      const key = settings.push.publicKey.replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(atob(key), (letter) =>
        letter.charCodeAt(0),
      );
      let subscription = await registration.pushManager.getSubscription();
      const oldAccount = localStorage.getItem("probu:push-session-account");
      if (
        subscription &&
        (oldAccount !== document.documentElement.dataset.probuAccount ||
          localStorage.getItem("probu:push-key-id") !== settings.push.keyId)
      ) {
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes,
      });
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
      localStorage.setItem(
        "probu:push-session-account",
        document.documentElement.dataset.probuAccount ?? "",
      );
      localStorage.setItem("probu:push-key-id", settings.push.keyId);
      await save({ ...settings.preferences, push: true });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Push could not be enabled.",
      );
    } finally {
      setBusy(false);
    }
  }
  const supported =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  return (
    <section aria-labelledby="notification-settings-title">
      <h2 id="notification-settings-title">Notifications</h2>
      {error && (
        <p role="alert">
          {error} <Button onClick={() => void load()}>Retry</Button>
        </p>
      )}
      {!settings ? (
        <p role="status">Loading notifications…</p>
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
            <p>
              Private conversation previews stay hidden in native notifications.
            </p>
            <p>
              {supported
                ? `Browser permission · ${Notification.permission}`
                : "Native notifications are unavailable here. On iPhone, open ProBu from your Home Screen."}
            </p>
            <Button
              disabled={!supported || !settings.push}
              onClick={() => void enableDevice()}
            >
              Enable this device
            </Button>
            {!settings.push && (
              <p>Native delivery is currently unavailable on this server.</p>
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
