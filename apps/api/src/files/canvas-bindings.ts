import { and, eq, inArray, isNull, lt, lte, or, sql, asc } from "drizzle-orm";
import {
  canvasFileBindings as bindings,
  canvasStates,
  canvasMutations,
  canvases,
  fileUsage,
  storedFiles as files,
} from "../db/schema/index.js";
import { ProjectError } from "../projects/service.js";
import type { Database, Transaction } from "../tasks/provision.js";

export async function syncCanvasFiles(
  tx: Transaction,
  projectId: string,
  canvasId: string,
  next: Set<string>,
) {
  const scope = and(
    eq(bindings.projectId, projectId),
    eq(bindings.canvasId, canvasId),
  );
  const rows = await tx
    .select({ file: files, binding: bindings })
    .from(bindings)
    .innerJoin(files, eq(files.id, bindings.fileId))
    .where(scope)
    .orderBy(asc(files.id))
    .for("update", { of: [files, bindings] });
  const now = new Date();
  for (const { file, binding } of rows) {
    if (next.delete(file.id)) {
      if (
        file.state !== "attached" &&
        (file.state !== "ready" || file.expiresAt <= now)
      )
        throw new ProjectError(400, "INVALID_CANVAS_IMAGE");
      if (file.state === "ready") {
        await tx
          .update(files)
          .set({ state: "attached" })
          .where(eq(files.id, file.id));
        await tx
          .update(fileUsage)
          .set({ drafts: sql`${fileUsage.drafts}-1` })
          .where(
            and(
              eq(fileUsage.projectId, projectId),
              eq(fileUsage.uploaderId, file.uploaderId),
            ),
          );
      }
      if (!binding.referenced)
        await tx
          .update(bindings)
          .set({ referenced: true, unreferencedSince: null })
          .where(eq(bindings.fileId, file.id));
    } else if (binding.referenced)
      await tx
        .update(bindings)
        .set({ referenced: false, unreferencedSince: now })
        .where(eq(bindings.fileId, file.id));
  }
  if (next.size) throw new ProjectError(400, "INVALID_CANVAS_IMAGE");
}

export async function sweepCanvasFiles(db: Database) {
  const now = new Date(),
    grace = new Date(+now - 7 * 86400000);
  const expired = or(
    and(
      inArray(files.state, ["reserved", "uploading", "ready"]),
      lte(files.expiresAt, now),
    ),
    and(
      eq(files.state, "attached"),
      eq(bindings.referenced, false),
      lt(bindings.unreferencedSince, grace),
    ),
  );
  const due = await db
    .select({ id: canvases.id })
    .from(canvases)
    .where(
      or(
        lte(canvases.purgeAfter, now),
        and(
          isNull(canvases.deletedAt),
          sql`exists (${db
            .select({ id: files.id })
            .from(bindings)
            .innerJoin(files, eq(files.id, bindings.fileId))
            .where(and(eq(bindings.canvasId, canvases.id), expired))})`,
        ),
      ),
    )
    .limit(16);
  for (const { id } of due)
    await db.transaction(async (tx) => {
      const [canvas] = await tx
        .select()
        .from(canvases)
        .where(eq(canvases.id, id))
        .for("update");
      if (!canvas) return;
      const purge = canvas.purgeAfter && canvas.purgeAfter <= now;
      if (canvas.deletedAt && !purge) return;
      const dueFiles = tx
        .select({ id: files.id })
        .from(bindings)
        .innerJoin(files, eq(files.id, bindings.fileId))
        .where(
          and(
            eq(bindings.canvasId, id),
            purge
              ? inArray(files.state, [
                  "reserved",
                  "uploading",
                  "ready",
                  "attached",
                ])
              : expired,
          ),
        );
      await tx
        .update(files)
        .set({ state: "purging", purgeAfter: now })
        .where(inArray(files.id, dueFiles));
      if (purge) {
        await tx.delete(canvasStates).where(eq(canvasStates.canvasId, id));
        await tx
          .delete(canvasMutations)
          .where(eq(canvasMutations.canvasId, id));
        await tx
          .update(canvases)
          .set({ title: null, purgeAfter: null })
          .where(eq(canvases.id, id));
      }
    });
}
export function isCanvasFile(db: Database, fileId: typeof files.id) {
  return sql`exists (${db.select({ id: bindings.fileId }).from(bindings).where(eq(bindings.fileId, fileId))})`;
}
