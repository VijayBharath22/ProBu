import { readMigrationFiles } from "drizzle-orm/migrator";
import { sql } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import type { createDatabase } from "./client.js";

export async function verifyReleaseSchema(
  database: ReturnType<typeof createDatabase>,
) {
  const migrations = readMigrationFiles({
    migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  });
  const applied = await database.db.execute<{ hash: string }>(
    sql`select hash from drizzle.__drizzle_migrations order by created_at`,
  );
  if (
    applied.rows.length !== migrations.length ||
    migrations.some(
      (migration, index) => migration.hash !== applied.rows[index]?.hash,
    )
  ) {
    throw new Error("Database migration history does not match this release.");
  }
}
