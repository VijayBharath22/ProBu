import type {
  agentClientSchema,
  agentPresetSchema,
  agentStatusSchema,
  registerAgentSchema,
} from "@probu/contracts";
import type { z } from "zod";

export type ClientKind = z.infer<typeof agentClientSchema>;
export type AgentPreset = z.infer<typeof agentPresetSchema>;
export type AgentSummary = {
  id: string;
  name: string;
  client: ClientKind;
  preset: AgentPreset;
  status: z.infer<typeof agentStatusSchema>;
  registrarName: string;
  isRegistrar: boolean;
  activeClaims: number;
  credentialState: "ready" | "expiring" | "expired" | "revoked";
  lastUsed: string | null;
  lastClientName?: string;
  expiresAt?: string;
};
export type AgentRows =
  { state: "loading" | "error" } | { state: "ready"; agents: AgentSummary[] };
export type Connection = {
  client: ClientKind;
  token: string;
  url: string;
  agentId?: string;
  publicId?: string;
};
export type RegisterAgent = (
  input: z.infer<typeof registerAgentSchema>,
) => Promise<Connection>;

export const clientLabels: Record<ClientKind, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  cursor: "Cursor",
};

export const presetLabels: Record<AgentPreset, string> = {
  contributor: "Contributor",
  reader: "Reader",
};

export { connectionConfig } from "@probu/contracts";
