import { useState } from "react";
import { useSearchParams } from "react-router";
import { Paper } from "@/components/ui/paper";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentDirectory } from "./agent-components";
import { agentFixtures, previewRegisterAgent } from "./agent-fixtures";
import type { AgentRows } from "./agent-model";

export function AgentPreview() {
  const [search] = useSearchParams();
  const [agents, setAgents] = useState(agentFixtures);
  const [recovered, setRecovered] = useState(false);
  const state = recovered ? null : search.get("state");
  const data: AgentRows =
    state === "loading" || state === "error"
      ? { state }
      : { state: "ready", agents: state === "empty" ? [] : agents };
  return (
    <Paper
      as="section"
      edge="cut"
      tilt={false}
      className="workspace-page agents-page"
    >
      <h1>Members</h1>
      <Tabs defaultValue="agents">
        <TabsList aria-label="Project members" variant="line">
          <TabsTrigger value="people">People</TabsTrigger>
          <TabsTrigger value="agents">AI Agents</TabsTrigger>
        </TabsList>
        <TabsContent value="people">
          <ul className="project-list">
            <li>
              <strong>Maya Raman</strong>
              <span>Joined 12 Nov 2026</span>
            </li>
            <li>
              <strong>Theo Kim</strong>
              <span>Joined 15 Nov 2026</span>
            </li>
          </ul>
        </TabsContent>
        <TabsContent value="agents">
          <AgentDirectory
            data={data}
            retry={() => setRecovered(true)}
            register={async (input) => {
              setAgents((previous) => [
                {
                  id: crypto.randomUUID(),
                  name: input.name,
                  client: input.client,
                  preset: input.preset,
                  status: "active",
                  registrarName: "Maya Raman",
                  isRegistrar: true,
                  activeClaims: 0,
                  credentialState: "ready",
                  lastUsed: null,
                },
                ...previous,
              ]);
              return previewRegisterAgent(input);
            }}
            change={async (id, input) => {
              setAgents((previous) =>
                previous.map((agent) => {
                  if (agent.id !== id) return agent;
                  switch (input.action) {
                    case "rename":
                      return { ...agent, name: input.name };
                    case "preset":
                      return {
                        ...agent,
                        preset: input.preset,
                        activeClaims:
                          input.preset === "reader" ? 0 : agent.activeClaims,
                      };
                    case "disable":
                      return { ...agent, status: "disabled", activeClaims: 0 };
                    case "enable":
                      return { ...agent, status: "active" };
                    case "revoke":
                      return { ...agent, status: "revoked", activeClaims: 0 };
                    case "revoke-credential":
                    case "revoke-credentials":
                      return {
                        ...agent,
                        credentialState: "revoked",
                        activeClaims: 0,
                      };
                    case "rotate":
                      return {
                        ...agent,
                        credentialState: "ready",
                        lastUsed: null,
                      };
                  }
                }),
              );
              const agent = agents.find((candidate) => candidate.id === id);
              if (input.action === "rotate" && agent)
                return previewRegisterAgent({
                  name: agent.name,
                  client: agent.client,
                  preset: agent.preset,
                  expiresInDays: input.expiresInDays ?? 90,
                });
              return undefined;
            }}
          />
        </TabsContent>
      </Tabs>
    </Paper>
  );
}
