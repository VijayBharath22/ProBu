import { z } from "zod";

export const projectIdSchema = z.uuid();
export const invitationCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const projectIcons = [
  "square",
  "book-open",
  "folder",
  "sparkles",
] as const;
export const projectColors = ["teal", "yellow", "orange", "purple"] as const;
export const projectDetailsSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500),
  icon: z.enum(projectIcons),
  color: z.enum(projectColors),
});
export const createProjectSchema = projectDetailsSchema.extend({
  creationKey: z.uuid(),
});
const version = z.int().positive();
export const updateProjectSchema = projectDetailsSchema.extend({ version });
export const projectSchema = projectDetailsSchema.extend({
  id: projectIdSchema,
  version,
});
export const projectsSchema = z.object({
  projects: z.array(projectSchema),
  lastProjectId: projectIdSchema.nullable(),
});
export const membersSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    image: z.url().nullable(),
    joinedAt: z.iso.datetime(),
  }),
);
export const invitationsSchema = z.array(
  z.object({
    id: projectIdSchema,
    createdBy: z.string(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    revokedAt: z.iso.datetime().nullable(),
    status: z.enum(["active", "expired", "revoked"]),
  }),
);
export const issuedInvitationSchema = z.object({
  code: invitationCodeSchema,
  expiresAt: z.iso.datetime(),
});
export const acceptInvitationSchema = z.strictObject({
  code: invitationCodeSchema,
});
export type Project = z.infer<typeof projectSchema>;
export type ProjectDetails = z.infer<typeof projectDetailsSchema>;
