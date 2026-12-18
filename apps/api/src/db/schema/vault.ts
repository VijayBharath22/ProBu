import { sql } from "drizzle-orm";
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects.js";
import { user } from "./auth.js";

const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const time = (name: string) => timestamp(name, { withTimezone: true });
export const vaultEnvironments = pgTable(
  "vault_environments",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    name: text().notNull(),
    revision: integer().default(1).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.projectId, t.id),
    uniqueIndex("vault_environment_name").on(
      t.projectId,
      sql`lower(${t.name})`,
    ),
    check("vault_environment_revision", sql`${t.revision} > 0`),
  ],
);
export const vaultSecrets = pgTable(
  "vault_secrets",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    environmentId: uuid("environment_id").notNull(),
    name: text().notNull(),
    revision: integer().default(1).notNull(),
    currentVersion: integer("current_version").default(1).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.projectId, t.environmentId, t.id),
    uniqueIndex("vault_variable_name").on(
      t.projectId,
      t.environmentId,
      sql`${t.name} COLLATE "C"`,
    ),
    foreignKey({
      columns: [t.projectId, t.environmentId],
      foreignColumns: [vaultEnvironments.projectId, vaultEnvironments.id],
    }).onDelete("cascade"),
    check(
      "vault_variable_shape",
      sql`${t.name} ~ '^[A-Za-z_][A-Za-z0-9_]{0,127}$' AND ${t.revision} > 0 AND ${t.currentVersion} > 0`,
    ),
  ],
);
export const vaultKeyState = pgTable(
  "vault_key_state",
  {
    id: integer().primaryKey().default(1),
    keyId: text("key_id").notNull().unique(),
  },
  (t) => [check("vault_key_singleton", sql`${t.id} = 1`)],
);
export const vaultNonces = pgTable(
  "vault_used_nonces",
  {
    keyId: text("key_id")
      .notNull()
      .references(() => vaultKeyState.keyId),
    nonce: bytes().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.keyId, t.nonce] }),
    check("vault_nonce_length", sql`octet_length(${t.nonce}) = 12`),
  ],
);
export const vaultVersions = pgTable(
  "vault_secret_versions",
  {
    projectId: uuid("project_id").notNull(),
    environmentId: uuid("environment_id").notNull(),
    secretId: uuid("secret_id").notNull(),
    number: integer().notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    supersededAt: time("superseded_at"),
    format: integer().notNull(),
    keyId: text("key_id").notNull(),
    nonce: bytes().notNull(),
    tag: bytes().notNull(),
    ciphertext: bytes().notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.projectId, t.environmentId, t.secretId, t.number],
    }),
    foreignKey({
      columns: [t.projectId, t.environmentId, t.secretId],
      foreignColumns: [
        vaultSecrets.projectId,
        vaultSecrets.environmentId,
        vaultSecrets.id,
      ],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.keyId, t.nonce],
      foreignColumns: [vaultNonces.keyId, vaultNonces.nonce],
    }),
    unique().on(t.keyId, t.nonce),
    index("vault_version_expiry").on(t.supersededAt),
    check(
      "vault_version_envelope",
      sql`${t.number} > 0 AND ${t.format} = 1 AND octet_length(${t.tag}) = 16 AND octet_length(${t.ciphertext}) <= 4096`,
    ),
  ],
);
export const vaultActivity = pgTable(
  "vault_activity",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    type: text().notNull(),
    targetId: uuid("target_id"),
    at: time("at").defaultNow().notNull(),
  },
  (t) => [index().on(t.projectId, t.at), index().on(t.at)],
);
export const vaultReceipts = pgTable(
  "vault_mutation_receipts",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    operationId: uuid("operation_id").notNull(),
    fingerprint: text().notNull(),
    at: time("at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.actorId, t.operationId] }),
    index().on(t.at),
  ],
);
