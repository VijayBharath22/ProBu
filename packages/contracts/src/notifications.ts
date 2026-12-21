import { z } from "zod";

export const notificationPreferences = z.strictObject({
  inApp: z.boolean(),
  push: z.boolean(),
  audience: z.enum(["all", "dm-mentions", "none"]),
  sound: z.boolean(),
  inAppPreview: z.boolean(),
  nativePreview: z.boolean(),
});

export const defaultNotificationPreferences = {
  inApp: true,
  push: false,
  audience: "all",
  sound: false,
  inAppPreview: true,
  nativePreview: false,
} satisfies z.infer<typeof notificationPreferences>;

export const notificationHint = z.strictObject({
  projectId: z.uuid(),
  conversationId: z.uuid(),
  messageId: z.uuid(),
  threadRootId: z.uuid().optional(),
});
export const notificationAlert = notificationHint.extend({
  title: z.string(),
  preview: z.string().nullable(),
  sound: z.boolean(),
});
export const notificationMute = z.strictObject({ muted: z.boolean() });
export const notificationSubscription = z.strictObject({
  installationId: z.uuid(),
  label: z.string().trim().min(1).max(60),
  endpoint: z.url().max(2048),
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});
