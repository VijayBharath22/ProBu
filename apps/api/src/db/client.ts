import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";

import * as schema from "./schema/index.js";

export function createDatabase(url: URL, options: PoolConfig) {
  const pool = new Pool({
    ...options,
    connectionString: url.href,
    enableChannelBinding: url.searchParams.get("channel_binding") !== "disable",
  });
  pool.on("error", () =>
    console.error("An idle database connection closed unexpectedly."),
  );

  const db = drizzle({ client: pool, schema });
  let probe: Promise<boolean> | undefined;

  return {
    db,
    isReady() {
      probe ??= db
        .execute(sql`select 1`)
        .then(
          () => true,
          () => false,
        )
        .finally(() => {
          probe = undefined;
        });
      return probe;
    },
    close: () => pool.end(),
  };
}
