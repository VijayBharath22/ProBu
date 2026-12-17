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
});

export const humanProfileSchema = z.object({
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
  image: z.url().nullable(),
});

export type AuthCapabilities = z.infer<typeof authCapabilitiesSchema>;
export type HumanProfile = z.infer<typeof humanProfileSchema>;
