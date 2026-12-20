import { z } from "zod";
import {
  actorKindSchema,
  agentClientSchema,
  agentPresetSchema,
} from "./agents.js";
import { documentVisibilitySchema } from "./documents.js";
import { taskStatusSchema } from "./tasks.js";

const id = z.uuid();
const person = z.object({
  id: z.string(),
  name: z.string(),
  kind: actorKindSchema,
});

export const overviewTaskSchema = z.object({
  id,
  key: z.string(),
  title: z.string(),
  status: taskStatusSchema,
  complete: z.boolean(),
  version: z.int().positive(),
  priority: z.string(),
  due: z.iso.date().nullable(),
  blocked: z.boolean(),
  blocker: z.string(),
  assigned: z.boolean(),
  claimedBy: z.string().nullable(),
  updated: z.iso.datetime(),
});

export const overviewActivitySchema = z.object({
  id,
  at: z.iso.datetime(),
  actor: person,
  action: z.enum([
    "task_created",
    "task_completed",
    "task_moved",
    "task_claimed",
    "task_commented",
    "document_created",
    "document_edited",
    "document_renamed",
    "canvas_created",
    "canvas_edited",
    "canvas_renamed",
    "channel_created",
  ]),
  subject: z.object({
    kind: z.enum(["task", "document", "canvas", "channel"]),
    id,
    label: z.string(),
    key: z.string().optional(),
  }),
});

export const overviewCanvasPreviewSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        x: z.number(),
        y: z.number(),
        w: z.number(),
        h: z.number(),
      }),
    )
    .max(8),
  edges: z.array(z.object({ from: z.string(), to: z.string() })).max(12),
  truncated: z.boolean(),
});

export const projectOverviewSchema = z.object({
  generatedAt: z.iso.datetime(),
  tasks: z.object({
    revision: z.int().positive(),
    statusCounts: z.record(taskStatusSchema, z.int().nonnegative()),
    total: z.int().nonnegative(),
    done: z.int().nonnegative(),
    open: z.int().nonnegative(),
    overdue: z.int().nonnegative(),
    unassigned: z.int().nonnegative(),
    inProgress: z.int().nonnegative(),
    claimedByAgents: z.int().nonnegative(),
    doneThisWeek: z.int().nonnegative(),
    mine: z.array(overviewTaskSchema).max(5),
    mineOpen: z.int().nonnegative(),
    recent: z.array(overviewTaskSchema).max(5),
    inFlight: z.array(overviewTaskSchema).max(3),
    blocked: z.array(overviewTaskSchema).max(3),
    recentlyDone: z.array(overviewTaskSchema).max(3),
    upNext: overviewTaskSchema.nullable(),
    dueDates: z
      .array(z.object({ date: z.iso.date(), count: z.int().positive() }))
      .max(120),
  }),
  activity: z.array(overviewActivitySchema).max(8),
  documents: z
    .array(
      z.object({
        id,
        title: z.string(),
        updatedAt: z.iso.datetime(),
        createdBy: person,
        visibility: documentVisibilitySchema,
        folder: z.string().nullable(),
      }),
    )
    .max(3),
  canvases: z.object({
    recent: z
      .array(
        z.object({
          id,
          title: z.string(),
          updatedAt: z.iso.datetime(),
          visibility: documentVisibilitySchema,
        }),
      )
      .max(4),
    preview: z
      .object({
        id,
        title: z.string(),
        updatedAt: z.iso.datetime(),
        scene: overviewCanvasPreviewSchema,
      })
      .nullable(),
  }),
  agents: z
    .array(
      z.object({
        id,
        name: z.string(),
        client: agentClientSchema,
        preset: agentPresetSchema,
        status: z.enum(["active", "disabled", "revoked"]),
        lastSeenAt: z.iso.datetime().nullable(),
        claims: z
          .array(z.object({ id, key: z.string(), title: z.string() }))
          .max(3),
      }),
    )
    .max(6),
});

export type OverviewTask = z.infer<typeof overviewTaskSchema>;
export type OverviewActivity = z.infer<typeof overviewActivitySchema>;
export type ProjectOverview = z.infer<typeof projectOverviewSchema>;
