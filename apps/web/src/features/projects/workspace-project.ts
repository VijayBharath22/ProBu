import type { Project } from "@probu/contracts";
import type { WorkspaceProject } from "../workspace/workspace-model";

export const workspaceProject = (project: Project): WorkspaceProject => ({
  slug: project.id,
  name: project.name,
  description: project.description,
  appearance: { icon: project.icon, color: project.color },
});
