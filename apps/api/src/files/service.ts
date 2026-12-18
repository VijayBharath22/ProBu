import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import {
  fileTypes,
  type uploadReservation,
  type uploadStatus,
} from "@probu/contracts";
import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { type z } from "zod";
import { chatScope, chatUnavailable } from "../chat/policy.js";
import {
  chatConversations,
  chatFileBindings as bindings,
  chatMessages,
  storedFiles as files,
  fileUsage,
  session,
} from "../db/schema/index.js";
import { ProjectError } from "../projects/service.js";
import type { Database, Transaction } from "../tasks/provision.js";
import { fileMetadata } from "./chat-bindings.js";
import { type FileConfig, previewLimit } from "./config.js";
import type { LocalFiles } from "./storage.js";
import { declareFile, validateContents } from "./validation.js";

export type FileHuman = {
  kind: "human";
  id: string;
  sessionId: string;
  expiresAt: Date;
};
type Scope = { projectId: string; room: string };
type Reader = Database | Transaction;
type File = typeof files.$inferSelect;
const unavailable = () => new ProjectError(503, "FILE_STORAGE_UNAVAILABLE");
const conflict = () => new ProjectError(409, "UPLOAD_CONFLICT");
const now = sql`clock_timestamp()`;
const maxTransferMs = 3 * 60 * 1000;

function status(file: File): z.infer<typeof uploadStatus> {
  return {
    id: file.id,
    state: file.state,
    expiresAt: file.expiresAt.toISOString(),
    file: file.state === "ready" ? fileMetadata(file) : undefined,
  };
}

export function fileService(
  db: Database,
  config: FileConfig,
  local: LocalFiles,
) {
  const active = new Set<{
    actor: FileHuman;
    scope: Scope;
    fileId: string;
    controller: AbortController;
    uploading: boolean;
  }>();
  let writes = 0;
  let cleanup: Promise<unknown> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;

  function permitted(
    reader: Reader,
    actor: FileHuman,
    scope: Scope,
    lock = false,
  ) {
    if (actor.kind !== "human") throw chatUnavailable();
    const query = reader
      .select({
        id: chatConversations.id,
        kind: chatConversations.kind,
        first: chatConversations.firstUser,
        second: chatConversations.secondUser,
      })
      .from(chatConversations)
      .innerJoin(
        session,
        and(
          eq(session.id, actor.sessionId),
          eq(session.userId, actor.id),
          gt(session.expiresAt, now),
        ),
      )
      .where(
        and(
          eq(chatConversations.id, scope.room),
          chatScope(reader, actor, scope.projectId),
        ),
      );
    return lock ? query.for("share", { of: session }) : query;
  }

  async function requireScope(
    reader: Reader,
    actor: FileHuman,
    scope: Scope,
    lock = false,
  ) {
    const [row] = await permitted(reader, actor, scope, lock);
    if (!row) throw chatUnavailable();
    return row;
  }

  function draft(
    reader: Reader,
    actor: FileHuman,
    scope: Scope,
    id: string,
    locked = false,
  ) {
    const query = reader
      .select({ file: files, messageId: bindings.messageId })
      .from(files)
      .innerJoin(bindings, eq(files.id, bindings.fileId))
      .where(
        and(
          eq(files.id, id),
          eq(files.projectId, scope.projectId),
          eq(bindings.conversationId, scope.room),
          eq(files.uploaderId, actor.id),
        ),
      );
    return locked ? query.for("update", { of: files }) : query;
  }

  async function transfer<T>(
    actor: FileHuman,
    scope: Scope,
    fileId: string,
    uploading: boolean,
    signal: AbortSignal,
    work: (signal: AbortSignal) => Promise<T>,
  ) {
    if (stopped || (uploading && writes >= 3) || active.size >= 24)
      throw unavailable();
    const controller = new AbortController();
    const entry = { actor, scope, fileId, controller, uploading };
    active.add(entry);
    if (uploading) writes++;
    try {
      const ttl = Math.min(
        maxTransferMs,
        actor.expiresAt.getTime() - Date.now(),
      );
      if (ttl <= 0) throw chatUnavailable();
      return await work(
        AbortSignal.any([signal, controller.signal, AbortSignal.timeout(ttl)]),
      );
    } finally {
      if (uploading) writes--;
      active.delete(entry);
    }
  }

  function interrupt(ids: string[]) {
    const selected = new Set(ids);
    for (const entry of active)
      if (selected.has(entry.fileId)) entry.controller.abort(chatUnavailable());
  }

  async function revoke<T>(work: () => Promise<T>) {
    try {
      return await work();
    } finally {
      if (active.size) {
        await Promise.all(
          [...active].map(async (entry) => {
            const allowed = await permitted(db, entry.actor, entry.scope).catch(
              () => [],
            );
            if (!allowed.length) entry.controller.abort(chatUnavailable());
          }),
        );
      }
    }
  }

  async function sweep() {
    const rows = await db
      .select({
        id: files.id,
        original: files.originalKey,
        preview: files.previewKey,
        attempts: files.purgeAttempts,
      })
      .from(files)
      .where(
        or(
          and(
            inArray(files.state, ["reserved", "uploading", "ready"]),
            lte(files.expiresAt, now),
          ),
          and(eq(files.state, "purging"), lte(files.purgeAfter, now)),
        ),
      )
      .orderBy(asc(files.purgeAfter), asc(files.expiresAt))
      .limit(32);

    for (const row of rows) {
      if (
        [...active].some((entry) => entry.fileId === row.id && entry.uploading)
      )
        continue;
      const [claimed] = await db
        .update(files)
        .set({ state: "purging", purgeAfter: new Date() })
        .where(
          and(
            eq(files.id, row.id),
            or(
              and(
                inArray(files.state, ["reserved", "uploading", "ready"]),
                lte(files.expiresAt, now),
              ),
              and(eq(files.state, "purging"), lte(files.purgeAfter, now)),
            ),
          ),
        )
        .returning({ id: files.id });
      if (!claimed) continue;
      try {
        for (const key of [row.original, row.preview])
          if (key) await local.storage.delete(key);
        await db.transaction(async (tx) => {
          const [file] = await tx
            .update(files)
            .set({
              state: "purged",
              filename: null,
              mediaType: null,
              checksum: null,
              originalKey: null,
              previewKey: null,
              previewBytes: null,
              purgeAfter: null,
            })
            .where(and(eq(files.id, row.id), eq(files.state, "purging")))
            .returning();
          if (!file) return;
          const [bound] = await tx
            .select({ messageId: bindings.messageId })
            .from(bindings)
            .where(eq(bindings.fileId, file.id));
          await tx
            .update(fileUsage)
            .set({
              bytes: sql`${fileUsage.bytes} - ${file.chargedBytes}`,
              drafts: sql`${fileUsage.drafts} - ${bound?.messageId ? 0 : 1}`,
            })
            .where(
              and(
                eq(fileUsage.projectId, file.projectId),
                eq(fileUsage.uploaderId, file.uploaderId),
              ),
            );
        });
      } catch {
        await db
          .update(files)
          .set({
            purgeAttempts: row.attempts + 1,
            purgeAfter: new Date(
              Date.now() +
                Math.min(
                  60 * 60_000,
                  1000 * 2 ** Math.min(row.attempts + 2, 12),
                ),
            ),
          })
          .where(and(eq(files.id, row.id), eq(files.state, "purging")));
        console.error("Attachment cleanup will retry.");
      }
    }
  }

  async function reconcile(graceMs = config.expiryMs) {
    let unknown = 0;
    let pending: {
      key: string;
      temporary: boolean;
      discard: () => Promise<void>;
    }[] = [];
    async function checkBatch() {
      if (!pending.length) return;
      const keys = pending.map((entry) => entry.key);
      const known = await db
        .select({ original: files.originalKey, preview: files.previewKey })
        .from(files)
        .where(
          or(inArray(files.originalKey, keys), inArray(files.previewKey, keys)),
        );
      const referenced = new Set(
        known.flatMap((file) => [file.original, file.preview]),
      );
      for (const entry of pending) {
        if (referenced.has(entry.key)) continue;
        if (entry.temporary) await entry.discard();
        else unknown++;
      }
      pending = [];
    }
    for await (const entry of local.scan()) {
      if (Date.now() - entry.modified < graceMs) continue;
      pending.push(entry);
      if (pending.length === 64) await checkBatch();
    }
    await checkBatch();
    if (unknown)
      console.error(
        "Unreferenced attachment objects need operator reconciliation.",
        unknown,
      );
    return unknown;
  }

  return {
    policy: config.policy,
    revoke,
    interrupt,
    requireScope,
    checkScope: (actor: FileHuman, scope: Scope) =>
      requireScope(db, actor, scope),
    async reserve(
      actor: FileHuman,
      scope: Scope,
      input: z.infer<typeof uploadReservation>,
    ) {
      return db.transaction(async (tx) => {
        await requireScope(tx, actor, scope);
        const declared = declareFile(
          input.filename,
          input.contentType,
          config.policy.types,
        );
        if (input.sizeBytes > config.policy.maxFileBytes)
          throw new ProjectError(413, "FILE_LIMIT");
        const preview = declared.mediaType.startsWith("image/");
        await tx
          .insert(fileUsage)
          .values({ projectId: scope.projectId, uploaderId: actor.id })
          .onConflictDoNothing();
        const usageScope = and(
          eq(fileUsage.projectId, scope.projectId),
          eq(fileUsage.uploaderId, actor.id),
        );
        const [usage] = await tx
          .select()
          .from(fileUsage)
          .where(usageScope)
          .for("update");
        const [prior] = await tx
          .select({ file: files, room: bindings.conversationId })
          .from(files)
          .innerJoin(bindings, eq(bindings.fileId, files.id))
          .where(
            and(
              eq(files.projectId, scope.projectId),
              eq(files.uploaderId, actor.id),
              eq(files.uploadId, input.uploadId),
            ),
          );
        if (prior) {
          if (prior.room !== scope.room) throw chatUnavailable();
          if (
            prior.file.state !== "purged" &&
            (prior.file.filename !== declared.filename ||
              prior.file.mediaType !== declared.mediaType ||
              prior.file.sizeBytes !== input.sizeBytes)
          )
            throw conflict();
          return status(prior.file);
        }
        const charged = input.sizeBytes + (preview ? previewLimit : 0);
        if (
          usage!.bytes + charged > config.uploaderBytes ||
          usage!.drafts >= config.draftLimit
        ) {
          throw new ProjectError(429, "FILE_QUOTA");
        }
        const id = randomUUID();
        const [file] = await tx
          .insert(files)
          .values({
            ...declared,
            id,
            projectId: scope.projectId,
            uploaderId: actor.id,
            uploadId: input.uploadId,
            sizeBytes: input.sizeBytes,
            chargedBytes: charged,
            originalKey: id + ".original",
            previewKey: preview ? id + ".preview" : null,
            expiresAt: new Date(Date.now() + config.expiryMs),
          })
          .returning();
        await tx.insert(bindings).values({
          fileId: id,
          projectId: scope.projectId,
          conversationId: scope.room,
        });
        await tx
          .update(fileUsage)
          .set({ bytes: usage!.bytes + charged, drafts: usage!.drafts + 1 })
          .where(usageScope);
        return status(file!);
      });
    },
    async status(actor: FileHuman, scope: Scope, id: string) {
      return db.transaction(
        async (tx) => {
          await requireScope(tx, actor, scope);
          const [row] = await draft(tx, actor, scope, id);
          if (!row) throw chatUnavailable();
          return status(row.file);
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    async cancel(actor: FileHuman, scope: Scope, id: string) {
      const changed = await db.transaction(async (tx) => {
        await requireScope(tx, actor, scope);
        const [row] = await draft(tx, actor, scope, id, true);
        if (!row || row.messageId) throw chatUnavailable();
        if (["purging", "purged"].includes(row.file.state)) return false;
        await tx
          .update(files)
          .set({
            state: "purging",
            purgeAfter: new Date(),
            removedBy: actor.id,
            removedAt: new Date(),
          })
          .where(eq(files.id, id));
        return true;
      });
      if (changed) interrupt([id]);
    },
    upload(
      actor: FileHuman,
      scope: Scope,
      id: string,
      input: Readable,
      length: number | undefined,
      signal: AbortSignal,
    ) {
      return transfer(actor, scope, id, true, signal, async (guard) => {
        const file = await db.transaction(async (tx) => {
          await requireScope(tx, actor, scope);
          const [row] = await draft(tx, actor, scope, id, true);
          if (!row || row.messageId) throw chatUnavailable();
          if (
            row.file.state !== "reserved" ||
            row.file.expiresAt.getTime() <= Date.now()
          )
            throw conflict();
          if (length !== undefined && length !== row.file.sizeBytes)
            throw new ProjectError(
              length > row.file.sizeBytes ? 413 : 400,
              "FILE_LENGTH",
            );
          if (row.file.sizeBytes > config.policy.maxFileBytes)
            throw new ProjectError(413, "FILE_LIMIT");
          await tx
            .update(files)
            .set({ state: "uploading" })
            .where(eq(files.id, id));
          return row.file;
        });
        const digest = createHash("sha256");
        async function* metered() {
          let count = 0;
          for await (const chunk of input) {
            guard.throwIfAborted();
            count += chunk.length;
            if (count > file.sizeBytes)
              throw new ProjectError(413, "FILE_LIMIT");
            digest.update(chunk);
            yield chunk;
          }
          if (count !== file.sizeBytes)
            throw new ProjectError(400, "FILE_LENGTH");
        }
        let staged: Awaited<ReturnType<LocalFiles["stage"]>> | undefined;
        // End a pending read from the HTTP body even when the client stops sending bytes.
        const stopInput = () => {
          if (!input.readableEnded) input.destroy();
        };
        guard.addEventListener("abort", stopInput, { once: true });
        try {
          guard.throwIfAborted();
          staged = await local.stage(
            file.originalKey!,
            Readable.from(metered()),
            file.chargedBytes,
            guard,
          );
          const preview = await validateContents(
            staged.name,
            fileTypes.parse(file.mediaType),
            guard,
          );
          await local.storage.put(
            file.originalKey!,
            createReadStream(staged.name),
            guard,
          );
          if (preview)
            await local.storage.put(
              file.previewKey!,
              Readable.from(preview),
              guard,
            );
          await staged.discard();
          const verified = await db.transaction(async (tx) => {
            guard.throwIfAborted();
            await requireScope(tx, actor, scope, true);
            const [row] = await tx
              .update(files)
              .set({
                state: "ready",
                checksum: digest.digest("hex"),
                previewBytes: preview?.length,
              })
              .where(
                and(
                  eq(files.id, id),
                  eq(files.state, "uploading"),
                  gt(files.expiresAt, now),
                ),
              )
              .returning();
            if (!row) throw conflict();
            return row;
          });
          return status(verified);
        } catch (error) {
          await db
            .update(files)
            .set({ state: "purging", purgeAfter: new Date() })
            .where(and(eq(files.id, id), eq(files.state, "uploading")))
            .catch(() => console.error("Attachment upload cleanup deferred."));
          if (error instanceof ProjectError) throw error;
          if (guard.aborted && guard.reason instanceof ProjectError)
            throw guard.reason;
          throw unavailable();
        } finally {
          guard.removeEventListener("abort", stopInput);
          await staged?.discard().catch(() => {});
        }
      });
    },
    download(
      actor: FileHuman,
      scope: Scope,
      message: string,
      id: string,
      preview: boolean,
      signal: AbortSignal,
      send: (body: Readable, file: File, guard: AbortSignal) => Promise<void>,
    ) {
      return transfer(actor, scope, id, false, signal, async (guard) => {
        async function authorized() {
          const [file] = await db
            .select({ file: files })
            .from(files)
            .innerJoin(bindings, eq(files.id, bindings.fileId))
            .innerJoin(chatMessages, eq(bindings.messageId, chatMessages.id))
            .where(
              and(
                eq(files.id, id),
                eq(files.projectId, scope.projectId),
                eq(bindings.conversationId, scope.room),
                eq(chatMessages.id, message),
                isNull(chatMessages.deletedAt),
                eq(files.state, "attached"),
                sql`exists (${permitted(db, actor, scope)})`,
              ),
            );
          if (!file || (preview && !file.file.previewBytes))
            throw chatUnavailable();
          return file.file;
        }
        const file = await authorized();
        guard.throwIfAborted();
        const body = await local.storage
          .read((preview ? file.previewKey : file.originalKey)!)
          .catch(() => {
            console.error("Attachment stream could not open.");
            throw unavailable();
          });
        try {
          await authorized();
          guard.throwIfAborted();
          await send(body, file, guard);
        } finally {
          body.destroy();
        }
      });
    },
    start() {
      const run = () => {
        if (cleanup || stopped) return;
        cleanup = sweep()
          .catch(() => console.error("Attachment cleanup unavailable."))
          .finally(() => {
            cleanup = undefined;
          });
      };
      run();
      timer = setInterval(run, 30_000);
      timer.unref();
    },
    sweep,
    reconcile,
    async close() {
      stopped = true;
      clearInterval(timer);
      for (const entry of active) entry.controller.abort();
      await cleanup;
    },
  };
}

export type FileService = ReturnType<typeof fileService>;
