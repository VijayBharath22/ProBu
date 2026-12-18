import { z } from "zod";

export const fileTypes = z.enum([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/markdown",
]);
export const maxAttachments = 20;
export const uploadReservation = z.object({
  uploadId: z.uuid(),
  filename: z.string().min(1).max(255),
  sizeBytes: z.int().positive(),
  contentType: z.string().max(100).optional(),
});
export const attachment = z.object({
  id: z.uuid(),
  filename: z.string(),
  sizeBytes: z.int().positive(),
  mediaType: fileTypes,
  preview: z.boolean(),
});
export const uploadStatus = z.object({
  id: z.uuid(),
  state: z.enum([
    "reserved",
    "uploading",
    "ready",
    "attached",
    "purging",
    "purged",
  ]),
  expiresAt: z.iso.datetime(),
  file: attachment.optional(),
});
export const uploadPolicy = z.object({
  enabled: z.boolean(),
  types: z.array(fileTypes),
  maxFileBytes: z.int().positive(),
  maxMessageBytes: z.int().positive(),
  maxAttachments: z.int().positive().max(maxAttachments),
});
