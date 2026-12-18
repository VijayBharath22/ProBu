import type { ProjectDetails } from "@probu/contracts";
import type { IconName } from "@/components/ui/icon";

export const workspaceModules = [
  { slug: "overview", label: "Overview", icon: "house" },
  { slug: "chat", label: "Chat", icon: "message-square" },
  { slug: "tasks", label: "Tasks", icon: "circle-check" },
  { slug: "canvas", label: "Canvas", icon: "git-branch" },
  { slug: "documents", label: "Documents", icon: "file-text" },
  { slug: "intelligence", label: "Intelligence", icon: "sparkles" },
  { slug: "vault", label: "Vault", icon: "lock" },
  { slug: "resources", label: "Resources", icon: "folder" },
  { slug: "members", label: "Members", icon: "users" },
  { slug: "settings", label: "Settings", icon: "settings" },
] as const satisfies readonly { slug: string; label: string; icon: IconName }[];

export type WorkspaceModule = (typeof workspaceModules)[number];

export type WorkspaceProject = {
  slug: string;
  name: string;
  description: string;
  appearance?: Pick<ProjectDetails, "icon" | "color">;
};

export type WorkspaceProfile = {
  name: string;
  initials: string;
};

export type WorkspaceData = {
  projects: readonly WorkspaceProject[];
  profile: WorkspaceProfile;
  preview?: boolean;
};

export type ProjectWorkspaceData = WorkspaceData & {
  project: WorkspaceProject;
};

export type WorkspaceSource = (
  request: Request,
) => WorkspaceData | Promise<WorkspaceData>;

export function projectPath(
  project: WorkspaceProject,
  module: WorkspaceModule["slug"] | "account" = "overview",
) {
  const base = project.appearance ? "/projects" : "/dev/workspace/projects";
  return `${base}/${encodeURIComponent(project.slug)}/${module}`;
}
