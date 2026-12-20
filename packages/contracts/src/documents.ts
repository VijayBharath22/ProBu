import { z } from "zod";
import { actorKindSchema } from "./agents.js";

export const documentSchemaVersion = 1;
export const documentLimits = {
  folders: 200,
  documents: 1000,
  depth: 8,
  title: 160,
  folderName: 80,
  searchResults: 20,
  snapshotBytes: 4 * 1024 * 1024,
  updateBytes: 1024 * 1024,
  projectionBytes: 256 * 1024,
  attachments: 200,
} as const;

export const documentIdSchema = z.uuid();
export const documentVisibilities = ["ai_enabled", "human_only"] as const;
export const documentVisibilitySchema = z.enum(documentVisibilities);
export type DocumentVisibility = z.infer<typeof documentVisibilitySchema>;

const id = documentIdSchema;
const version = z.int().positive();
const title = z
  .string()
  .trim()
  .min(1)
  .max(documentLimits.title)
  .refine((value) => !value.includes("\0"));
const folderName = z
  .string()
  .trim()
  .min(1)
  .max(documentLimits.folderName)
  .refine((value) => !value.includes("\0"));
const operation = z.strictObject({ operationId: id });

export const createDocumentSchema = operation.extend({
  title,
  folderId: id.nullable(),
  visibility: documentVisibilitySchema.default("ai_enabled"),
});
export const deleteDocumentSchema = operation.extend({ version });
export const updateDocumentSchema = deleteDocumentSchema
  .extend({ title: title.optional(), folderId: id.nullable().optional() })
  .refine(
    ({ title, folderId }) => title !== undefined || folderId !== undefined,
  );
export const setDocumentVisibilitySchema = deleteDocumentSchema.extend({
  visibility: documentVisibilitySchema,
  confirm: z.boolean().optional(),
});
export const createDocumentFolderSchema = operation.extend({
  name: folderName,
  parentId: id.nullable(),
});
export const updateDocumentFolderSchema = deleteDocumentSchema
  .extend({ name: folderName.optional(), parentId: id.nullable().optional() })
  .refine(({ name, parentId }) => name !== undefined || parentId !== undefined);

export const documentReceiptSchema = z.strictObject({ id, version });
export const documentVisibilityReceiptSchema = documentReceiptSchema.extend({
  visibilityEpoch: version,
});
export const documentFolderSchema = z.strictObject({
  id,
  parentId: id.nullable(),
  name: folderName,
  version,
});
export const documentMetadataSchema = z.strictObject({
  id,
  folderId: id.nullable(),
  title,
  visibility: documentVisibilitySchema,
  visibilityEpoch: version,
  version,
  editedAt: z.iso.datetime().nullable(),
  editedBy: z.string().min(1).nullable(),
  editorName: z.string().nullable(),
  editorKind: actorKindSchema.nullable(),
  createdBy: z.string().min(1),
});
const folderPath = z
  .array(documentFolderSchema.pick({ id: true, name: true }))
  .max(documentLimits.depth);
export const documentsTreeSchema = z.strictObject({
  folders: z.array(documentFolderSchema).max(documentLimits.folders),
  documents: z.array(documentMetadataSchema).max(documentLimits.documents),
  limits: z.strictObject({
    folders: version,
    documents: version,
    depth: version,
  }),
});
export const documentDetailSchema = documentMetadataSchema.extend({
  folderPath,
  collab: z.strictObject({
    enabled: z.boolean(),
    schemaVersion: version,
    maxBytes: version,
  }),
  files: z.strictObject({ enabled: z.boolean(), maxFiles: version }),
});
export const documentSearchQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .refine((value) => !value.includes("\0")),
  limit: z
    .string()
    .regex(/^[1-9][0-9]?$/)
    .transform(Number)
    .pipe(z.int().max(documentLimits.searchResults))
    .default(20),
});
export const documentSearchResultsSchema = z
  .array(
    z.strictObject({
      documentId: id,
      title,
      folderPath,
      snippet: z.string().max(500),
      rank: z.number().nonnegative(),
    }),
  )
  .max(documentLimits.searchResults);
export const documentErrorSchema = z.enum([
  "INVALID_DOCUMENT_INPUT",
  "DOCUMENT_UNAVAILABLE",
  "FOLDER_UNAVAILABLE",
  "DOCUMENT_VERSION_CONFLICT",
  "FOLDER_VERSION_CONFLICT",
  "DOCUMENT_OPERATION_CONFLICT",
  "DOCUMENT_VISIBILITY_CONFIRMATION_REQUIRED",
  "FOLDER_NOT_EMPTY",
  "FOLDER_CYCLE",
  "FOLDER_DEPTH_LIMIT",
  "FOLDER_LIMIT",
  "DOCUMENT_LIMIT",
]);

const persistence = z.strictObject({
  type: z.literal("persistence"),
  revision: z.string().regex(/^(0|[1-9][0-9]{0,18})$/),
});
export const documentCollaborationStatusSchema = z.union([
  persistence.extend({ state: z.enum(["saving", "failed", "read-only"]) }),
  persistence.extend({
    state: z.literal("saved"),
    digest: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.strictObject({ type: z.literal("document-unavailable") }),
]);

export type DocumentReceipt = z.infer<typeof documentReceiptSchema>;
export type DocumentFolder = z.infer<typeof documentFolderSchema>;
export type DocumentMetadata = z.infer<typeof documentMetadataSchema>;
export type DocumentsTree = z.infer<typeof documentsTreeSchema>;
export type DocumentDetail = z.infer<typeof documentDetailSchema>;
