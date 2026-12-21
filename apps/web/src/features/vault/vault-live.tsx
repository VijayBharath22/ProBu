import { apiFetch } from "@/lib/api";
import { useContext, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  vaultHistory,
  vaultPreview,
  vaultSnapshot,
  vaultValue,
  type VaultCommand,
  type VaultSnapshot,
} from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
import { ProjectSocketContext } from "../realtime/use-project-realtime";
import { projectKey, sessionInvalid } from "../projects/api";
import { VaultRequestError } from "./vault-export";
import { VaultWorkspace } from "./vault-workspace";
import type { VaultData, VaultSource } from "./vault-model";

const messages: Record<string, string> = {
  VAULT_RECENT_SIGN_IN_REQUIRED: "Confirm your sign-in to download plaintext.",
  VAULT_REAUTHENTICATION_FAILED: "Password could not be verified.",
  VAULT_CHANGED:
    "Someone changed this entry. Close and reopen the dialog to review the latest version.",
  VAULT_PREVIEW_EXPIRED:
    "The preview expired or the environment changed. Go back and preview the import again.",
  VAULT_NAME_IN_USE: "That name is already in use.",
  VAULT_LAST_ENVIRONMENT: "Keep at least one environment.",
  VAULT_LIMIT: "This environment or project reached its Vault limit.",
  VAULT_VALUE_UNSUPPORTED:
    "This value cannot be exported losslessly as dotenv.",
  INVALID_VAULT_IMPORT: "Check the dotenv assignments and try again.",
  INVALID_VAULT_INPUT: "Check the entered values and try again.",
};

const date = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
function metadata(data: VaultSnapshot): VaultData {
  const tones = ["blue", "peach", "yellow", "mint"] as const;
  return {
    environments: data.environments.map((row, index) => ({
      ...row,
      tone: tones[index % tones.length]!,
    })),
    variables: data.variables.map((row) => ({
      ...row,
      versions: [
        {
          ...row.latest,
          date: date.format(new Date(row.latest.at)),
          action:
            row.latest.number === 1
              ? "Added the variable"
              : "Updated the value",
        },
      ],
    })),
  };
}

export default function LiveVault({
  projectId,
  projectName,
  viewerId,
}: {
  projectId: string;
  projectName: string;
  viewerId: string;
}) {
  const socket = useContext(ProjectSocketContext);
  const query = useQueryClient();
  const key = useMemo(
    () => [...projectKey(projectId), "related", "vault", viewerId] as const,
    [projectId, viewerId],
  );
  const transport = useMemo(() => {
    const base =
      `/api/projects/${encodeURIComponent(projectId)}/vault` as const;
    return async (
      path: string,
      options: { body?: unknown; signal?: AbortSignal } = {},
    ) => {
      const response = await apiFetch(`${base}${path}`, {
        cache: "no-store",
        signal: options.signal,
        ...(options.body !== undefined
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(options.body),
            }
          : {}),
      });
      if (!response.ok) {
        if (response.status === 401)
          window.dispatchEvent(new Event(sessionInvalid));
        if (response.status === 401 || response.status === 404)
          void query.invalidateQueries({ queryKey: key });
        const body: { code?: string } = await response.json().catch(() => ({}));
        throw new VaultRequestError(
          body.code ?? "",
          messages[body.code ?? ""] ??
            "The Vault request could not be completed.",
          response.status,
        );
      }
      return response;
    };
  }, [projectId, query, key]);
  const state = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      metadata(
        vaultSnapshot.parse(await (await transport("", { signal })).json()),
      ),
    retry: false,
    refetchOnWindowFocus: "always",
    refetchInterval: 15_000,
  });
  useEffect(() => {
    if (!socket) return;
    const changed = () => {
      void query.invalidateQueries({ queryKey: key });
    };
    const subscribed = (event: Event) => {
      if ((event as CustomEvent).detail !== socket) return;
      socket.emit("vault:watch", true);
      changed();
    };
    const lost = () => {
      void query.resetQueries({ queryKey: key });
    };
    socket.on("vault:changed", changed);
    socket.on("project:access-lost", lost);
    window.addEventListener("probu:project-subscribed", subscribed);
    if (socket.connected) socket.emit("vault:watch", true);
    return () => {
      socket.emit("vault:watch", false);
      socket.off("vault:changed", changed);
      socket.off("project:access-lost", lost);
      window.removeEventListener("probu:project-subscribed", subscribed);
    };
  }, [socket, query, key]);

  const source = useMemo<VaultSource>(() => {
    async function change(command: VaultCommand) {
      try {
        await transport("/changes", { body: command });
      } finally {
        void query.invalidateQueries({ queryKey: key });
      }
    }
    const vars = () => query.getQueryData<VaultData>(key)?.variables ?? [];
    function environmentFor(id: string) {
      const item = vars().find((row) => row.id === id);
      if (!item) throw new Error("This variable is unavailable.");
      return item.environmentId;
    }
    const operation = () => ({ operationId: crypto.randomUUID() });
    return {
      async reveal(id, version, signal) {
        return vaultValue.parse(
          await (
            await transport("/reveal", {
              body: {
                environmentId: environmentFor(id),
                secretId: id,
                version,
              },
              signal,
            })
          ).json(),
        ).value;
      },
      async history(variable, signal) {
        const result = await transport(
          `/environments/${variable.environmentId}/secrets/${variable.id}/versions`,
          { signal },
        );
        return vaultHistory.parse(await result.json()).map((row) => ({
          ...row,
          date: date.format(new Date(row.at)),
          action: row.number === 1 ? "Added the variable" : "Updated the value",
        }));
      },
      saveEnvironment(id, name, revision) {
        return id
          ? change({
              kind: "renameEnvironment",
              environmentId: id,
              name,
              revision: revision!,
              ...operation(),
            })
          : change({ kind: "createEnvironment", name, ...operation() });
      },
      deleteEnvironment(environmentId, revision, confirmation) {
        return change({
          kind: "deleteEnvironment",
          environmentId,
          revision: revision!,
          confirmation: confirmation!,
          ...operation(),
        });
      },
      saveVariable({ id, environmentId, name, value, revision }) {
        return id
          ? change({
              kind: "updateVariable",
              environmentId,
              secretId: id,
              name,
              value,
              revision: revision!,
              ...operation(),
            })
          : change({
              kind: "createVariable",
              environmentId,
              name,
              value: value ?? "",
              ...operation(),
            });
      },
      deleteVariable(id, revision) {
        return change({
          kind: "deleteVariable",
          environmentId: environmentFor(id),
          secretId: id,
          revision: revision!,
          confirmed: true,
          ...operation(),
        });
      },
      async previewImport(environmentId, text) {
        return vaultPreview.parse(
          await (
            await transport("/import/preview", {
              body: { environmentId, text },
            })
          ).json(),
        );
      },
      applyImport(environmentId, text, token, rows) {
        return change({
          kind: "applyImport",
          environmentId,
          text,
          token,
          lines: rows.map((row) => row.line),
          ...operation(),
        });
      },
      async export(environmentId, examples, password, signal) {
        return (
          await transport("/export", {
            body: { environmentId, examples, password },
            signal,
          })
        ).blob();
      },
    };
  }, [transport, query, key]);
  if (state.isError || !state.data)
    return (
      <Paper as="section" tilt={false} className="workspace-page" role="status">
        <h1>Vault</h1>
        <p>{state.isError ? "Vault is unavailable." : "Opening Vault…"}</p>
        {state.isError && (
          <Button
            onClick={() => {
              void state.refetch();
            }}
          >
            Try again
          </Button>
        )}
      </Paper>
    );
  return (
    <VaultWorkspace
      projectName={projectName}
      data={state.data}
      source={source}
      refreshData={() => {
        void state.refetch();
      }}
    />
  );
}
