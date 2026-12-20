import { Buffer } from "node:buffer";
import { sql } from "drizzle-orm";
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  agentClientValues,
  agentPresetValues,
  agentStatusValues,
} from "@probu/contracts";
import { user } from "./auth.js";
import { projectMemberships, projects } from "./projects.js";

const time = (name: string) => timestamp(name, { withTimezone: true });
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
export const agentClient = pgEnum("agent_client", agentClientValues);
export const agentPreset = pgEnum("agent_preset", agentPresetValues);
export const agentStatus = pgEnum("agent_status", agentStatusValues);

export const agents = pgTable(
  "agents",
  {
    id: text()
      .primaryKey()
      .references(() => user.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    registeredBy: text("registered_by")
      .notNull()
      .references(() => user.id),
    registrarMembershipUserId: text("registrar_membership_user_id"),
    name: varchar({ length: 80 }).notNull(),
    client: agentClient().notNull(),
    preset: agentPreset().notNull().default("contributor"),
    status: agentStatus().notNull().default("active"),
    version: integer().notNull().default(1),
    createdAt: time("created_at").notNull().defaultNow(),
    disabledAt: time("disabled_at"),
    disabledBy: text("disabled_by").references(() => user.id),
    revokedAt: time("revoked_at"),
    revokedBy: text("revoked_by").references(() => user.id),
  },
  (table) => [
    unique("agents_project_scope").on(table.projectId, table.id),
    uniqueIndex("agents_project_name").on(
      table.projectId,
      sql`lower(${table.name})`,
    ),
    index("agents_registrar_membership").on(
      table.projectId,
      table.registrarMembershipUserId,
    ),
    foreignKey({
      name: "agents_live_registrar_membership",
      columns: [table.projectId, table.registrarMembershipUserId],
      foreignColumns: [projectMemberships.projectId, projectMemberships.userId],
    }),
    check(
      "agents_valid_registrar",
      sql`
    (${table.registrarMembershipUserId} is null and ${table.status} = 'revoked')
    or (${table.registrarMembershipUserId} is not null
        and ${table.registrarMembershipUserId} = ${table.registeredBy})
  `,
    ),
  ],
);

export const agentCredentials = pgTable(
  "agent_credentials",
  {
    id: uuid().defaultRandom().primaryKey(),
    agentId: text("agent_id").notNull(),
    projectId: uuid("project_id").notNull(),
    publicId: varchar("public_id", { length: 16 }).notNull().unique(),
    secretHash: bytea("secret_hash").notNull().unique(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").notNull().defaultNow(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    revokedBy: text("revoked_by").references(() => user.id),
    revokeReason: text("revoke_reason"),
    lastUsedAt: time("last_used_at"),
    lastClientName: varchar("last_client_name", { length: 80 }),
  },
  (table) => [
    foreignKey({
      name: "agent_credentials_scope",
      columns: [table.projectId, table.agentId],
      foreignColumns: [agents.projectId, agents.id],
    }),
    index("agent_credentials_by_agent").on(table.projectId, table.agentId),
    check(
      "agent_credentials_hash_size",
      sql`octet_length(${table.secretHash}) = 32`,
    ),
  ],
);

export const agentEvents = pgTable(
  "agent_events",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    agentId: text("agent_id").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    action: text({
      enum: [
        "created",
        "renamed",
        "preset_changed",
        "credential_issued",
        "credential_rotated",
        "credentials_revoked",
        "disabled",
        "enabled",
        "revoked",
        "claims_cleared",
        "owner_left",
      ],
    }).notNull(),
    at: time("at").notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "agent_events_scope",
      columns: [table.projectId, table.agentId],
      foreignColumns: [agents.projectId, agents.id],
    }),
    index("agent_events_by_agent").on(table.projectId, table.agentId, table.at),
  ],
);
