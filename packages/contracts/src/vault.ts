import { z } from "zod";

export const vaultName = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
  .max(128);
export const vaultEnvironmentName = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\p{C}]+$/u);
const operationId = z.uuid();
const revision = z.number().int().positive();
const environmentId = z.uuid();
const secretId = z.uuid();
const value = z.string().max(4096);
export const vaultCommand = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("createEnvironment"),
    operationId,
    name: vaultEnvironmentName,
  }),
  z.strictObject({
    kind: z.literal("renameEnvironment"),
    operationId,
    environmentId,
    revision,
    name: vaultEnvironmentName,
  }),
  z.strictObject({
    kind: z.literal("deleteEnvironment"),
    operationId,
    environmentId,
    revision,
    confirmation: vaultEnvironmentName,
  }),
  z.strictObject({
    kind: z.literal("createVariable"),
    operationId,
    environmentId,
    name: vaultName,
    value,
  }),
  z.strictObject({
    kind: z.literal("updateVariable"),
    operationId,
    environmentId,
    secretId,
    revision,
    name: vaultName,
    value: value.optional(),
  }),
  z.strictObject({
    kind: z.literal("deleteVariable"),
    operationId,
    environmentId,
    secretId,
    revision,
    confirmed: z.literal(true),
  }),
  z.strictObject({
    kind: z.literal("applyImport"),
    operationId,
    environmentId,
    text: z.string().max(262144),
    token: z.string().max(512),
    lines: z.array(revision).min(1).max(250),
  }),
]);
export const vaultImport = z.strictObject({
  environmentId,
  text: z.string().max(262144),
});
export const vaultReveal = z.strictObject({
  environmentId,
  secretId,
  version: revision,
});
export const vaultExport = z.strictObject({
  environmentId,
  examples: z.boolean(),
});
export const vaultVersion = z.strictObject({
  number: revision,
  actor: z.string(),
  at: z.iso.datetime(),
});
export const vaultSnapshot = z.strictObject({
  environments: z.array(
    z.strictObject({ id: environmentId, name: vaultEnvironmentName, revision }),
  ),
  variables: z.array(
    z.strictObject({
      id: secretId,
      environmentId,
      name: vaultName,
      revision,
      currentVersion: revision,
      latest: vaultVersion,
    }),
  ),
});
export const vaultHistory = z.array(vaultVersion);
export const vaultPreview = z.strictObject({
  token: z.string(),
  rows: z.array(
    z.strictObject({ name: vaultName, line: revision, conflict: z.boolean() }),
  ),
});
export const vaultValue = z.strictObject({ value });
export type VaultCommand = z.infer<typeof vaultCommand>;
export type VaultSnapshot = z.infer<typeof vaultSnapshot>;
