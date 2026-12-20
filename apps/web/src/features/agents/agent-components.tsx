import { AgentBadge } from "./agent-badge";
import { startTransition, useState, type FormEvent } from "react";
import { registerAgentSchema, type changeAgentSchema } from "@probu/contracts";
import type { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  clientLabels,
  connectionConfig,
  presetLabels,
  type AgentRows,
  type AgentSummary,
  type ClientKind,
  type Connection,
  type RegisterAgent,
} from "./agent-model";
import "./agents.css";

type ChangeAgent = (
  id: string,
  input: z.input<typeof changeAgentSchema>,
) => Promise<Connection | void>;
const clientKeys = Object.keys(clientLabels) as ClientKind[];
const setupFiles: Record<ClientKind, string> = {
  "claude-code": ".mcp.json",
  codex: "~/.codex/config.toml",
  antigravity: "~/.gemini/config/mcp_config.json",
  cursor: ".cursor/mcp.json",
};

export function AgentEntry({
  agent,
  change,
}: {
  agent: AgentSummary;
  change?: ChangeAgent;
}) {
  const status =
    agent.status === "revoked"
      ? "Revoked"
      : agent.status === "disabled"
        ? "Disabled"
        : agent.credentialState === "expired"
          ? "Expired"
          : agent.credentialState === "revoked"
            ? "Credentials revoked"
            : agent.credentialState === "expiring"
              ? "Expires soon"
              : agent.lastUsed
                ? "Connected"
                : "Awaiting connection";
  return (
    <li className="agent-row">
      <div className="agent-client-icon" aria-hidden="true">
        <Icon name={"terminal"} />
      </div>
      <div className="agent-identity">
        <div className="agent-name">
          <strong>{agent.name}</strong>
          <AgentBadge />
        </div>
        <span>
          {clientLabels[agent.client]} · {presetLabels[agent.preset]}
        </span>
      </div>
      <div className="agent-connection">
        <Badge
          tone={
            status === "Connected"
              ? "mint"
              : status === "Expires soon"
                ? "yellow"
                : status === "Expired"
                  ? "peach"
                  : "neutral"
          }
        >
          {status}
        </Badge>
        {agent.lastUsed && <span>Last used {agent.lastUsed}</span>}
      </div>
      <div className="agent-registrar">
        <strong>{agent.registrarName}</strong>
        <span>{agent.isRegistrar ? "Registered by you" : "Registrar"}</span>
      </div>
      <div className="agent-row-end">
        <span>
          {agent.activeClaims} {agent.activeClaims === 1 ? "claim" : "claims"}
        </span>
        {change && agent.status !== "revoked" && (
          <AgentSettings agent={agent} change={change} />
        )}
      </div>
    </li>
  );
}

function AgentSettings({
  agent,
  change,
}: {
  agent: AgentSummary;
  change: ChangeAgent;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<
    "revoke-credentials" | "revoke" | "rotate" | null
  >(null);
  const [issued, setIssued] = useState<Connection | null>(null);
  const [grace, setGrace] = useState(false);
  function onOpenChange(value: boolean) {
    setOpen(value);
    if (!value) {
      setConfirm(null);
      setIssued(null);
      setGrace(false);
      setMessage("");
    }
  }
  async function apply(input: z.input<typeof changeAgentSchema>) {
    setPending(true);
    setMessage("");
    try {
      const result = await change(agent.id, input);
      if (result) {
        setIssued(result);
        setConfirm(null);
      } else onOpenChange(false);
    } catch {
      setMessage("Could not update this agent. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Manage ${agent.name}`}>
          Manage
        </Button>
      </DialogTrigger>
      <DialogContent className="agent-dialog">
        <DialogTitle>{agent.name}</DialogTitle>
        <DialogDescription>
          Manage this agent’s access to the project.
        </DialogDescription>
        {issued ? (
          <div className="agent-form">
            <p>The new credential is shown once.</p>
            <label htmlFor="rotated-agent-token">Credential</label>
            <Input id="rotated-agent-token" value={issued.token} readOnly />
            <div className="agent-dialog-actions">
              <ClipboardButton text={issued.token}>Copy token</ClipboardButton>
              <DialogClose asChild>
                <Button>Done</Button>
              </DialogClose>
            </div>
          </div>
        ) : confirm ? (
          <div className="agent-form">
            <p>
              {confirm === "rotate"
                ? "Create a new credential. By default, previous credentials are revoked immediately."
                : confirm === "revoke"
                  ? "Permanently revoke this agent and release its task claims. Its activity stays in the project."
                  : "Revoke every credential for this agent and release its task claims."}
            </p>
            {confirm === "rotate" && (
              <label className="agent-inline">
                <input
                  type="checkbox"
                  checked={grace}
                  onChange={(event) => setGrace(event.target.checked)}
                />{" "}
                Allow up to one hour of overlap
              </label>
            )}
            <div className="agent-dialog-actions">
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => setConfirm(null)}
              >
                Back
              </Button>
              <Button
                variant={confirm === "rotate" ? "ai" : "destructive"}
                disabled={pending}
                onClick={() =>
                  void apply(
                    confirm === "rotate"
                      ? { action: "rotate", expiresInDays: 90, grace }
                      : { action: confirm },
                  )
                }
              >
                {confirm === "rotate"
                  ? "Rotate credential"
                  : "Confirm revocation"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {(agent.expiresAt || agent.lastClientName) && (
              <div className="agent-muted">
                {agent.expiresAt && (
                  <p>
                    Access expires{" "}
                    <time dateTime={agent.expiresAt}>
                      {new Date(agent.expiresAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}
                    </time>
                  </p>
                )}
                {agent.lastClientName && (
                  <p>Last client · {agent.lastClientName}</p>
                )}
              </div>
            )}
            {agent.isRegistrar && (
              <form
                className="agent-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const name = String(
                    new FormData(event.currentTarget).get("name") ?? "",
                  ).trim();
                  if (name) void apply({ action: "rename", name });
                }}
              >
                <label htmlFor="rename-agent">Agent name</label>
                <div className="agent-inline">
                  <Input
                    id="rename-agent"
                    name="name"
                    defaultValue={agent.name}
                    maxLength={80}
                    required
                  />
                  <Button type="submit" variant="outline" disabled={pending}>
                    Rename
                  </Button>
                </div>
              </form>
            )}
            {!agent.isRegistrar && (
              <p className="agent-muted">
                The registrar can rename, enable, rotate credentials or change
                this agent to Contributor.
              </p>
            )}
            <div className="agent-settings-list">
              {agent.preset === "contributor" && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    void apply({ action: "preset", preset: "reader" })
                  }
                >
                  Change to Reader
                </Button>
              )}
              {agent.preset === "reader" && agent.isRegistrar && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    void apply({ action: "preset", preset: "contributor" })
                  }
                >
                  Change to Contributor
                </Button>
              )}
              {agent.status === "disabled" && agent.isRegistrar && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => void apply({ action: "enable" })}
                >
                  Enable agent
                </Button>
              )}
              {agent.status === "active" && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => void apply({ action: "disable" })}
                >
                  Disable agent
                </Button>
              )}
              {agent.isRegistrar && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => setConfirm("rotate")}
                >
                  Rotate credential
                </Button>
              )}
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => setConfirm("revoke-credentials")}
              >
                Revoke all credentials
              </Button>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() => setConfirm("revoke")}
              >
                Revoke agent
              </Button>
            </div>
          </>
        )}
        {message && <p role="alert">{message}</p>}
      </DialogContent>
    </Dialog>
  );
}

function ClipboardButton({
  text,
  children,
}: {
  text: string;
  children: string;
}) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
    } catch {
      setStatus("Copy unavailable");
    }
  }
  return (
    <Button size="sm" variant="outline" onClick={() => void copy()}>
      {status || children}
    </Button>
  );
}

type PublicConnection = Pick<Connection, "agentId" | "publicId">;
type ObserveConnection = (credential: PublicConnection) => string | undefined;

export function AgentWizard({
  register,
  observe,
}: {
  register: RegisterAgent;
  observe?: ObserveConnection;
}) {
  const [open, setOpen] = useState(false);
  const [client, setClient] = useState<ClientKind>("claude-code");
  const [connection, setConnection] = useState<Connection | null>(null);
  const [step, setStep] = useState(1);
  const [verification, setVerification] = useState<PublicConnection>({});
  const lastConnected = observe?.(verification);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const title =
    step === 1
      ? "Connect an AI agent"
      : step === 2
        ? "Copy the connection details"
        : "Check the connection";

  function onOpenChange(value: boolean) {
    setOpen(value);
    if (!value) {
      setStep(1);
      setVerification({});
      setConnection(null);
      setError("");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = registerAgentSchema.safeParse({
      name: form.get("name"),
      client,
      preset: form.get("preset"),
      expiresInDays: Number(form.get("expiry")),
    });
    if (!parsed.success) {
      setError("Enter an agent name and choose an access preset.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const issued = await register(parsed.data);
      startTransition(() => {
        setConnection(issued);
        setVerification({ agentId: issued.agentId, publicId: issued.publicId });
        setStep(2);
      });
    } catch {
      setError("The agent could not be registered. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ai">
          <Icon name="plus" /> Connect agent
        </Button>
      </DialogTrigger>
      <DialogContent
        className="agent-dialog"
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <div className="agent-step">Step {step} of 3</div>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {step === 1
            ? "Choose a coding client and how it can work in this project."
            : step === 2
              ? "Copy the credential now. It is shown once."
              : "Ask your client to list ProBu tools to verify the connection."}
        </DialogDescription>
        {step === 1 && (
          <form className="agent-form" onSubmit={(event) => void submit(event)}>
            <fieldset>
              <legend>Coding client</legend>
              <div className="agent-client-options">
                {clientKeys.map((key) => (
                  <label key={key} className="agent-option">
                    <input
                      type="radio"
                      name="client"
                      value={key}
                      checked={client === key}
                      onChange={() => setClient(key)}
                    />
                    <span>{clientLabels[key]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor="agent-name">Agent name</label>
            <Input
              id="agent-name"
              name="name"
              placeholder="e.g. Build assistant"
              required
              maxLength={80}
            />
            <div className="agent-form-pair">
              <label>
                Access preset
                <select name="preset" defaultValue="contributor">
                  <option value="contributor">Contributor</option>
                  <option value="reader">Reader</option>
                </select>
              </label>
              <label>
                Credential expires
                <select name="expiry" defaultValue="90">
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="365">365 days</option>
                </select>
              </label>
            </div>
            {error && <p role="alert">{error}</p>}
            <div className="agent-dialog-actions">
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={pending}>
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" variant="ai" disabled={pending}>
                {pending ? "Registering…" : "Create credential"}
              </Button>
            </div>
          </form>
        )}
        {step === 2 && connection && (
          <div className="agent-form">
            <Tabs
              value={client}
              onValueChange={(value) => setClient(value as ClientKind)}
            >
              <TabsList
                className="agent-client-tabs"
                aria-label="Client configuration"
              >
                {clientKeys.map((key) => (
                  <TabsTrigger key={key} value={key}>
                    {clientLabels[key]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="agent-inline agent-copy">
              <label htmlFor="issued-agent-token">Credential</label>
              <ClipboardButton key="token" text={connection.token}>
                Copy token
              </ClipboardButton>
            </div>
            <Input id="issued-agent-token" readOnly value={connection.token} />
            <p>
              {client === "antigravity" ? (
                "Keep this literal token in your private home-directory configuration. Never commit it."
              ) : (
                <>
                  Set <code>PROBU_AGENT_TOKEN</code> in your client environment
                  before connecting.
                </>
              )}
            </p>
            <div className="agent-inline agent-copy">
              <code>{setupFiles[client]}</code>
              <ClipboardButton
                key={client}
                text={connectionConfig({ ...connection, client })}
              >
                Copy config
              </ClipboardButton>
            </div>
            {client === "antigravity" ? (
              <pre className="agent-code">
                {connectionConfig({
                  ...connection,
                  client,
                  token: "<credential>",
                })}
              </pre>
            ) : (
              <pre className="agent-code">
                {connectionConfig({ ...connection, client })}
              </pre>
            )}
            <div className="agent-dialog-actions">
              <Button
                variant="ai"
                onClick={() => {
                  setConnection(null);
                  setStep(3);
                }}
              >
                Continue to verification
              </Button>
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="agent-form">
            <p role="status">
              {lastConnected
                ? `Connected · ${lastConnected}`
                : "Waiting for first connection…"}
            </p>
            <div className="agent-dialog-actions">
              <DialogClose asChild>
                <Button>Done</Button>
              </DialogClose>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AgentDirectory({
  data,
  register,
  change,
  retry,
  observe,
}: {
  data: AgentRows;
  register: RegisterAgent;
  change?: ChangeAgent;
  retry?: () => void;
  observe?: ObserveConnection;
}) {
  return (
    <div className="agents-directory">
      <div className="agents-heading">
        <div>
          <h2>AI Agents</h2>
          <p>Connect coding clients to this project over MCP.</p>
        </div>
        <AgentWizard register={register} observe={observe} />
      </div>
      {data.state === "loading" && (
        <div role="status" className="agents-state">
          Loading agents…
          <Skeleton className="h-8 w-full" />
        </div>
      )}
      {data.state === "error" && (
        <div className="agents-state" role="alert">
          <strong>Agents could not be loaded.</strong>
          {retry && (
            <Button variant="outline" size="sm" onClick={retry}>
              Retry
            </Button>
          )}
        </div>
      )}
      {data.state === "ready" &&
        (data.agents.length ? (
          <ul className="agent-list" aria-label="Project agents">
            {data.agents.map((agent) => (
              <AgentEntry key={agent.id} agent={agent} change={change} />
            ))}
          </ul>
        ) : (
          <div className="agents-state">
            <Icon name="sparkles" />
            <strong>No agents connected</strong>
            <p>Connect a coding client to share tasks and project context.</p>
          </div>
        ))}
    </div>
  );
}
