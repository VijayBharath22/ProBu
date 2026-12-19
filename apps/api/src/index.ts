import { readVaultKey } from "./vault/crypto.js";
import { vaultService } from "./vault/service.js";
import { createServer } from "node:http";
import { projectRealtime } from "./realtime/projects.js";
import { collaborationServer } from "./collab/server.js";
import { createApp } from "./app.js";
import { createAuthMailer } from "./auth/email.js";
import { createHumanAuth } from "./auth/service.js";
import { createDatabase } from "./db/client.js";
import { readApiEnv, readAuthEnv, readCollaborationEnv } from "./env.js";
import { documentProjection } from "./documents/projection.js";
import { fileConfig } from "./files/config.js";
import { fileService, type FileService } from "./files/service.js";
import { localStorage } from "./files/storage.js";
import { remotePort, remoteWebDirectory } from "./remote-web.js";

async function start() {
  const remote = process.env.PROBU_REMOTE_TEST === "1";
  const publicDemo = process.env.PROBU_PUBLIC_DEMO === "1";
  let webDirectory: string | undefined;
  let env: ReturnType<typeof readApiEnv>;
  let authEnv: ReturnType<typeof readAuthEnv>;
  let filesEnv: ReturnType<typeof fileConfig>;
  let collabEnv: ReturnType<typeof readCollaborationEnv>;
  try {
    env = readApiEnv(process.env);
    filesEnv = fileConfig(process.env);
    collabEnv = readCollaborationEnv(process.env);
    authEnv = readAuthEnv(
      remote
        ? {
            ...process.env,
            AUTH_EMAIL_MODE: "disabled",
            GITHUB_CLIENT_ID: undefined,
            GITHUB_CLIENT_SECRET: undefined,
          }
        : process.env,
    );
    if (remote) {
      if (
        process.env.NODE_ENV !== "production" ||
        !authEnv?.google ||
        !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(authEnv.origin) ||
        env.port !== remotePort ||
        env.trustedProxy
      ) {
        throw new Error(
          "Remote testing requires production mode, the Funnel HTTPS origin, Google OAuth, port 43114, and no trusted proxy override.",
        );
      }
    }
    if (publicDemo && (remote || process.env.NODE_ENV !== "production")) {
      throw new Error(
        "Public demo mode requires production without remote testing.",
      );
    }
    if (remote || publicDemo) webDirectory = remoteWebDirectory();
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
  if (remote && (!database || !(await database.isReady()))) {
    console.error("Remote testing could not reach PostgreSQL.");
    await database?.close();
    process.exitCode = 1;
    return;
  }
  const host = publicDemo ? "0.0.0.0" : "127.0.0.1";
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
  const storageRoot = publicDemo ? undefined : filesEnv.root;
  const projection =
    database && auth
      ? documentProjection(database.db, undefined, !storageRoot)
      : undefined;
  const collaboration =
    database && auth && collabEnv.enabled
      ? collaborationServer(database.db, auth, collabEnv, projection)
      : undefined;
  let files: FileService | undefined;
  if (database && storageRoot) {
    try {
      const local = await localStorage(storageRoot, filesEnv.headroom);
      files = fileService(
        database.db,
        filesEnv,
        local,
        collaboration?.offlineDocument,
      );
    } catch (error) {
      console.error(
        error instanceof Error
          ? error.message
          : "File storage configuration failed.",
      );
      await database.close();
      process.exitCode = 1;
      return;
    }
  }
  const vaultKey =
    remote || publicDemo
      ? undefined
      : await readVaultKey(process.env.PROBU_VAULT_KEY_FILE);
  const vault =
    database && auth
      ? vaultService(database.db, vaultKey, (projectId) =>
          realtime?.publish({ projectId, domain: "vault" }),
        )
      : undefined;
  let vaultTimer: ReturnType<typeof setInterval> | undefined;
  let vaultCleanup: Promise<void> | undefined;
  const app = createApp({
    vault,
    realtime,
    collaboration,
    files,
    database: database || undefined,
    auth,
    mail,
    capabilities: {
      email: Boolean(mail),
      google: Boolean(authEnv?.google),
      github: Boolean(authEnv?.github),
      remoteGoogleOnly: remote ? true : undefined,
      publicDemo: publicDemo ? true : undefined,
    },
    isStopping: () => stopping,
    trustedProxy: env.trustedProxy,
    remoteWebDirectory: webDirectory,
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
  realtime?.attach(server, Boolean(collaboration));
  collaboration?.attach(server);
  server.once("error", () => {
    console.error("API could not start. Check that PORT is available.");
    process.exitCode = 1;
    void Promise.allSettled([
      collaboration?.close(),
      realtime?.close(),
    ]).finally(closeDatabase);
  });
  server.listen(env.port, host, () => {
    console.log(`API listening at http://${host}:${env.port}`);
    files?.start();
    projection?.start();
    if (vault && vaultKey) {
      vaultTimer = setInterval(() => {
        vaultCleanup ??= vault
          .cleanup()
          .catch(() => console.error("Vault retention cleanup failed."))
          .finally(() => {
            vaultCleanup = undefined;
          });
      }, 60_000);
      vaultTimer.unref();
    }
  });

  function stop() {
    if (stopping) return;
    stopping = true;
    clearInterval(vaultTimer);

    const deadline = setTimeout(
      () => {
        console.error("API shutdown timed out.");
        process.exit(1);
      },
      env.pool.connectionTimeoutMillis +
        env.pool.query_timeout +
        collabEnv.shutdownGrace +
        2000,
    );

    const finish = async (error?: Error) => {
      if (error) {
        console.error("HTTP server shutdown failed.");
        process.exitCode = 1;
      }
      await files?.close().catch(() => {
        console.error("File service shutdown failed.");
        process.exitCode = 1;
      });
      await projection?.close();
      await vaultCleanup;
      await closeDatabase();
      clearTimeout(deadline);
    };
    void (async () => {
      let collabDeadline: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          collaboration?.close(),
          new Promise<never>((_, reject) => {
            collabDeadline = setTimeout(
              () => reject(new Error("Collaboration flush timed out")),
              collabEnv.shutdownGrace,
            );
          }),
        ]);
      } catch {
        console.error("Collaboration shutdown could not finish saving.");
        process.exitCode = 1;
      } finally {
        clearTimeout(collabDeadline);
      }
      if (realtime) await realtime.close().then(() => finish(), finish);
      else server.close(finish);
    })();
  }

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

void start().catch(() => {
  console.error("API startup failed.");
  process.exitCode = 1;
});
