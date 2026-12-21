import { constants } from "node:fs";
import {
  link,
  lstat,
  open,
  opendir,
  realpath,
  statfs,
  unlink,
} from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

export interface ObjectStorage {
  put(
    key: string,
    source: Readable,
    signal: AbortSignal,
    bytes: number,
  ): Promise<void>;
  read(key: string, signal: AbortSignal): Promise<Readable>;
  delete(key: string): Promise<void>;
}

const repository = fileURLToPath(new URL("../../../../", import.meta.url));
export const keyPattern = /^[0-9a-f-]{36}\.(?:original|preview)$/;
const storageName =
  /^([0-9a-f-]{36}\.(?:original|preview))(?:\.(part|incoming))?$/;
function within(parent: string, child: string) {
  const path = relative(parent, child);
  return (
    path === "" ||
    (!path.startsWith("../") && path !== ".." && !isAbsolute(path))
  );
}

export async function localStorage(root: string, headroom: number) {
  const path = await realpath(root);
  const stat = await lstat(path);
  if (
    path !== resolve(root) ||
    within(repository, path) ||
    within(path, repository) ||
    !stat.isDirectory() ||
    (stat.mode & 0o077) !== 0 ||
    (process.getuid && stat.uid !== process.getuid())
  ) {
    throw new Error(
      "Use an existing private, owned FILE_STORAGE_ROOT outside the repository.",
    );
  }
  async function healthy() {
    const current = await lstat(path);
    if (
      !current.isDirectory() ||
      current.ino !== stat.ino ||
      current.dev !== stat.dev ||
      current.uid !== stat.uid ||
      (current.mode & 0o077) !== 0 ||
      (await realpath(path)) !== path
    )
      throw new Error("Attachment volume changed.");
  }
  function object(key: string) {
    if (!keyPattern.test(key)) throw new Error("Invalid object key.");
    return join(path, key);
  }
  async function remove(name: string) {
    await unlink(name).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  async function destination(name: string) {
    const handle = await open(
      name,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    return handle.createWriteStream();
  }
  const storage: ObjectStorage = {
    async put(key, source, signal) {
      await healthy();
      const target = object(key);
      const part = target + ".part";
      let written = false;
      try {
        const output = await destination(part);
        written = true;
        await pipeline(source, output, { signal });
        signal.throwIfAborted();
        const handle = await open(
          part,
          constants.O_RDONLY | constants.O_NOFOLLOW,
        );
        try {
          await handle.sync();
        } finally {
          await handle.close();
        }
        await link(part, target);
        const directory = await open(
          path,
          constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
        );
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
      } finally {
        if (written) await remove(part);
      }
    },
    async read(key) {
      await healthy();
      const handle = await open(
        object(key),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      if (!(await handle.stat()).isFile()) {
        await handle.close();
        throw new Error("Attachment object unavailable.");
      }
      return handle.createReadStream();
    },
    async delete(key) {
      await healthy();
      await remove(object(key));
      await remove(object(key) + ".part");
      await remove(object(key) + ".incoming");
    },
  };
  return {
    storage,
    async stage(
      key: string,
      source: Readable,
      bytes: number,
      signal: AbortSignal,
    ) {
      await healthy();
      const free = await statfs(path);
      if (free.bavail * free.bsize < headroom + bytes * 2)
        throw new Error("Attachment volume full.");
      const name = object(key) + ".incoming";
      let written = false;
      try {
        const output = await destination(name);
        written = true;
        await pipeline(source, output, { signal });
        return { name, discard: () => remove(name) };
      } catch (error) {
        if (written) await remove(name);
        throw error;
      }
    },
    async *scan() {
      await healthy();
      const directory = await opendir(path);
      for await (const entry of directory) {
        const parsed = storageName.exec(entry.name);
        if (!parsed || !entry.isFile()) continue;
        const name = join(path, entry.name);
        const entryStat = await lstat(name).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          },
        );
        if (!entryStat?.isFile()) continue;
        yield {
          key: parsed[1]!,
          temporary: Boolean(parsed[2]),
          modified: entryStat.mtimeMs,
          discard: () => remove(name),
        };
      }
    },
  };
}

export type LocalFiles = Awaited<ReturnType<typeof localStorage>>;
