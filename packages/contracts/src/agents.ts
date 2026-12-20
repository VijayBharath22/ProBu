import { z } from "zod";

export const actorKindSchema = z.enum(["human", "agent"]);
export const agentClientValues = [
  "claude-code",
  "codex",
  "antigravity",
  "cursor",
] as const;
export const agentClientSchema = z.enum(agentClientValues);
export const agentPresetValues = ["reader", "contributor"] as const;
export const agentPresetSchema = z.enum(agentPresetValues);
export const agentStatusValues = ["active", "disabled", "revoked"] as const;
export const agentStatusSchema = z.enum(agentStatusValues);
export const agentNameSchema = z.string().trim().min(1).max(80);
export const agentCredentialDaysSchema = z.union([
  z.literal(30),
  z.literal(90),
  z.literal(365),
]);

export const registerAgentSchema = z.strictObject({
  name: agentNameSchema,
  client: agentClientSchema,
  preset: agentPresetSchema.default("contributor"),
  expiresInDays: agentCredentialDaysSchema.default(90),
});

export const changeAgentSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("rename"), name: agentNameSchema }),
  z.strictObject({ action: z.literal("preset"), preset: agentPresetSchema }),
  z.strictObject({
    action: z.enum(["disable", "enable", "revoke", "revoke-credentials"]),
  }),
  z.strictObject({
    action: z.literal("revoke-credential"),
    publicId: z.string().regex(/^[A-Z2-7]{16}$/),
  }),
  z.strictObject({
    action: z.literal("rotate"),
    expiresInDays: agentCredentialDaysSchema.default(90),
    grace: z.boolean().default(false),
  }),
]);

export const agentCredentialSummarySchema = z.object({
  publicId: z.string(),
  expiresAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
  lastUsedAt: z.iso.datetime().nullable(),
  lastClientName: z.string().nullable(),
});
export const issuedAgentCredentialSchema = agentCredentialSummarySchema
  .pick({
    publicId: true,
    expiresAt: true,
  })
  .extend({ token: z.string().min(1) });
export const agentRegistrationSchema = z.object({
  id: z.uuid(),
  credential: issuedAgentCredentialSchema,
});
export const agentChangeReceiptSchema = z.union([
  z.object({ credential: issuedAgentCredentialSchema }),
  z.object({ ok: z.literal(true) }),
]);
export const agentListSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    client: agentClientSchema,
    preset: agentPresetSchema,
    status: agentStatusSchema,
    version: z.int().positive(),
    registeredBy: z.string(),
    registrarName: z.string(),
    isRegistrar: z.boolean(),
    activeClaims: z.int().nonnegative(),
    credentials: z.array(agentCredentialSummarySchema),
  }),
);

export function connectionConfig({
  client,
  url,
  token,
}: {
  client: z.infer<typeof agentClientSchema>;
  url: string;
  token: string;
}) {
  switch (client) {
    case "codex":
      return `[mcp_servers.probu]
url = ${JSON.stringify(url)}
bearer_token_env_var = "PROBU_AGENT_TOKEN"
startup_timeout_sec = 30
tool_timeout_sec = 60`;
    case "claude-code":
      return JSON.stringify(
        {
          mcpServers: {
            probu: {
              type: "http",
              url,
              headers: { Authorization: "Bearer ${PROBU_AGENT_TOKEN}" },
            },
          },
        },
        null,
        2,
      );
    case "antigravity":
      return JSON.stringify(
        {
          mcpServers: {
            probu: {
              serverUrl: url,
              headers: { Authorization: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      );
    case "cursor":
      return JSON.stringify(
        {
          mcpServers: {
            probu: {
              url,
              headers: { Authorization: "Bearer ${env:PROBU_AGENT_TOKEN}" },
            },
          },
        },
        null,
        2,
      );
  }
}
