import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { z } from "zod";
import { keyPattern, localStorage, type LocalFiles } from "./storage.js";

const config = z.object({
  FILE_R2_ENDPOINT: z
    .string()
    .regex(/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/),
  FILE_R2_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  FILE_R2_ACCESS_KEY_ID: z.string().min(1),
  FILE_R2_SECRET_ACCESS_KEY: z.string().min(1),
});

export async function r2Storage(env: NodeJS.ProcessEnv, headroom: number) {
  const settings = config.safeParse(env);
  if (!settings.success) throw new Error("Invalid private R2 configuration.");
  const {
    FILE_R2_ENDPOINT: endpoint,
    FILE_R2_BUCKET: Bucket,
    FILE_R2_ACCESS_KEY_ID: accessKeyId,
    FILE_R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = settings.data;
  const client = new S3Client({
    endpoint,
    region: "auto",
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 1,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const root = await mkdtemp(join(tmpdir(), "probu-file-staging-"));
  const close = async () => {
    client.destroy();
    await rm(root, { recursive: true, force: true });
  };

  try {
    await client.send(new HeadBucketCommand({ Bucket }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
    const scratch = await localStorage(root, headroom);
    function checkedKey(key: string) {
      if (!keyPattern.test(key)) throw new Error("Invalid object key.");
      return key;
    }

    const files: LocalFiles = {
      stage: scratch.stage,
      storage: {
        async put(key, source, signal, bytes) {
          try {
            await client.send(
              new PutObjectCommand({
                Bucket,
                Key: checkedKey(key),
                Body: source,
                ContentLength: bytes,
                ContentType: "application/octet-stream",
                CacheControl: "private, no-store",
                IfNoneMatch: "*",
              }),
              { abortSignal: signal },
            );
          } finally {
            source.destroy();
          }
        },
        async read(key, signal) {
          const result = await client.send(
            new GetObjectCommand({
              Bucket,
              Key: checkedKey(key),
            }),
            { abortSignal: signal },
          );
          if (!(result.Body instanceof Readable))
            throw new Error("Attachment object unavailable.");
          return result.Body;
        },
        async delete(key) {
          await client.send(
            new DeleteObjectCommand({
              Bucket,
              Key: checkedKey(key),
            }),
            { abortSignal: AbortSignal.timeout(10_000) },
          );
        },
      },
      async *scan() {
        yield* scratch.scan();
        let cursor: string | undefined;
        do {
          const page = await client.send(
            new ListObjectsV2Command({
              Bucket,
              ContinuationToken: cursor,
            }),
            { abortSignal: AbortSignal.timeout(10_000) },
          );
          for (const object of page.Contents ?? []) {
            if (
              !object.Key ||
              !keyPattern.test(object.Key) ||
              !object.LastModified
            )
              continue;
            const key = object.Key;
            yield {
              key,
              temporary: false,
              modified: object.LastModified.getTime(),
              // Unreferenced durable objects require operator reconciliation.
              discard: async () => {},
            };
          }
          cursor = page.NextContinuationToken;
        } while (cursor);
      },
    };
    return { files, close };
  } catch {
    await close();
    throw new Error("Private R2 storage could not be opened.");
  }
}
