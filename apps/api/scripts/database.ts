import { spawn } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { z } from "zod";

import { migrationsFolder } from "../drizzle.config.js";
import { createDatabase } from "../src/db/client.js";
import { readDirectDatabaseUrl, readPoolSettings } from "../src/env.js";

async function hasMigrations() {
  const journal = await readFile(
    `${migrationsFolder}/meta/_journal.json`,
    "utf8",
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (journal !== undefined) {
    const { entries } = z
      .object({ entries: z.array(z.unknown()) })
      .parse(JSON.parse(journal));
    if (entries.length > 0) return true;
  }

  const files = await readdir(migrationsFolder);
  if (files.some((file) => file.endsWith(".sql"))) {
    throw new Error("Migration SQL exists without journal entries.");
  }
  return false;
}

function runStudio(url: URL) {
  // Kit can print raw driver errors. Relay only a fixed message once it starts.
  const bin = new URL("./bin.cjs", import.meta.resolve("drizzle-kit"));
  const child = spawn(
    process.execPath,
    [
      fileURLToPath(bin),
      "studio",
      "--config=drizzle.studio.config.ts",
      "--host=127.0.0.1",
    ],
    {
      env: {
        ...process.env,
        DATABASE_URL: undefined,
        DATABASE_URL_DIRECT: url.href,
      },
      stdio: ["ignore", "pipe", "ignore"],
    },
  );

  let started = false;
  let stopping = false;
  let recentOutput = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    if (started) return;
    recentOutput += chunk;
    if (recentOutput.includes("Drizzle Studio is up and running")) {
      started = true;
      console.log("Drizzle Studio is ready at https://local.drizzle.studio");
    }
    recentOutput = recentOutput.slice(-128);
  });

  const stop = () => {
    stopping = true;
    child.kill("SIGTERM");
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  const deadline = setTimeout(() => {
    if (!started) child.kill("SIGTERM");
  }, 20_000);
  child.once("close", (code) => {
    clearTimeout(deadline);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    if (!stopping && (!started || code !== 0)) {
      console.error(
        "Drizzle Studio failed. Check the direct database configuration and port 4983.",
      );
      process.exitCode = 1;
    }
  });
  child.once("error", () => {
    // The close handler also runs when the subprocess cannot be started.
  });
}

async function main() {
  const command = process.argv[2];
  if (command !== "migrate" && command !== "studio") {
    throw new Error("Unsupported database command.");
  }
  if (command === "migrate" && !(await hasMigrations())) {
    console.log("No migrations to apply.");
    return;
  }

  let url: URL;
  let settings: ReturnType<typeof readPoolSettings>;
  try {
    url = readDirectDatabaseUrl(process.env);
    settings = readPoolSettings(process.env);
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : "Invalid database configuration.",
    );
    process.exitCode = 1;
    return;
  }

  const database = createDatabase(url, {
    max: 1,
    connectionTimeoutMillis: settings.connectionTimeoutMillis,
    idleTimeoutMillis: settings.idleTimeoutMillis,
    query_timeout: command === "studio" ? settings.query_timeout : undefined,
  });
  try {
    if (command === "migrate") {
      await migrate(database.db, { migrationsFolder });
      console.log("Migrations are up to date.");
    } else {
      if (!(await database.isReady())) throw new Error();
      runStudio(url);
    }
  } finally {
    await database.close();
  }
}

main().catch(() => {
  console.error(
    "Database command failed. Check the direct connection, permissions and migration files.",
  );
  process.exitCode = 1;
});
