import { projectColors, projectIcons } from "@probu/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";

const time = (name: string) => timestamp(name, { withTimezone: true });
export const projectIcon = pgEnum("project_icon", projectIcons);
export const projectColor = pgEnum("project_color", projectColors);
export const projectEventType = pgEnum("project_event_type", [
  "created",
  "updated",
  "invitation_created",
  "invitation_revoked",
  "joined",
  "left",
]);

export const projects = pgTable(
  "projects",
  {
    id: uuid().defaultRandom().primaryKey(),
    name: varchar({ length: 80 }).notNull(),
    description: varchar({ length: 500 }).notNull(),
    icon: projectIcon().notNull(),
    color: projectColor().notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
    version: integer().default(1).notNull(),
    nextTaskNumber: integer("next_task_number").default(1).notNull(),
    creationKey: uuid("creation_key").notNull(),
    creationFingerprint: varchar("creation_fingerprint", {
      length: 64,
    }).notNull(),
  },
  (t) => [
    unique("projects_creator_creation_key").on(t.createdBy, t.creationKey),
    check("projects_nonempty_name", sql`length(trim(${t.name})) > 0`),
    check("projects_positive_version", sql`${t.version} > 0`),
  ],
);

export const projectInvitations = pgTable(
  "project_invitations",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    digest: varchar({ length: 64 }).notNull().unique(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedBy: text("revoked_by").references(() => user.id),
    revokedAt: time("revoked_at"),
  },
  (t) => [
    unique("project_invitations_project_id_key").on(t.projectId, t.id),
    index("project_invitations_project_created").on(t.projectId, t.createdAt),
    check("project_invitations_expiry", sql`${t.expiresAt} > ${t.createdAt}`),
    check(
      "project_invitations_revocation",
      sql`(${t.revokedBy} is null) = (${t.revokedAt} is null)`,
    ),
  ],
);

export const projectMemberships = pgTable(
  "project_memberships",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    joinedAt: time("joined_at").defaultNow().notNull(),
    invitationId: uuid("invitation_id"),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_memberships_user_project").on(t.userId, t.projectId),
    foreignKey({
      columns: [t.projectId, t.invitationId],
      foreignColumns: [projectInvitations.projectId, projectInvitations.id],
      name: "project_memberships_scoped_invitation",
    }),
  ],
);

export const humanProjectPreferences = pgTable(
  "human_project_preferences",
  {
    userId: text("user_id").primaryKey(),
    projectId: uuid("project_id").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.userId],
      foreignColumns: [projectMemberships.projectId, projectMemberships.userId],
      name: "human_project_preferences_membership",
    }).onDelete("cascade"),
  ],
);

export const projectLifecycleEvents = pgTable(
  "project_lifecycle_events",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    type: projectEventType().notNull(),
    at: time("at").defaultNow().notNull(),
    invitationId: uuid("invitation_id"),
  },
  (t) => [
    index("project_lifecycle_project_time").on(t.projectId, t.at),
    index("project_lifecycle_invitation_actor").on(t.invitationId, t.actorId),
    foreignKey({
      columns: [t.projectId, t.invitationId],
      foreignColumns: [projectInvitations.projectId, projectInvitations.id],
      name: "project_lifecycle_scoped_invitation",
    }),
  ],
);
