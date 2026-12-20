import { projectIdSchema, projectOverviewSchema } from "@probu/contracts";
import express, { type Request, type Response } from "express";
import { ProjectError, type HumanActor } from "../projects/service.js";
import type { overviewService } from "./service.js";

export function overviewRoutes(service: ReturnType<typeof overviewService>) {
  const router = express.Router({ mergeParams: true });
  router.get("/", async (request: Request, response: Response) => {
    const id = projectIdSchema.safeParse(request.params.projectId);
    if (!id.success) throw new ProjectError(404, "PROJECT_NOT_FOUND");
    response.set("Cache-Control", "private, no-store");
    response.json(
      projectOverviewSchema.parse(
        await service.read(response.locals.humanActor as HumanActor, id.data),
      ),
    );
  });
  return router;
}
