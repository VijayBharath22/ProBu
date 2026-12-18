import { pipeline } from "node:stream/promises";
import { uploadStatus } from "@probu/contracts";
import type { Request, Response } from "express";
import { ProjectError } from "../projects/service.js";
import type { FileHuman, FileScope } from "./file-scope.js";
import type { FileService } from "./service.js";

export async function uploadFileContent(
  request: Request,
  response: Response,
  files: FileService,
  actor: FileHuman,
  scope: FileScope,
  id: string,
) {
  const encoding = request.headers["content-encoding"];
  if (encoding && encoding.toLowerCase() !== "identity")
    throw new ProjectError(415, "UNSUPPORTED_CONTENT_ENCODING");
  if (!request.is("application/octet-stream"))
    throw new ProjectError(415, "OCTET_STREAM_REQUIRED");
  const rawLength = request.headers["content-length"];
  let length: number | undefined;
  if (rawLength !== undefined) {
    if (!/^\d+$/.test(rawLength)) throw new ProjectError(400, "FILE_LENGTH");
    length = Number(rawLength);
    if (!Number.isSafeInteger(length))
      throw new ProjectError(413, "FILE_LIMIT");
  }
  const controller = new AbortController();
  const onClose = () => {
    if (!response.writableFinished) controller.abort();
  };
  request.on("aborted", onClose);
  response.on("close", onClose);
  try {
    response.json(
      uploadStatus.parse(
        await files.upload(
          actor,
          scope,
          id,
          request,
          length,
          controller.signal,
        ),
      ),
    );
  } finally {
    request.off("aborted", onClose);
    response.off("close", onClose);
  }
}

export async function streamFile(
  response: Response,
  files: FileService,
  actor: FileHuman,
  scope: FileScope,
  messageId: string | null,
  id: string,
  preview: boolean,
) {
  const controller = new AbortController();
  const onClose = () => {
    if (!response.writableFinished) controller.abort();
  };
  response.on("close", onClose);
  try {
    await files.download(
      actor,
      scope,
      messageId,
      id,
      preview,
      controller.signal,
      async (body, file, signal) => {
        const headers: Record<string, string> = {
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy": preview
            ? "default-src 'none'"
            : "default-src 'none'; sandbox",
        };
        if (preview) {
          headers["Content-Type"] = "image/webp";
          headers["Content-Disposition"] = "inline";
          headers["Content-Length"] = String(file.previewBytes!);
        } else {
          const ascii = file
            .filename!.replace(/[^\x20-\x7e]/g, "_")
            .replace(/["\\]/g, "_");
          headers["Content-Type"] = "application/octet-stream";
          headers["Content-Disposition"] =
            `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename!)}`;
          headers["Content-Length"] = String(file.sizeBytes);
        }
        response.set(headers);
        await pipeline(body, response, { signal });
      },
    );
  } catch (error) {
    if (!response.headersSent) throw error;
    if (!response.destroyed) response.destroy();
  } finally {
    response.off("close", onClose);
  }
}
