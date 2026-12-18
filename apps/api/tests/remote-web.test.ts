import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";

let directory: string;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "probu-remote-web-"));
  await mkdir(join(directory, "assets"));
  await Promise.all([
    writeFile(join(directory, "index.html"), "<main>Built app fixture</main>"),
    writeFile(join(directory, "assets", "app-test.js"), "export {};"),
    writeFile(join(directory, "assets", "app-test.js.map"), "{}"),
    writeFile(join(directory, ".env"), "TEST_FIXTURE=private"),
  ]);
});
afterAll(async () => {
  if (directory) await rm(directory, { recursive: true });
});

it("serves production navigation and assets while keeping private and unknown paths off the public origin", async () => {
  const api = request(
    createApp({
      remoteWebDirectory: directory,
      capabilities: {
        email: false,
        google: true,
        github: false,
        remoteGoogleOnly: true,
      },
    }),
  );
  for (const path of [
    "/",
    "/sign-in",
    "/sign-up",
    "/join",
    "/onboarding/manage",
    "/projects/project-id/chat/conversation-id/messages/message-id",
  ]) {
    const response = await api
      .get(path)
      .expect(200)
      .expect("Cache-Control", "no-store");
    expect(response.text).toContain("Built app fixture");
  }
  await api
    .get("/assets/app-test.js")
    .expect(200)
    .expect("X-Content-Type-Options", "nosniff");
  for (const path of [
    "/dev/workspace",
    "/api/unknown",
    "/api/auth/callback/github",
    "/health",
    "/ready",
    "/.env",
    "/assets/app-test.js.map",
    "/assets/%2e%2e%2f.env",
    "/apps/api/src/index.ts",
    "/index.html",
  ]) {
    const response = await api.get(path).expect(404);
    expect(response.text).not.toContain("Built app fixture");
    expect(response.text).not.toContain("TEST_FIXTURE");
  }
  await api.get("/api/auth-capabilities").expect(200, {
    email: false,
    google: true,
    github: false,
    remoteGoogleOnly: true,
  });
  await api.get("/api/projects").expect(401);
});

it("keeps liveness and readiness on normal local API runs", async () => {
  const api = request(createApp({}));
  await api.get("/health").expect(200, { status: "ok" });
  await api.get("/ready").expect(503, { status: "unavailable" });
  await api
    .get("/api/auth-capabilities")
    .expect(200, { email: false, google: false, github: false });
  await api.get("/sign-in").expect(404);
});
