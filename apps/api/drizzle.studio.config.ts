import { defineConfig } from "drizzle-kit";

import config from "./drizzle.config.js";
import { readDirectDatabaseUrl } from "./src/env.js";

export default defineConfig({
  ...config,
  dbCredentials: { url: readDirectDatabaseUrl(process.env).href },
});
