import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function getApiPort() {
  const envFile = new URL("../api/.env", import.meta.url);
  const filePort = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8")).PORT
    : undefined;
  return Number(process.env.PORT ?? filePort ?? 3000);
}

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy:
      command === "serve" && !isPreview
        ? { "^/health(?:\\?|$)": `http://127.0.0.1:${getApiPort()}` }
        : undefined,
  },
}));
