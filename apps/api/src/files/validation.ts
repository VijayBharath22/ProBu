import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { type fileTypes } from "@probu/contracts";
import sharp from "sharp";
import { type z } from "zod";
import { ProjectError } from "../projects/service.js";
import { previewLimit } from "./config.js";

type Media = z.infer<typeof fileTypes>;
const byExtension: Record<string, Media> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
};

export function declareFile(
  rawName: string,
  claim: string | undefined,
  allowed: Media[],
) {
  const filename = rawName.normalize("NFC").trim();
  if (
    !filename ||
    filename.startsWith(".") ||
    Buffer.byteLength(filename) > 200 ||
    /[/\\<>:"|?*\p{C}]/u.test(filename)
  ) {
    throw new ProjectError(400, "INVALID_FILE_NAME");
  }
  const parts = filename.toLowerCase().split(".");
  const mediaType = parts.length > 1 ? byExtension[parts.at(-1)!] : undefined;
  if (
    !mediaType ||
    !allowed.includes(mediaType) ||
    parts
      .slice(0, -1)
      .some((part) =>
        /^(?:exe|com|msi|dll|bat|cmd|ps1|sh|js|jar|html?|svg|vbs|env)$/.test(
          part,
        ),
      ) ||
    (claim &&
      claim !== "application/octet-stream" &&
      claim !== mediaType &&
      !(mediaType === "text/markdown" && claim === "text/plain"))
  ) {
    throw new ProjectError(415, "UNSUPPORTED_FILE_TYPE");
  }
  return { filename, mediaType };
}

function hasControlChars(text: string) {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      code === 0x7f
    ) {
      return true;
    }
  }
  return false;
}

export async function validateContents(
  path: string,
  type: Media,
  signal: AbortSignal,
) {
  const handle = await open(path, "r");
  let prefix: Buffer;
  try {
    const result = await handle.read(Buffer.alloc(16));
    prefix = result.buffer.subarray(0, result.bytesRead);
  } finally {
    await handle.close();
  }
  const invalid = () => new ProjectError(415, "UNSUPPORTED_FILE_CONTENT");
  if (type === "application/pdf") {
    if (!/^%PDF-[12]\.\d(?:\r|\n)/.test(prefix.toString("ascii")))
      throw invalid();
    return;
  }
  if (type === "text/plain" || type === "text/markdown") {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    try {
      for await (const chunk of createReadStream(path, { signal })) {
        if (hasControlChars(decoder.decode(chunk, { stream: true })))
          throw invalid();
      }
      decoder.decode();
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof TypeError) throw invalid();
      throw error;
    }
    return;
  }
  const matches =
    type === "image/png"
      ? prefix.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : type === "image/jpeg"
        ? prefix.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
        : prefix.subarray(0, 4).toString() === "RIFF" &&
          prefix.subarray(8, 12).toString() === "WEBP";
  if (!matches) throw invalid();
  try {
    const image = sharp(path, {
      failOn: "warning",
      limitInputPixels: 16_000_000,
      limitInputChannels: 4,
    });
    const meta = await image.metadata();
    if (
      meta.mediaType !== type ||
      (meta.pages ?? 1) !== 1 ||
      !meta.width ||
      !meta.height ||
      meta.width * meta.height > 16_000_000
    )
      throw invalid();
    signal.throwIfAborted();
    const preview = await image
      .timeout({ seconds: 10 })
      .autoOrient()
      .resize({
        width: 1280,
        height: 1280,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 72 })
      .toBuffer();
    signal.throwIfAborted();
    if (preview.length > previewLimit) throw invalid();
    return preview;
  } catch {
    signal.throwIfAborted();
    throw invalid();
  }
}
