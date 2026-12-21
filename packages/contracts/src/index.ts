import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const passwordLength = { min: 8, max: 128 } as const;

export const authCapabilitiesSchema = z.object({
  email: z.boolean(),
  google: z.boolean(),
  github: z.boolean(),
  remoteGoogleOnly: z.boolean().optional(),
  publicDemo: z.boolean().optional(),
});

export const socialProviderSchema = z.enum(["google", "github"]);
export const accountSettingsPath = "/account/settings";
export const signInMethodsSchema = z.object({
  connected: authCapabilitiesSchema,
  available: authCapabilitiesSchema,
  recent: z.boolean(),
  emailVerified: z.boolean(),
});
export const addPasswordSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: z.string().min(passwordLength.min).max(passwordLength.max),
});

export const humanProfileSchema = z.object({
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
  image: z.url().nullable(),
});

export const humanSessionProfileSchema = humanProfileSchema.extend({
  id: z.string().min(1),
});
export type HumanSessionProfile = z.infer<typeof humanSessionProfileSchema>;

export type AuthCapabilities = z.infer<typeof authCapabilitiesSchema>;
export type HumanProfile = z.infer<typeof humanProfileSchema>;

export * from "./projects.js";
export * from "./tasks.js";

export * from "./chat.js";
export * from "./files.js";

export * from "./documents.js";

export * from "./vault.js";

export * from "./agents.js";

export * from "./overview.js";

export * from "./notifications.js";
