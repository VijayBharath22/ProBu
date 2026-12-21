import { parseApiOrigin } from "./src/lib/api-origin";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createLogger, defineConfig, loadEnv, type Plugin } from "vite";

function readApiDevEnv() {
  const envFile = new URL("../api/.env", import.meta.url);
  return existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
}

function canonicalAuthOrigin(value: string | undefined): Plugin {
  const origin = URL.parse(value ?? "");
  return {
    name: "probu-local-auth-origin",
    configureServer(server) {
      if (origin?.protocol !== "http:") return;
      const aliases = new Map([
        ["localhost", "127.0.0.1"],
        ["127.0.0.1", "localhost"],
      ]);
      const alias = aliases.get(origin.hostname);
      if (!alias) return;
      const aliasHost = origin.port ? `${alias}:${origin.port}` : alias;
      server.middlewares.use((request, response, next) => {
        if (request.method !== "GET" || request.headers.host !== aliasHost)
          return next();
        const target = URL.parse(request.url ?? "", origin.origin);
        if (
          target?.origin !== origin.origin ||
          !["/", "/sign-in", "/sign-up", "/account/settings"].includes(
            target.pathname,
          )
        )
          return next();
        response.writeHead(302, {
          Location: target.href,
          "Cache-Control": "no-store",
        });
        response.end();
      });
    },
  };
}

const logger = createLogger();
const logError = logger.error.bind(logger);
logger.error = (message, options) => {
  // Vite includes the full request URL when a proxy connection fails.
  if (message.includes("http proxy error:")) {
    logError("The development API proxy could not reach the API.", {
      timestamp: true,
    });
    return;
  }
  logError(message, options);
};

export default defineConfig(({ command, isPreview, mode }) => {
  const { VITE_API_ORIGIN } = loadEnv(
    mode,
    fileURLToPath(new URL(".", import.meta.url)),
  );
  if (VITE_API_ORIGIN !== undefined) parseApiOrigin(VITE_API_ORIGIN);
  if (
    command === "build" &&
    process.env.PROBU_BUILD_PROFILE === "split" &&
    VITE_API_ORIGIN !== "https://api.probu.dev"
  ) {
    throw new Error(
      "The Netlify build requires VITE_API_ORIGIN=https://api.probu.dev.",
    );
  }
  const apiEnv = command === "serve" && !isPreview ? readApiDevEnv() : {};
  const apiPort = Number(process.env.PORT ?? apiEnv.PORT ?? 3000);
  return {
    customLogger: logger,
    plugins: [
      react(),
      tailwindcss(),
      canonicalAuthOrigin(
        process.env.BETTER_AUTH_URL ?? apiEnv.BETTER_AUTH_URL,
      ),
    ],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy:
        command === "serve" && !isPreview
          ? {
              "^/(?:health|ready)(?:\\?|$)": `http://127.0.0.1:${apiPort}`,
              "/api/collab": {
                target: `http://127.0.0.1:${apiPort}`,
                ws: true,
              },
              "/api/realtime": {
                target: `http://127.0.0.1:${apiPort}`,
                ws: true,
              },
              "/api": `http://127.0.0.1:${apiPort}`,
            }
          : undefined,
    },
  };
});
