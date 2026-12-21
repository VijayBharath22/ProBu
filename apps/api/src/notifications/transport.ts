import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList } from "node:net";
import { z } from "zod";
import webPush from "web-push";

const config = z.object({
  PROBU_VAPID_SUBJECT: z.string().regex(/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/),
  PROBU_VAPID_PUBLIC_KEY: z.string().regex(/^[\w-]{87}$/),
  PROBU_VAPID_PRIVATE_KEY: z.string().regex(/^[\w-]{43}$/),
  PROBU_VAPID_KEY_ID: z.string().regex(/^[\w-]{1,40}$/),
});

export function pushConfig(env: NodeJS.ProcessEnv) {
  if (env.PROBU_PUSH_ENABLED !== "1") return undefined;
  const parsed = config.safeParse(env);
  if (!parsed.success) {
    console.error("Push is disabled because VAPID configuration is invalid.");
    return undefined;
  }
  const values = parsed.data;
  return {
    keyId: values.PROBU_VAPID_KEY_ID,
    publicKey: values.PROBU_VAPID_PUBLIC_KEY,
    vapid: {
      subject: values.PROBU_VAPID_SUBJECT,
      publicKey: values.PROBU_VAPID_PUBLIC_KEY,
      privateKey: values.PROBU_VAPID_PRIVATE_KEY,
    },
  };
}

export function pushEndpoint(endpoint: string) {
  const url = URL.parse(endpoint);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash
  )
    return null;
  const host = url.hostname;
  if (
    ![
      "fcm.googleapis.com",
      "updates.push.services.mozilla.com",
      "web.push.apple.com",
    ].includes(host) &&
    !host.endsWith(".push.apple.com") &&
    !host.endsWith(".notify.windows.com")
  )
    return null;
  return url;
}

const blocked = new BlockList();
for (const [prefix, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(prefix, bits, "ipv4");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [prefix, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  blocked.addSubnet(prefix, bits, "ipv6");

export type PushTransport = (
  target: { endpoint: string; p256dh: string; auth: string },
  deliveryId: string,
  ttlSeconds: number,
) => Promise<{ status: number; retryAfter?: number }>;

export function webPushTransport(
  settings: NonNullable<ReturnType<typeof pushConfig>>,
): PushTransport {
  return async (target, deliveryId, ttlSeconds) => {
    const deadline = Date.now() + ttlSeconds * 1000;
    const url = pushEndpoint(target.endpoint);
    if (!url) return { status: 400 };
    const abort = AbortSignal.timeout(5000);
    const addresses = await new Promise<Awaited<ReturnType<typeof lookup>>[]>(
      (resolve, reject) => {
        abort.addEventListener("abort", () => reject(abort.reason), {
          once: true,
        });
        void lookup(url.hostname, { all: true }).then(resolve, reject);
      },
    );
    if (
      !addresses.length ||
      addresses.some(({ address, family }) =>
        family === 4
          ? blocked.check(address, "ipv4")
          : !globalV6.check(address, "ipv6") || blocked.check(address, "ipv6"),
      )
    )
      return { status: 400 };
    const pin = addresses[0]!;
    const remainingSeconds = Math.floor((deadline - Date.now()) / 1000);
    if (remainingSeconds <= 0) return { status: 400 };
    const details = webPush.generateRequestDetails(
      {
        endpoint: url.href,
        keys: { p256dh: target.p256dh, auth: target.auth },
      },
      JSON.stringify({ v: 1, deliveryId }),
      {
        vapidDetails: settings.vapid,
        TTL: remainingSeconds,
        urgency: "normal",
      },
    );
    return new Promise((resolve, reject) => {
      const outbound = request(
        url,
        {
          method: "POST",
          headers: details.headers,
          agent: false,
          signal: abort,
          lookup(_hostname, options, callback) {
            if (options.all) callback(null, [pin]);
            else callback(null, pin.address, pin.family);
          },
        },
        (response) => {
          const retry = response.headers["retry-after"];
          const seconds =
            typeof retry === "string" && /^\d+$/.test(retry)
              ? Number(retry)
              : undefined;
          const date = typeof retry === "string" ? Date.parse(retry) : NaN;
          response.destroy();
          resolve({
            status: response.statusCode ?? 500,
            retryAfter:
              seconds ??
              (Number.isFinite(date)
                ? Math.max(0, (date - Date.now()) / 1000)
                : undefined),
          });
        },
      );
      outbound.on("error", reject);
      outbound.end(details.body);
    });
  };
}
