import { type attachment, fileTypes } from "@probu/contracts";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { type z } from "zod";
import {
  chatFileBindings as bindings,
  storedFiles as files,
  fileUsage,
} from "../db/schema/index.js";
import { ProjectError } from "../projects/service.js";
import type { Transaction } from "../tasks/provision.js";
import type { FileConfig } from "./config.js";

export function fileMetadata(row: {
  id: string;
  filename: string | null;
  sizeBytes: number;
  mediaType: string | null;
  previewBytes: number | null;
}): z.infer<typeof attachment> {
  return {
    id: row.id,
    filename: row.filename!,
    sizeBytes: row.sizeBytes,
    mediaType: fileTypes.parse(row.mediaType),
    preview: Boolean(row.previewBytes),
  };
}

export async function attachmentPage(
  tx: Transaction,
  projectId: string,
  room: string,
  messageIds: string[],
) {
  const result = new Map<string, z.infer<typeof attachment>[]>();
  if (messageIds.length === 0) return result;
  const rows = await tx
    .select({
      messageId: bindings.messageId,
      id: files.id,
      filename: files.filename,
      sizeBytes: files.sizeBytes,
      mediaType: files.mediaType,
      previewBytes: files.previewBytes,
    })
    .from(bindings)
    .innerJoin(files, eq(files.id, bindings.fileId))
    .where(
      and(
        eq(bindings.projectId, projectId),
        eq(bindings.conversationId, room),
        inArray(bindings.messageId, messageIds),
        eq(files.state, "attached"),
      ),
    )
    .orderBy(asc(bindings.position));
  for (const row of rows) {
    const list = result.get(row.messageId!) ?? [];
    list.push(fileMetadata(row));
    result.set(row.messageId!, list);
  }
  return result;
}

export async function attachFiles(
  tx: Transaction,
  projectId: string,
  room: string,
  authorId: string,
  messageId: string,
  ids: string[],
  config: FileConfig["policy"] | undefined,
) {
  if (ids.length === 0) return;
  if (!config?.enabled) throw new ProjectError(503, "FILE_STORAGE_UNAVAILABLE");
  if (ids.length > config.maxAttachments)
    throw new ProjectError(413, "FILE_LIMIT");
  const authorizedDrafts = tx
    .select({ id: bindings.fileId })
    .from(bindings)
    .where(
      and(
        eq(bindings.projectId, projectId),
        eq(bindings.conversationId, room),
        isNull(bindings.messageId),
        inArray(bindings.fileId, ids),
      ),
    );
  const claimed = await tx
    .update(files)
    .set({ state: "attached" })
    .where(
      and(
        eq(files.projectId, projectId),
        eq(files.uploaderId, authorId),
        eq(files.state, "ready"),
        gt(files.expiresAt, sql`clock_timestamp()`),
        inArray(files.id, authorizedDrafts),
      ),
    )
    .returning({ id: files.id, size: files.sizeBytes });
  if (claimed.length !== ids.length)
    throw new ProjectError(404, "CHAT_UNAVAILABLE");
  if (claimed.reduce((sum, row) => sum + row.size, 0) > config.maxMessageBytes)
    throw new ProjectError(413, "FILE_LIMIT");

  const order = sql.join(
    ids.map((id, index) => sql`when ${id}::uuid then ${index}::integer`),
    sql` `,
  );
  await tx
    .update(bindings)
    .set({ messageId, position: sql`case ${bindings.fileId} ${order} end` })
    .where(inArray(bindings.fileId, ids));
  await tx
    .update(fileUsage)
    .set({ drafts: sql`${fileUsage.drafts} - ${ids.length}` })
    .where(
      and(
        eq(fileUsage.projectId, projectId),
        eq(fileUsage.uploaderId, authorId),
      ),
    );
}

export function removeFiles(
  tx: Transaction,
  projectId: string,
  room: string,
  messageId: string,
  actorId: string,
  fileId?: string,
) {
  const targets = tx
    .select({ id: bindings.fileId })
    .from(bindings)
    .where(
      and(
        eq(bindings.projectId, projectId),
        eq(bindings.conversationId, room),
        eq(bindings.messageId, messageId),
        fileId ? eq(bindings.fileId, fileId) : undefined,
      ),
    );
  return tx
    .update(files)
    .set({
      state: "purging",
      purgeAfter: new Date(),
      removedBy: actorId,
      removedAt: new Date(),
    })
    .where(
      and(
        eq(files.projectId, projectId),
        eq(files.state, "attached"),
        inArray(files.id, targets),
      ),
    )
    .returning({ id: files.id });
}
