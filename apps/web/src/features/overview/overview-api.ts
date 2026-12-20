import { projectOverviewSchema } from "@probu/contracts";
import { projectClient, projectKey } from "../projects/api";

export const overviewKey = (project: string) =>
  [...projectKey(project), "related", "overview"] as const;

export const overviewApi = {
  async read(project: string, signal: AbortSignal) {
    return projectOverviewSchema.parse(
      (
        await projectClient.get(
          `/projects/${encodeURIComponent(project)}/overview`,
          { signal },
        )
      ).data,
    );
  },
};
