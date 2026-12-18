import { fromNodeHeaders } from "better-auth/node";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  vaultCommand,
  vaultExport,
  vaultHistory,
  vaultImport,
  vaultPreview,
  vaultReveal,
  vaultSnapshot,
  vaultValue,
} from "@probu/contracts";
import type { createHumanAuth } from "../auth/service.js";
import { ProjectError } from "../projects/service.js";
import type { vaultService } from "./service.js";

function parse<T>(schema: z.ZodType<T>, data: unknown, status = 400): T {
  const result = schema.safeParse(data);
  if (!result.success)
    throw new ProjectError(
      status,
      status === 404 ? "NOT_FOUND" : "INVALID_VAULT_INPUT",
    );
  return result.data;
}
const exportRequest = vaultExport.extend({
  password: z.string().min(1).max(256).optional(),
});
export function vaultRoutes(
  service: ReturnType<typeof vaultService>,
  auth: ReturnType<typeof createHumanAuth>,
) {
  const router = express.Router({ mergeParams: true });
  const json = express.json({ limit: "1600kb" });
  const limit = (max: number) =>
    rateLimit({
      windowMs: 60_000,
      limit: max,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      keyGenerator: (_request, response) => response.locals.humanActor.id,
      message: { code: "RATE_LIMITED" },
    });
  const proofLimit = limit(12);
  const scope = (req: express.Request, res: express.Response) => ({
    projectId: parse(z.uuid(), req.params.projectId, 404),
    actor: res.locals.humanActor,
  });
  router.use(limit(180), (req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method) && !req.is("application/json"))
      throw new ProjectError(400, "INVALID_VAULT_INPUT");
    next();
  });
  router.get("/", async (req, res) =>
    res.json(vaultSnapshot.parse(await service.snapshot(scope(req, res)))),
  );
  router.get("/activity", async (req, res) => {
    const before = parse(z.iso.datetime().optional(), req.query.before);
    res.json(
      await service.activity(
        scope(req, res),
        before ? new Date(before) : undefined,
      ),
    );
  });
  router.get(
    "/environments/:envId/secrets/:secretId/versions",
    async (req, res) =>
      res.json(
        vaultHistory.parse(
          await service.history(
            scope(req, res),
            parse(z.uuid(), req.params.envId, 404),
            parse(z.uuid(), req.params.secretId, 404),
          ),
        ),
      ),
  );
  router.post("/changes", json, async (req, res) => {
    await service.change(scope(req, res), parse(vaultCommand, req.body));
    res.status(204).end();
  });
  router.post("/reveal", json, async (req, res) => {
    const { version, ...input } = parse(vaultReveal, req.body);
    const disclosure = vaultValue.parse(
      await service.reveal(scope(req, res), { ...input, number: version }),
    );
    res.type("application/json").end(JSON.stringify(disclosure));
  });
  router.post("/import/preview", json, async (req, res) =>
    res.json(
      vaultPreview.parse(
        await service.preview(scope(req, res), parse(vaultImport, req.body)),
      ),
    ),
  );
  router.post("/export", proofLimit, json, async (req, res) => {
    const { password, ...input } = parse(exportRequest, req.body);
    const currentScope = scope(req, res);
    let proof: Date | undefined;
    if (!input.examples && password !== undefined) {
      await service.snapshot(currentScope);
      try {
        await auth.api.verifyPassword({
          headers: fromNodeHeaders(req.headers),
          body: { password },
        });
        proof = new Date();
      } catch {
        throw new ProjectError(403, "VAULT_REAUTHENTICATION_FAILED");
      }
    }
    const text = await service.export(currentScope, input, proof);
    res.set(
      "Content-Disposition",
      `attachment; filename="${input.examples ? ".env.example" : ".env"}"`,
    );
    res.type("application/octet-stream").end(Buffer.from(text, "utf8"));
  });
  return router;
}
