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

export function readApiEnv(env: Environment) {
  return {
    port: read(integer(1, 65535), "PORT", env.PORT ?? "3000"),
    databaseUrl:
      env.DATABASE_URL === undefined
        ? undefined
        : readDatabaseUrl(env, "DATABASE_URL"),
    pool: readPoolSettings(env),
  };
}
