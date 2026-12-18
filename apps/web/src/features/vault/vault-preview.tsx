import { useState } from "react";
import { useOutletContext } from "react-router";
import type { ProjectWorkspaceData } from "../workspace/workspace-model";
import { createVaultFixture } from "./vault-fixtures";
import { VaultWorkspace } from "./vault-workspace";
export function VaultPreview() {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  return <FixtureVault key={project.slug} projectName={project.name} />;
}
function FixtureVault({ projectName }: { projectName: string }) {
  const [source] = useState(createVaultFixture);
  const [data, setData] = useState(source.read);
  return (
    <VaultWorkspace
      projectName={projectName}
      data={data}
      source={source}
      refreshData={() => setData(source.read())}
      fixture
    />
  );
}
