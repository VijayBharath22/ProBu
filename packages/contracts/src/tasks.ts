import { z } from "zod";
import { actorKindSchema } from "./agents.js";

export const defaultTaskColumns = [
  { key: "backlog", label: "Backlog", complete: false },
  { key: "to do", label: "To do", complete: false },
  { key: "in progress", label: "In progress", complete: false },
  { key: "in review", label: "In review", complete: false },
  { key: "done", label: "Done", complete: true },
] as const;
export const taskStatusSchema = z.enum(
  defaultTaskColumns.map(({ key }) => key),
);
export const taskPriorities = ["low", "medium", "high", "urgent"] as const;
const id = z.uuid();
const version = z.int().positive();
const checklist = z
  .array(
    z.strictObject({
      id,
      title: z.string().trim().min(1).max(200),
      done: z.boolean(),
    }),
  )
  .max(50)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
  );

export const taskFieldsSchema = z.strictObject({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(4000),
  status: taskStatusSchema,
  priority: z.enum(taskPriorities),
  assignee: z.string().min(1).max(128).nullable(),
  due: z.iso.date().nullable(),
  labels: z.array(z.string().trim().min(1).max(32)).max(12),
  blocked: z.boolean(),
  blocker: z.string().trim().max(500),
});
const operation = z.strictObject({ operationId: id });
export const createTaskSchema = taskFieldsSchema.extend(operation.shape);
export const editTaskSchema = taskFieldsSchema.partial().extend({
  ...operation.shape,
  version,
  subtasks: checklist.optional(),
});
export const deleteTaskSchema = operation.extend({ version });
export const moveTaskSchema = deleteTaskSchema.extend({
  revision: version,
  status: taskStatusSchema,
  anchor: z.strictObject({ id, side: z.enum(["before", "after"]) }).nullable(),
});
export const commentTaskSchema = operation.extend({
  text: z.string().trim().min(1).max(2000),
});
export const taskReceiptSchema = z.object({ id });
const entry = z.object({
  id,
  actor: z.string(),
  name: z.string(),
  kind: actorKindSchema,
  date: z.iso.datetime(),
  text: z.string(),
});
export const taskClaimSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  expiresAt: z.iso.datetime(),
  note: z.string().nullable(),
});
export const taskCardSchema = taskFieldsSchema.extend({
  id,
  key: z.string(),
  version,
  complete: z.boolean(),
  reporter: z.string(),
  reporterName: z.string(),
  reporterKind: actorKindSchema,
  updaterName: z.string(),
  updaterKind: actorKindSchema,
  activeClaim: taskClaimSchema.nullable(),
  created: z.iso.datetime(),
  updated: z.iso.datetime(),
  subtasks: checklist,
  commentCount: z.int().nonnegative(),
});
export const taskDetailSchema = taskCardSchema.extend({
  comments: z.array(entry),
  activity: z.array(entry),
});
export const taskBoardSchema = z.object({
  viewer: z.string(),
  revision: version,
  tasks: z.array(taskCardSchema),
  labels: z.array(z.string()),
});
export const tasksSummarySchema = z.object({
  open: z.int().nonnegative(),
  done: z.int().nonnegative(),
  overdue: z.int().nonnegative(),
  unassigned: z.int().nonnegative(),
  tasks: z.array(taskCardSchema),
});
export const projectSubscriptionSchema = z.object({ projectId: id }).strict();
export const projectInvalidationSchema = projectSubscriptionSchema.extend({
  canvasId: id.optional(),
  revision: z.int().nonnegative().optional(),
  domain: z.enum([
    "tasks",
    "members",
    "chat",
    "documents",
    "canvas",
    "vault",
    "agents",
  ]),
});
export type TaskFieldsInput = z.infer<typeof taskFieldsSchema>;
export type TaskCard = z.infer<typeof taskCardSchema>;
export type TaskDetailData = z.infer<typeof taskDetailSchema>;
export type TaskBoardData = z.infer<typeof taskBoardSchema>;
export type ProjectInvalidation = z.infer<typeof projectInvalidationSchema>;

export const agentClaimTokenSchema = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((value) => value.length < 19 || value <= "9223372036854775807");
export const agentCreateTaskSchema = createTaskSchema
  .omit({ assignee: true })
  .partial({
    description: true,
    status: true,
    priority: true,
    due: true,
    labels: true,
    blocked: true,
    blocker: true,
  });
export const agentUpdateTaskSchema = editTaskSchema
  .omit({ assignee: true, subtasks: true })
  .extend({
    claimToken: agentClaimTokenSchema.optional(),
    checklist: z
      .strictObject({
        add: checklist.optional(),
        set: checklist.optional(),
        remove: z.array(id).max(50).optional(),
      })
      .optional(),
  });
export const agentClaimTaskSchema = z.strictObject({
  note: z.string().trim().max(200).optional(),
});
export const agentReleaseTaskSchema = z.strictObject({
  claimToken: agentClaimTokenSchema.optional(),
});
