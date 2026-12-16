import type { WorkspaceData, WorkspaceSource } from "./workspace-model";

const fixtureWorkspace: WorkspaceData = {
  preview: true,
  projects: [
    {
      slug: "hackstellar",
      name: "HackStellar",
      description:
        "A mission telemetry dashboard for the student satellite lab.",
    },
    {
      slug: "fieldnotes",
      name: "Fieldnotes",
      description: "An offline field journal for campus biodiversity surveys.",
    },
  ],
  profile: { name: "Maya Raman", initials: "MR" },
};

export const loadFixtureWorkspace: WorkspaceSource = () => fixtureWorkspace;
