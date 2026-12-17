import { betterAuth } from "better-auth";

// The CLI selects the Drizzle PostgreSQL generator via command-line options.
export const auth = betterAuth({
  baseURL: "http://localhost:5173",
  secret: "schema-generation-only-never-used-for-sessions",
  telemetry: { enabled: false },
});
