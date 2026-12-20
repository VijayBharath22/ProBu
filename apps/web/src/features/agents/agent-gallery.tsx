import { Paper } from "@/components/ui/paper";
import { AgentDirectory, AgentEntry } from "./agent-components";
import { agentFixtures, previewRegisterAgent } from "./agent-fixtures";

export function AgentGallery() {
  return (
    <section id="ai-agents" className="gallery-grid" aria-label="AI Agents">
      <Paper tilt={false} className="gallery-sheet">
        <AgentDirectory
          data={{ state: "ready", agents: [] }}
          register={previewRegisterAgent}
        />
      </Paper>
      <Paper tilt={false} className="gallery-sheet">
        <h3 className="gallery-label">Agent states</h3>
        <ul className="agent-list">
          {agentFixtures.map((agent) => (
            <AgentEntry key={agent.id} agent={agent} />
          ))}
        </ul>
      </Paper>
    </section>
  );
}
