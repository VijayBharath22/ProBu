import { createServer } from "node:http";
import { projectRealtime } from "./realtime/projects.js";
import { createApp } from "./app.js";
import { createAuthMailer } from "./auth/email.js";
import { createHumanAuth } from "./auth/service.js";
import { createDatabase } from "./db/client.js";
import { readApiEnv, readAuthEnv } from "./env.js";

function start() {
  let env: ReturnType<typeof readApiEnv>;
  let authEnv: ReturnType<typeof readAuthEnv>;
  try {
    env = readApiEnv(process.env);
    authEnv = readAuthEnv(process.env);
    if (authEnv && !env.databaseUrl)
      throw new Error("Authentication requires DATABASE_URL.");
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Invalid API configuration.",
    );
    process.exitCode = 1;
    return;
  }

  const database = env.databaseUrl && createDatabase(env.databaseUrl, env.pool);
  const host = "127.0.0.1";
  let stopping = false;
  const mail =
    authEnv?.email &&
    createAuthMailer(authEnv.email.transport, authEnv.email.from);
  const auth =
    database && authEnv
      ? createHumanAuth(database.db, { ...authEnv, mail })
      : undefined;
  const realtime =
    database && auth ? projectRealtime(database.db, auth) : undefined;
  const app = createApp({
    realtime,
    database: database || undefined,
    auth,
    mail,
    capabilities: {
      email: Boolean(mail),
      google: Boolean(authEnv?.google),
      github: Boolean(authEnv?.github),
    },
    isStopping: () => stopping,
    trustedProxy: env.trustedProxy,
  });

  async function closeDatabase() {
    try {
      await database?.close();
    } catch {
      console.error("Database shutdown failed.");
      process.exitCode = 1;
    }
  }

  const server = createServer(app);
  realtime?.attach(server);
  server.once("error", () => {
    console.error("API could not start. Check that PORT is available.");
    process.exitCode = 1;
    if (realtime) void realtime.close().finally(closeDatabase);
    else void closeDatabase();
  });
  server.listen(env.port, host, () => {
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

    const finish = async (error?: Error) => {
      if (error) {
        console.error("HTTP server shutdown failed.");
        process.exitCode = 1;
      }
      await closeDatabase();
      clearTimeout(deadline);
    };
    if (realtime) void realtime.close().then(() => finish(), finish);
    else server.close(finish);
  }

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

start();
