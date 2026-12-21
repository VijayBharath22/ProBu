import { documentLimits } from "@probu/contracts";
import { isIP } from "node:net";
import { z } from "zod";

type Environment = NodeJS.ProcessEnv;

const integer = (min: number, max: number) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(min).max(max));

function read<T>(
  schema: z.ZodType<T>,
  name: string,
  value: string | undefined,
): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(`Invalid or missing ${name}. See apps/api/.env.example.`);
  }
  return result.data;
}

const databaseUrl = z.string().transform((value, ctx) => {
  try {
    const url = new URL(value);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const sslMode = url.searchParams.get("sslmode");
    const weakTls =
      sslMode !== null && !["verify-full", "require"].includes(sslMode);
    const supportedOptions = ["sslmode", "channel_binding", "sslrootcert"];

    if (
      !/^postgres(?:ql)?:\/\//.test(value) ||
      !url.hostname ||
      url.pathname.length < 2 ||
      url.hash ||
      /[\s\\]/.test(value) ||
      [...url.searchParams.keys()].some(
        (key) =>
          !supportedOptions.includes(key) ||
          url.searchParams.getAll(key).length > 1,
      ) ||
      (weakTls && !(loopback && sslMode === "disable")) ||
      (url.searchParams.has("channel_binding") &&
        !["require", "prefer", "disable"].includes(
          url.searchParams.get("channel_binding") ?? "",
        ))
    ) {
      throw new Error();
    }

    for (const part of [
      url.username,
      url.password,
      url.hostname,
      url.pathname,
      url.search,
    ]) {
      if (decodeURIComponent(part).includes("\0")) throw new Error();
    }

    // Upgrade provider URLs using sslmode=require to explicit hostname verification.
    url.searchParams.set(
      "sslmode",
      sslMode === "disable" || (loopback && sslMode === null)
        ? "disable"
        : "verify-full",
    );
    return url;
  } catch {
    ctx.addIssue({
      code: "custom",
      message: "Invalid PostgreSQL connection URL",
    });
    return z.NEVER;
  }
});

function readDatabaseUrl(
  env: Environment,
  name: "DATABASE_URL" | "DATABASE_URL_DIRECT",
) {
  const url = read(databaseUrl, name, env[name]);
  if (
    url.searchParams.get("sslmode") === "verify-full" &&
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw new Error(
      "Database TLS requires certificate validation. Remove NODE_TLS_REJECT_UNAUTHORIZED=0.",
    );
  }
  return url;
}

export function readDirectDatabaseUrl(env: Environment): URL {
  const url = readDatabaseUrl(env, "DATABASE_URL_DIRECT");
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    hostname.endsWith(".neon.tech") &&
    hostname.split(".")[0]?.endsWith("-pooler")
  ) {
    throw new Error("DATABASE_URL_DIRECT must use the Neon direct endpoint.");
  }
  return url;
}

export function readPoolSettings(env: Environment) {
  const milliseconds = integer(1, 120_000);
  return {
    max: read(integer(1, 50), "DB_POOL_MAX", env.DB_POOL_MAX ?? "5"),
    connectionTimeoutMillis: read(
      milliseconds,
      "DB_CONNECT_TIMEOUT_MS",
      env.DB_CONNECT_TIMEOUT_MS ?? "5000",
    ),
    idleTimeoutMillis: read(
      milliseconds,
      "DB_IDLE_TIMEOUT_MS",
      env.DB_IDLE_TIMEOUT_MS ?? "30000",
    ),
    query_timeout: read(
      milliseconds,
      "DB_QUERY_TIMEOUT_MS",
      env.DB_QUERY_TIMEOUT_MS ?? "3000",
    ),
  };
}

export function readCollaborationEnv(env: Environment) {
  const debounce = read(
    integer(100, 10_000),
    "COLLAB_DEBOUNCE_MS",
    env.COLLAB_DEBOUNCE_MS ?? "2000",
  );
  const maxDebounce = read(
    integer(debounce, 30_000),
    "COLLAB_MAX_DEBOUNCE_MS",
    env.COLLAB_MAX_DEBOUNCE_MS ?? "10000",
  );
  return {
    enabled:
      read(
        z.enum(["true", "false"]),
        "COLLAB_ENABLED",
        env.COLLAB_ENABLED ?? "true",
      ) === "true",
    debounce,
    maxDebounce,
    maxDocumentBytes: read(
      integer(65_536, documentLimits.snapshotBytes),
      "COLLAB_MAX_DOCUMENT_BYTES",
      env.COLLAB_MAX_DOCUMENT_BYTES ?? String(documentLimits.snapshotBytes),
    ),
    maxConnections: read(
      integer(2, 100),
      "COLLAB_MAX_CONNECTIONS",
      env.COLLAB_MAX_CONNECTIONS ?? "100",
    ),
    shutdownGrace: read(
      integer(1000, 30_000),
      "COLLAB_SHUTDOWN_GRACE_MS",
      env.COLLAB_SHUTDOWN_GRACE_MS ?? "8000",
    ),
    revocationInterval: 15_000,
  };
}

export function readApiEnv(env: Environment) {
  return {
    port: read(integer(1, 65535), "PORT", env.PORT ?? "3000"),
    databaseUrl:
      env.DATABASE_URL === undefined
        ? undefined
        : readDatabaseUrl(env, "DATABASE_URL"),
    pool: readPoolSettings(env),
    trustedProxy:
      env.AUTH_TRUSTED_PROXY === undefined
        ? undefined
        : read(
            z.string().refine((value) => isIP(value) !== 0),
            "AUTH_TRUSTED_PROXY",
            env.AUTH_TRUSTED_PROXY,
          ),
  };
}

const httpOrigin = z.url().transform((value, ctx) => {
  const url = new URL(value);
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    url.origin !== value.replace(/\/$/, "")
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Expected a canonical HTTP origin.",
    });
    return z.NEVER;
  }
  return url.origin;
});

export function readWebOrigin(env: Environment) {
  if (env.PROBU_DEPLOYMENT_MODE === undefined) return;
  if (env.PROBU_DEPLOYMENT_MODE !== "split" || env.NODE_ENV !== "production")
    throw new Error("Split deployment requires production mode.");
  const web = read(httpOrigin, "PROBU_WEB_ORIGIN", env.PROBU_WEB_ORIGIN);
  const api = read(httpOrigin, "BETTER_AUTH_URL", env.BETTER_AUTH_URL);
  const webUrl = new URL(web);
  const apiUrl = new URL(api);
  if (
    webUrl.protocol !== "https:" ||
    apiUrl.protocol !== "https:" ||
    !apiUrl.hostname.endsWith("." + webUrl.hostname)
  ) {
    throw new Error(
      "Split deployment requires HTTPS and an API subdomain of the frontend.",
    );
  }
  return web;
}

export function readAuthEnv(env: Environment) {
  const production = env.NODE_ENV === "production";
  if (!env.BETTER_AUTH_URL && !env.BETTER_AUTH_SECRET && !production)
    return undefined;
  const origin = read(httpOrigin, "BETTER_AUTH_URL", env.BETTER_AUTH_URL);
  if (production && !origin.startsWith("https://")) {
    throw new Error("BETTER_AUTH_URL must use HTTPS in production.");
  }
  const secret = read(
    z.string().trim().min(32),
    "BETTER_AUTH_SECRET",
    env.BETTER_AUTH_SECRET,
  );

  const provider = (name: "GOOGLE" | "GITHUB") => {
    const clientId = env[`${name}_CLIENT_ID`]?.trim();
    const clientSecret = env[`${name}_CLIENT_SECRET`]?.trim();
    return clientId && clientSecret ? { clientId, clientSecret } : undefined;
  };

  let email:
    | { transport: "mailpit" | URL; from: string }
    | { transport: { apiKey: string }; from: string }
    | undefined;
  if (
    env.AUTH_EMAIL_MODE === "mailpit" &&
    !production &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)
  ) {
    email = { transport: "mailpit", from: "probu@example.test" };
  } else if (env.AUTH_EMAIL_MODE === "resend-api" && production) {
    email = {
      transport: {
        apiKey: read(
          z
            .string()
            .min(1)
            .regex(/^[!-~]+$/),
          "AUTH_RESEND_API_KEY",
          env.AUTH_RESEND_API_KEY,
        ),
      },
      from: read(z.email(), "AUTH_EMAIL_FROM", env.AUTH_EMAIL_FROM),
    };
  } else if (env.AUTH_EMAIL_MODE === "smtp" && production) {
    const smtp = read(
      z.url({ protocol: /^smtps?$/ }).refine((value) => {
        const url = new URL(value);
        try {
          decodeURIComponent(url.username);
          decodeURIComponent(url.password);
        } catch {
          return false;
        }
        return (
          Boolean(url.hostname && url.username && url.password) &&
          !url.search &&
          !url.hash &&
          (url.pathname === "" || url.pathname === "/")
        );
      }),
      "AUTH_SMTP_URL",
      env.AUTH_SMTP_URL,
    );
    email = {
      transport: new URL(smtp),
      from: read(z.email(), "AUTH_EMAIL_FROM", env.AUTH_EMAIL_FROM),
    };
  } else if (env.AUTH_EMAIL_MODE && env.AUTH_EMAIL_MODE !== "disabled") {
    throw new Error("Invalid AUTH_EMAIL_MODE for this environment.");
  }
  return {
    origin,
    secret,
    google: provider("GOOGLE"),
    github: provider("GITHUB"),
    email,
  };
}
