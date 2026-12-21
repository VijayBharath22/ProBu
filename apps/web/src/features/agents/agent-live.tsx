import { apiUrl } from "@/lib/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  agentListSchema,
  agentRegistrationSchema,
  agentChangeReceiptSchema,
} from "@probu/contracts";
import { projectClient, projectKey } from "../projects/api";
import { AgentDirectory } from "./agent-components";
import type {
  AgentRows,
  AgentSummary,
  Connection,
  RegisterAgent,
} from "./agent-model";

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function lastUsed(at: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return relative.format(-seconds, "seconds");
  if (seconds < 3600)
    return relative.format(-Math.floor(seconds / 60), "minutes");
  if (seconds < 86400)
    return relative.format(-Math.floor(seconds / 3600), "hours");
  return relative.format(-Math.floor(seconds / 86400), "days");
}

function toSummary(
  agent: ReturnType<typeof agentListSchema.parse>[number],
): AgentSummary {
  const current = Date.now();
  const credentials = agent.credentials.filter(
    (value) => value.revokedAt === null,
  );
  const usable = credentials.filter(
    (value) => Date.parse(value.expiresAt) > current,
  );
  const observation = [...(usable.length ? usable : agent.credentials)].sort(
    (a, b) => (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? ""),
  )[0];
  const expiresAt = usable.reduce(
    (latest, value) => Math.max(latest, Date.parse(value.expiresAt)),
    0,
  );
  const credentialState = !credentials.length
    ? "revoked"
    : !usable.length
      ? "expired"
      : expiresAt - current <= 14 * 86400_000
        ? "expiring"
        : "ready";
  return {
    ...agent,
    credentialState,
    lastUsed: observation?.lastUsedAt ? lastUsed(observation.lastUsedAt) : null,
    lastClientName: observation?.lastClientName ?? undefined,
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
  };
}

export function LiveAgents({ projectId }: { projectId: string }) {
  const query = useQueryClient();
  const key = [...projectKey(projectId), "related", "agents"];
  const path = `/projects/${encodeURIComponent(projectId)}/agents`;
  const listing = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      agentListSchema.parse((await projectClient.get(path, { signal })).data),
    refetchInterval: 4000,
  });
  const endpoint = new URL(apiUrl("/api/mcp"), window.location.origin).href;
  const data: AgentRows = listing.isPending
    ? { state: "loading" }
    : listing.isError
      ? { state: "error" }
      : { state: "ready", agents: listing.data.map(toSummary) };
  const register: RegisterAgent = async (input) => {
    const { id, credential } = agentRegistrationSchema.parse(
      (await projectClient.post(path, input)).data,
    );
    void query.invalidateQueries({ queryKey: key });
    return {
      client: input.client,
      token: credential.token,
      url: endpoint,
      agentId: id,
      publicId: credential.publicId,
    };
  };
  function observation({
    agentId,
    publicId,
  }: Pick<Connection, "agentId" | "publicId">) {
    const agent = listing.data?.find(({ id }) => id === agentId);
    const credential = agent?.credentials.find(
      ({ publicId: id }) => id === publicId,
    );
    if (
      agent?.status !== "active" ||
      !credential?.lastUsedAt ||
      credential.revokedAt ||
      Date.parse(credential.expiresAt) <= Date.now()
    )
      return undefined;
    return [
      credential.lastClientName,
      `last used ${lastUsed(credential.lastUsedAt)}`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return (
    <AgentDirectory
      data={data}
      register={register}
      observe={observation}
      retry={() => void listing.refetch()}
      change={async (id, input) => {
        const receipt = agentChangeReceiptSchema.parse(
          (await projectClient.patch(`${path}/${id}`, input)).data,
        );
        void query.invalidateQueries({ queryKey: key });
        const agent = listing.data?.find((candidate) => candidate.id === id);
        if ("credential" in receipt && agent)
          return {
            client: agent.client,
            token: receipt.credential.token,
            url: endpoint,
            agentId: id,
            publicId: receipt.credential.publicId,
          };
        return undefined;
      }}
    />
  );
}
