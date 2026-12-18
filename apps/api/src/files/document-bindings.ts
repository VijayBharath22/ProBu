import { documentLimits } from "@probu/contracts";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  documentFileBindings as bindings,
  documents,
  documentStates,
  fileUsage,
  storedFiles as files,
} from "../db/schema/index.js";
import type { Database, Transaction } from "../tasks/provision.js";

const day = 86_400_000;

export async function syncDocumentFileReferences(
  tx: Transaction,
  projectId: string,
  documentId: string,
  next: ReadonlySet<string>,
) {
  const scope = and(
    eq(bindings.projectId, projectId),
    eq(bindings.documentId, documentId),
  );
  const rows = await tx
    .select({ file: files, reference: bindings })
    .from(bindings)
    .innerJoin(files, eq(bindings.fileId, files.id))
    .where(and(scope, inArray(files.state, ["ready", "attached"])))
    .orderBy(asc(files.id))
    .for("update", { of: [files, bindings] });
  const newlyAttached = new Map<string, number>();
  const firstReferences: string[] = [];
  const gone: string[] = [];
  const present: string[] = [];
  const now = new Date();
  for (const { file, reference } of rows) {
    if (next.has(file.id)) {
      if (file.state === "ready") {
        if (file.expiresAt <= now) continue;
        firstReferences.push(file.id);
        newlyAttached.set(
          file.uploaderId,
          (newlyAttached.get(file.uploaderId) ?? 0) + 1,
        );
      }
      if (!reference.referenced) present.push(file.id);
    } else if (reference.referenced) gone.push(file.id);
  }
  if (firstReferences.length) {
    await tx
      .update(files)
      .set({ state: "attached" })
      .where(
        and(
          inArray(files.id, firstReferences),
          eq(files.state, "ready"),
          gt(files.expiresAt, now),
        ),
      );
    for (const [uploaderId, count] of [...newlyAttached].sort(([a], [b]) =>
      a.localeCompare(b),
    ))
      await tx
        .update(fileUsage)
        .set({ drafts: sql`${fileUsage.drafts} - ${count}` })
        .where(
          and(
            eq(fileUsage.projectId, projectId),
            eq(fileUsage.uploaderId, uploaderId),
          ),
        );
  }
  if (present.length)
    await tx
      .update(bindings)
      .set({ referenced: true, unreferencedSince: null })
      .where(and(scope, inArray(bindings.fileId, present)));
  if (gone.length)
    await tx
      .update(bindings)
      .set({ referenced: false, unreferencedSince: now })
      .where(and(scope, inArray(bindings.fileId, gone)));
}

export async function sweepDeletedDocuments(db: Database) {
  const cutoff = new Date();
  const due = await db
    .select({ id: documents.id, projectId: documents.projectId })
    .from(documents)
    .where(
      and(
        lte(documents.purgeAfter, cutoff),
        sql`${documents.deletedAt} is not null`,
      ),
    )
    .orderBy(asc(documents.purgeAfter))
    .limit(8);
  for (const doc of due) {
    await db.transaction(async (tx) => {
      const [purged] = await tx
        .update(documents)
        .set({ title: null, purgeAfter: null })
        .where(
          and(
            eq(documents.id, doc.id),
            eq(documents.projectId, doc.projectId),
            lte(documents.purgeAfter, cutoff),
            sql`${documents.deletedAt} is not null`,
          ),
        )
        .returning({ id: documents.id });
      if (!purged) return;
      await tx
        .update(documentStates)
        .set({ state: null, lastEditorId: null })
        .where(
          and(
            eq(documentStates.documentId, doc.id),
            eq(documentStates.projectId, doc.projectId),
          ),
        );
      const targets = tx
        .select({ id: bindings.fileId })
        .from(bindings)
        .where(
          and(
            eq(bindings.documentId, doc.id),
            eq(bindings.projectId, doc.projectId),
          ),
        );
      await tx
        .update(files)
        .set({ state: "purging", purgeAfter: cutoff })
        .where(
          and(
            inArray(files.id, targets),
            inArray(files.state, [
              "reserved",
              "uploading",
              "ready",
              "attached",
            ]),
          ),
        );
    });
  }
}

export async function claimDocumentOrphans(
  db: Database,
  offline: (id: string, work: () => Promise<void>) => Promise<void>,
) {
  const now = new Date();
  const older = new Date(now.getTime() - 7 * day);
  const expired = or(
    and(
      inArray(files.state, ["ready", "uploading", "reserved"]),
      lte(files.expiresAt, now),
    ),
    and(
      eq(files.state, "attached"),
      eq(bindings.referenced, false),
      lt(bindings.unreferencedSince, older),
    ),
  );
  const candidates = await db
    .select({ documentId: bindings.documentId })
    .from(bindings)
    .innerJoin(files, eq(bindings.fileId, files.id))
    .where(expired)
    .groupBy(bindings.documentId)
    .limit(16);
  for (const { documentId } of candidates) {
    await offline(documentId, async () => {
      const due = db
        .select({ id: files.id })
        .from(files)
        .innerJoin(bindings, eq(bindings.fileId, files.id))
        .where(and(eq(bindings.documentId, documentId), expired))
        .limit(documentLimits.attachments);
      await db
        .update(files)
        .set({ state: "purging", purgeAfter: now })
        .where(inArray(files.id, due));
    });
  }
}

export function isDocumentFile(db: Database, fileId: typeof files.id) {
  return sql`exists (${db.select({ id: bindings.fileId }).from(bindings).where(eq(bindings.fileId, fileId))})`;
}

export function liveFileCount(tx: Transaction, documentId: string) {
  return tx.$count(
    bindings,
    and(
      eq(bindings.documentId, documentId),
      inArray(
        bindings.fileId,
        tx
          .select({ id: files.id })
          .from(files)
          .where(
            and(
              isNull(files.removedAt),
              inArray(files.state, [
                "reserved",
                "uploading",
                "ready",
                "attached",
              ]),
            ),
          ),
      ),
    ),
  );
}
