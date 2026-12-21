import { statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

export const remotePort = 43114;
const page =
  /^\/(?:sign-in\/?|sign-up\/?|join\/?|onboarding(?:\/manage)?\/?|account\/settings\/?|projects(?:\/[a-z0-9_-]+)*\/?)?$/i;

export function remoteWebDirectory() {
  const directory = fileURLToPath(new URL("../../web/dist/", import.meta.url));
  if (
    !statSync(resolve(directory, "index.html"), {
      throwIfNoEntry: false,
    })?.isFile()
  )
    throw new Error(
      "Build the web app with pnpm build before starting hosted mode.",
    );
  return directory;
}

export function remoteWeb(directory: string) {
  const router = express.Router();
  router.use((_request, response, next) => {
    response.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });
    next();
  });

  for (const [path, type] of [
    ["/notifications-worker.js", "application/javascript"],
    ["/manifest.webmanifest", "application/manifest+json"],
  ]) {
    router.get(path!, (_request, response) => {
      response.set({ "Cache-Control": "no-store", "Content-Type": type! });
      response.sendFile(resolve(directory, path!.slice(1)));
    });
  }
  router.get(/^\/notifications\/open\/[a-f0-9-]{36}$/, (_request, response) => {
    response.set("Cache-Control", "no-store");
    response.sendFile(resolve(directory, "index.html"));
  });
  for (const size of [192, 512]) {
    router.get("/pwa-" + size + ".png", (_request, response) => {
      response.set("Cache-Control", "no-cache");
      response.sendFile(resolve(directory, "pwa-" + size + ".png"));
    });
  }
  // Serve static files only from the build's two public asset directories.
  router.use(/^\/(?:assets|licenses)(?=\/)/, (request, response, next) => {
    if (
      !["GET", "HEAD"].includes(request.method) ||
      !/^\/[a-zA-Z0-9_-]+\.(?:js|css|woff2?|png|jpe?g|webp|avif|ico|svg|txt)$/.test(
        request.path,
      )
    ) {
      response.sendStatus(404);
      return;
    }
    next();
  });
  for (const folder of ["assets", "licenses"]) {
    router.use(
      "/" + folder,
      express.static(resolve(directory, folder), {
        dotfiles: "deny",
        index: false,
        redirect: false,
        fallthrough: true,
        maxAge: folder === "assets" ? "1y" : 0,
        immutable: folder === "assets",
      }),
    );
  }

  router.get(page, (_request, response) => {
    response.set("Cache-Control", "no-store");
    response.sendFile(resolve(directory, "index.html"));
  });
  router.use((_request, response) => {
    response.sendStatus(404);
  });
  return router;
}
