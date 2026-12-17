import { healthResponseSchema } from "@probu/contracts";
import express from "express";

import { createDatabase } from "./db/client.js";
import { readApiEnv } from "./env.js";

function start() {
  let env: ReturnType<typeof readApiEnv>;
  try {
    env = readApiEnv(process.env);
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Invalid API configuration.",
    );
    process.exitCode = 1;
    return;
  }

  const database = env.databaseUrl && createDatabase(env.databaseUrl, env.pool);
  const host = "127.0.0.1";
  const app = express();
  app.disable("x-powered-by");

  const health = healthResponseSchema.parse({ status: "ok" });
  let stopping = false;

  app.get("/health", (_request, response) => {
    response.json(health);
  });

  app.get("/ready", async (_request, response) => {
    const available = !stopping && (await database?.isReady()) && !stopping;
    response.set("Cache-Control", "no-store");
    response
      .status(available ? 200 : 503)
      .json({ status: available ? "ready" : "unavailable" });
  });

  async function closeDatabase() {
    try {
      await database?.close();
    } catch {
      console.error("Database shutdown failed.");
      process.exitCode = 1;
    }
  }

  const server = app.listen(env.port, host, (error) => {
    if (error) {
      console.error("API could not start. Check that PORT is available.");
      process.exitCode = 1;
      void closeDatabase();
      return;
    }

    console.log(`API listening at http://${host}:${env.port}`);
  });

  function stop() {
    if (stopping) return;
    stopping = true;

    const deadline = setTimeout(
      () => {
        console.error("API shutdown timed out.");
        process.exit(1);
      },
      env.pool.connectionTimeoutMillis + env.pool.query_timeout + 2000,
    );

    server.close(async (error) => {
      if (error) {
        console.error("HTTP server shutdown failed.");
        process.exitCode = 1;
      }
      await closeDatabase();
      clearTimeout(deadline);
    });
  }

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

start();
