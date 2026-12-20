import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import type { uploadPolicy } from "@probu/contracts";
import type { z } from "zod";
import { liveChatApi } from "./api";
import { denied, type QueuedUpload, type Scratch } from "./live-model";

type Policy = z.infer<typeof uploadPolicy>;
const maxConcurrent = 2;

function friendlyError(error: unknown) {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    const code = (error.response?.data as { code?: string } | undefined)?.code;
    if (status === 413 || code === "FILE_LIMIT" || code === "FILE_LENGTH")
      return "File exceeds size limit.";
    if (status === 415 || code?.startsWith("UNSUPPORTED_"))
      return "Unsupported file type or content.";
    if (status === 400 && code === "INVALID_FILE_NAME")
      return "Invalid filename.";
    if (status === 429 || code === "FILE_QUOTA")
      return "Upload quota or rate limit reached.";
    if (status === 404) return "Conversation unavailable.";
    if (status === 503) return "File storage unavailable.";
  }
  return "Upload failed. Retry to try again.";
}

function isRecoverable(error: unknown) {
  if (!isAxiosError(error)) return false;
  const status = error.response?.status;
  return !status || status >= 500 || status === 408;
}

export function abortRoomUploads(
  scratch: Scratch,
  scopeId: string,
  projectId?: string,
) {
  const list = scratch.uploads.get(scopeId);
  if (!list) return;
  const roomId = scopeId.split("/", 1)[0]!;
  for (const item of list) {
    item.controller?.abort();
    if (projectId && item.fileId && item.state !== "error") {
      void liveChatApi
        .cancelUpload(projectId, roomId, item.fileId)
        .catch(() => {});
    }
  }
  scratch.uploads.delete(scopeId);
}

export function useAttachments(options: {
  projectId: string;
  roomId: string;
  scopeId: string;
  scratch: Scratch;
  policy?: Policy;
  onAccessLost?: () => void;
}) {
  const { projectId, roomId, scopeId, scratch, policy, onAccessLost } = options;
  const [, redraw] = useState(0);
  const mounted = useRef(true);
  const running = useRef(0);
  const retrying = useRef(new Set<string>());
  const scopeRef = useRef({ projectId, roomId });
  scopeRef.current = { projectId, roomId };

  const items = scratch.uploads.get(scopeId) ?? [];

  const patch = useCallback(
    (
      localId: string,
      update: Partial<QueuedUpload> | ((cur: QueuedUpload) => QueuedUpload),
    ) => {
      const current = scratch.uploads.get(scopeId) ?? [];
      if (!current.some((entry) => entry.localId === localId)) return;
      const next = current.map((entry) =>
        entry.localId === localId
          ? typeof update === "function"
            ? update(entry)
            : { ...entry, ...update }
          : entry,
      );
      scratch.uploads.set(scopeId, next);
      if (mounted.current) redraw((n) => n + 1);
    },
    [scopeId, scratch],
  );

  const pump = useCallback(() => {
    if (!policy?.enabled) return;
    while (running.current < maxConcurrent) {
      const next = scratch.uploads
        .get(scopeId)
        ?.find((item) => item.state === "queued");
      if (!next) break;
      running.current++;
      const controller = new AbortController();
      patch(next.localId, {
        state: "reserving",
        progress: 0,
        error: undefined,
        controller,
      });
      void (async () => {
        let currentFileId = next.fileId;
        try {
          if (next.file.size <= 0) {
            patch(next.localId, {
              state: "error",
              error: "File is empty.",
              controller: undefined,
            });
            return;
          }
          if (next.file.size > policy.maxFileBytes) {
            patch(next.localId, {
              state: "error",
              error: `Exceeds ${(policy.maxFileBytes / (1024 * 1024)).toFixed(0)} MiB limit.`,
              controller: undefined,
            });
            return;
          }
          const reserved = await liveChatApi.reserveUpload(
            projectId,
            roomId,
            {
              uploadId: next.uploadId,
              filename: next.file.name,
              sizeBytes: next.file.size,
              contentType: next.file.type || undefined,
            },
            controller.signal,
          );
          currentFileId = reserved.id;
          if (reserved.state === "ready" && reserved.file) {
            patch(next.localId, {
              fileId: reserved.id,
              state: "ready",
              progress: 100,
              attachment: reserved.file,
              controller: undefined,
            });
            return;
          }
          patch(next.localId, {
            fileId: reserved.id,
            state: "uploading",
            progress: 0,
          });
          const uploaded = await liveChatApi.uploadContent(
            projectId,
            roomId,
            reserved.id,
            next.file,
            (event) => {
              const total = event.total || next.file.size;
              const pct =
                total > 0 ? Math.round((event.loaded / total) * 100) : 0;
              if (event.loaded >= next.file.size || pct >= 100) {
                patch(next.localId, { state: "validating", progress: 100 });
              } else {
                patch(next.localId, {
                  state: "uploading",
                  progress: Math.min(99, pct),
                });
              }
            },
            controller.signal,
          );
          if (uploaded.state === "ready" && uploaded.file) {
            patch(next.localId, {
              state: "ready",
              progress: 100,
              attachment: uploaded.file,
              controller: undefined,
            });
          } else {
            patch(next.localId, {
              state: "error",
              error: "Upload could not be finalized.",
              controller: undefined,
            });
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          if (denied(error)) {
            onAccessLost?.();
            return;
          }
          if (currentFileId && isRecoverable(error)) {
            try {
              const checked = await liveChatApi.uploadStatus(
                projectId,
                roomId,
                currentFileId,
              );
              if (checked.state === "ready" && checked.file) {
                patch(next.localId, {
                  fileId: currentFileId,
                  state: "ready",
                  progress: 100,
                  attachment: checked.file,
                  controller: undefined,
                });
                return;
              }
            } catch {
              // Fall through to error state.
            }
          }
          patch(next.localId, {
            fileId: currentFileId,
            state: "error",
            error: friendlyError(error),
            controller: undefined,
          });
        } finally {
          running.current--;
          if (mounted.current && scopeRef.current.roomId === roomId) {
            pump();
          }
        }
      })();
    }
  }, [onAccessLost, patch, policy, projectId, roomId, scopeId, scratch]);

  useEffect(() => {
    mounted.current = true;
    pump();
    return () => {
      mounted.current = false;
    };
  }, [pump]);

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      if (!policy?.enabled) return;
      const existing = scratch.uploads.get(scopeId) ?? [];
      const incoming = [...fileList];
      const added: QueuedUpload[] = incoming.map((file) => ({
        localId: crypto.randomUUID(),
        uploadId: crypto.randomUUID(),
        file,
        state: "queued",
        progress: 0,
      }));
      scratch.uploads.set(scopeId, [...existing, ...added]);
      redraw((n) => n + 1);
      pump();
    },
    [policy, pump, scopeId, scratch],
  );

  const removeItem = useCallback(
    (localId: string) => {
      const existing = scratch.uploads.get(scopeId) ?? [];
      const target = existing.find((entry) => entry.localId === localId);
      if (target) {
        target.controller?.abort();
        if (target.fileId) {
          void liveChatApi
            .cancelUpload(projectId, roomId, target.fileId)
            .catch(() => {});
        }
      }
      const next = existing.filter((entry) => entry.localId !== localId);
      if (next.length) scratch.uploads.set(scopeId, next);
      else scratch.uploads.delete(scopeId);
      redraw((n) => n + 1);
      pump();
    },
    [projectId, pump, roomId, scopeId, scratch],
  );

  const retryItem = useCallback(
    async (localId: string) => {
      const existing = scratch.uploads.get(scopeId) ?? [];
      const target = existing.find((entry) => entry.localId === localId);
      // Only a failed item can be retried, and only one retry may be in
      // flight per item: a double click must not start a second upload.
      if (!target || target.state !== "error" || retrying.current.has(localId))
        return;
      retrying.current.add(localId);
      try {
        const staleFileId = target.fileId;
        if (staleFileId) {
          try {
            const checked = await liveChatApi.uploadStatus(
              projectId,
              roomId,
              staleFileId,
            );
            if (checked.state === "ready" && checked.file) {
              patch(localId, {
                state: "ready",
                progress: 100,
                attachment: checked.file,
                error: undefined,
              });
              return;
            }
          } catch {
            // Start a fresh upload reservation below.
          }
          // Release the abandoned reservation so it does not keep counting
          // against the draft quota until it expires.
          await liveChatApi
            .cancelUpload(projectId, roomId, staleFileId)
            .catch(() => {});
        }
        const current = (scratch.uploads.get(scopeId) ?? []).find(
          (entry) => entry.localId === localId,
        );
        if (!current || current.state !== "error") return;
        patch(localId, {
          uploadId: crypto.randomUUID(),
          fileId: undefined,
          state: "queued",
          progress: 0,
          error: undefined,
        });
        pump();
      } finally {
        retrying.current.delete(localId);
      }
    },
    [patch, projectId, pump, roomId, scopeId, scratch],
  );

  const consumeReady = useCallback(() => {
    const existing = scratch.uploads.get(scopeId) ?? [];
    const ready = existing.filter(
      (item) => item.state === "ready" && item.fileId,
    );
    const remaining = existing.filter((item) => item.state !== "ready");
    if (remaining.length) scratch.uploads.set(scopeId, remaining);
    else scratch.uploads.delete(scopeId);
    redraw((n) => n + 1);
    return ready;
  }, [scopeId, scratch]);

  return { items, addFiles, removeItem, retryItem, consumeReady };
}
