import { isAbsolute } from "node:path";
import { fileTypes, maxAttachments, type uploadPolicy } from "@probu/contracts";
import { z } from "zod";

const mib = 1024 * 1024;
function integer(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  max: number,
) {
  const value = env[key];
  if (value === undefined) return fallback;
  const parsed = z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().min(1).max(max))
    .safeParse(value);
  if (!parsed.success) throw new Error("Invalid " + key);
  return parsed.data;
}

export function fileConfig(env: NodeJS.ProcessEnv) {
  const root = env.FILE_STORAGE_ROOT;
  if (root !== undefined && !isAbsolute(root))
    throw new Error("FILE_STORAGE_ROOT must be an absolute path.");
  const driver = env.FILE_STORAGE_DRIVER ?? "local";
  if (driver !== "local" && driver !== "r2")
    throw new Error("Invalid FILE_STORAGE_DRIVER.");
  if (driver === "r2" && root)
    throw new Error("FILE_STORAGE_ROOT must be unset when using R2.");
  const policy: z.infer<typeof uploadPolicy> = {
    enabled: Boolean(root) || driver === "r2",
    types: env.FILE_ALLOWED_TYPES
      ? z
          .array(fileTypes)
          .min(1)
          .parse(env.FILE_ALLOWED_TYPES.split(",").map((item) => item.trim()))
      : [...fileTypes.options],
    maxFileBytes: integer(env, "FILE_MAX_BYTES", 10 * mib, 100 * mib),
    maxMessageBytes: integer(
      env,
      "FILE_MESSAGE_MAX_BYTES",
      25 * mib,
      500 * mib,
    ),
    maxAttachments: integer(
      env,
      "FILE_MESSAGE_MAX_ATTACHMENTS",
      4,
      maxAttachments,
    ),
  };
  return {
    root,
    driver,
    policy,
    uploaderBytes: integer(
      env,
      "FILE_UPLOADER_QUOTA_BYTES",
      250 * mib,
      100 * 1024 * mib,
    ),
    draftLimit: integer(env, "FILE_MAX_DRAFTS", 8, 100),
    headroom: integer(env, "FILE_DISK_HEADROOM_BYTES", 64 * mib, 1024 * mib),
    expiryMs: 24 * 60 * 60 * 1000,
  };
}

export type FileConfig = ReturnType<typeof fileConfig>;
export const previewLimit = 512 * 1024;
