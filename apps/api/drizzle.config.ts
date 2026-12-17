import { defineConfig } from "drizzle-kit";

export const migrationsFolder = "./drizzle";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: migrationsFolder,
});
