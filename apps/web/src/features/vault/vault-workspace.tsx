import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  VaultDetails,
  VaultEnvironmentTag,
  VaultValueControl,
  VaultNotice,
} from "./vault-components";
import {
  DeleteVaultItem,
  EnvironmentSelect,
  ImportVault,
  VaultDialog,
  VaultForm,
} from "./vault-dialogs";
import type { VaultData, VaultSource, VaultVariable } from "./vault-model";
import { VaultExportDialog } from "./vault-export";
import "./vault.css";

type Panel =
  | "new-environment"
  | "rename-environment"
  | "delete-environment"
  | "new-variable"
  | "edit-variable"
  | "delete-variable"
  | "import"
  | "export"
  | "details";

export function VaultWorkspace({
  projectName,
  data,
  source,
  refreshData,
  fixture = false,
}: {
  projectName: string;
  data: VaultData;
  source: VaultSource;
  refreshData: () => void;
  fixture?: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(data.variables[0]?.id);
  const [panel, setPanel] = useState<Panel>();
  const [feedback, setFeedback] = useState("");
  const [target, setTarget] = useState(data.environments[0]!.id);
  const [editing, setEditing] = useState<VaultVariable>();
  const [environmentRevision, setEnvironmentRevision] = useState<number>();
  const active = data.environments.find(({ id }) => id === filter);
  const currentTarget = data.environments.find(({ id }) => id === target);
  const visible = data.variables.filter(
    ({ environmentId, name }) =>
      (!filter || environmentId === filter) &&
      name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const variable = visible.find(({ id }) => id === selected) ?? visible[0];
  const edited = data.variables.some((item) => item.id === editing?.id)
    ? editing
    : undefined;
  const environment =
    variable &&
    data.environments.find(({ id }) => id === variable.environmentId);
  useEffect(() => {
    const clear = () => {
      setPanel(undefined);
      setEditing(undefined);
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", clear);
    };
  }, []);
  function refresh(message: string) {
    refreshData();
    setFeedback(message);
  }
  function open(next: Panel) {
    setTarget(active?.id ?? environment?.id ?? data.environments[0]!.id);
    setEnvironmentRevision(active?.revision);
    setPanel(next);
  }
  function close() {
    setPanel(undefined);
  }
  const detail = variable && environment && (
    <VaultDetails
      key={`${variable.id}:${variable.versions[0]?.number}`}
      variable={variable}
      environment={environment}
      reveal={(version, signal) => source.reveal(variable.id, version, signal)}
      history={source.history}
      edit={() => {
        setEditing(variable);
        setPanel("edit-variable");
      }}
      remove={() => {
        setEditing(variable);
        setPanel("delete-variable");
      }}
    />
  );

  return (
    <div className="vault-page">
      <Paper as="header" tilt={false} edge="cut" className="vault-toolbar">
        <div className="vault-heading">
          <p className="vault-caption">{projectName} / Vault</p>
          <h1>Vault</h1>
        </div>
        <div className="vault-toolbar-actions">
          <label className="vault-search">
            <Icon name="search" size={16} />
            <Input
              type="search"
              aria-label="Search variable names"
              placeholder="Search by name…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Button size="sm" variant="outline" onClick={() => open("import")}>
            <Icon name="upload" />
            Import .env
          </Button>
          <Button size="sm" variant="outline" onClick={() => open("export")}>
            <Icon name="download" />
            Export
          </Button>
          <Button size="sm" onClick={() => open("new-variable")}>
            <Icon name="plus" />
            Add variable
          </Button>
        </div>
      </Paper>
      <div className="vault-layout">
        <div className="vault-main">
          <VaultNotice />
          <Paper
            as="section"
            aria-label="Variables"
            tilt={false}
            edge="cut"
            className="vault-list"
          >
            <div className="vault-filter">
              <div
                className="vault-filter-buttons"
                role="group"
                aria-label="Filter by environment"
              >
                <Button
                  size="xs"
                  variant={!filter ? "highlight" : "outline"}
                  aria-pressed={!filter}
                  onClick={() => setFilter("")}
                >
                  All <span>{data.variables.length}</span>
                </Button>
                {data.environments.map((item) => (
                  <Button
                    key={item.id}
                    size="xs"
                    variant={filter === item.id ? "highlight" : "outline"}
                    aria-pressed={filter === item.id}
                    onClick={() => setFilter(item.id)}
                  >
                    {item.name}{" "}
                    <span>
                      {
                        data.variables.filter(
                          ({ environmentId }) => environmentId === item.id,
                        ).length
                      }
                    </span>
                  </Button>
                ))}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Manage environments"
                  >
                    <Icon name="ellipsis" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => open("new-environment")}>
                    Add environment
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!active}
                    onSelect={() => open("rename-environment")}
                  >
                    Rename environment
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!active || data.environments.length < 2}
                    onSelect={() => open("delete-environment")}
                  >
                    Delete environment
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {visible.length ? (
              <table className="vault-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Environment</th>
                    <th>Value</th>
                    <th>Updated by</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => {
                    const env = data.environments.find(
                      ({ id }) => id === item.environmentId,
                    )!;
                    const latest = item.versions[0];
                    return (
                      <tr
                        key={item.id}
                        data-selected={variable?.id === item.id}
                      >
                        <th scope="row">
                          <button
                            type="button"
                            aria-label={`Open ${item.name}`}
                            onClick={() => {
                              setSelected(item.id);
                              if (
                                window.matchMedia("(max-width: 1050px)").matches
                              )
                                setPanel("details");
                            }}
                          >
                            <span className="vault-key">
                              <Icon name="key-round" size={17} />
                            </span>
                            <code>{item.name}</code>
                          </button>
                        </th>
                        <td>
                          <VaultEnvironmentTag environment={env} />
                        </td>
                        <td>
                          {latest &&
                            (!panel ? (
                              <VaultValueControl
                                key={`${item.id}:${latest.number}:${variable?.id}:${filter}:${query}`}
                                compact
                                label={item.name}
                                reveal={(signal) =>
                                  source.reveal(item.id, latest.number, signal)
                                }
                              />
                            ) : null)}
                        </td>
                        <td>
                          {latest && (
                            <>
                              <strong>{latest.actor}</strong>
                              <small>{latest.date}</small>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="vault-empty">
                <Icon name="key-round" size={24} />
                <strong>
                  {query.trim()
                    ? "No matching variables"
                    : "No variables in this environment"}
                </strong>
                {query.trim() ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setQuery("")}
                  >
                    Clear search
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => open("new-variable")}>
                    Add variable
                  </Button>
                )}
              </div>
            )}
            <footer className="vault-list-footer">
              {visible.length} {visible.length === 1 ? "variable" : "variables"}
              {feedback && <span role="status">{feedback}</span>}
            </footer>
          </Paper>
        </div>
        <aside className="vault-sidebar">
          {detail && (
            <Paper
              as="section"
              tilt={false}
              edge="cut"
              tape="top"
              className="vault-detail"
            >
              {!panel && detail}
            </Paper>
          )}
          <Paper
            as="section"
            tilt={false}
            edge="cut"
            tape="top"
            stock="sticky-green"
            className="vault-transfer"
          >
            <h2>Import &amp; export .env</h2>
            <p>
              Import from a file or pasted text. Download values or a names-only
              template for one environment.
            </p>
            <div className="vault-actions">
              <Button
                size="sm"
                variant="outline"
                onClick={() => open("import")}
              >
                <Icon name="upload" />
                Import .env
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => open("export")}
              >
                <Icon name="download" />
                Export
              </Button>
            </div>
          </Paper>
        </aside>
      </div>

      {panel === "details" && variable && (
        <VaultDialog
          close={close}
          title="Variable details"
          description="Reveal or copy individual values."
        >
          {detail}
        </VaultDialog>
      )}
      {(panel === "new-environment" || panel === "rename-environment") && (
        <VaultDialog
          close={close}
          title={
            panel === "new-environment"
              ? "Add environment"
              : "Rename environment"
          }
          description="Use a name your team recognizes."
        >
          <VaultForm
            close={close}
            label="Save environment"
            submit={async (form) => {
              await source.saveEnvironment(
                panel === "rename-environment" ? active?.id : undefined,
                String(form.get("name")),
                environmentRevision,
              );
              refresh("Environment saved.");
            }}
          >
            <label className="vault-field">
              Name
              <Input
                name="name"
                required
                maxLength={64}
                defaultValue={
                  panel === "rename-environment" ? active?.name : ""
                }
              />
            </label>
          </VaultForm>
        </VaultDialog>
      )}
      {panel === "delete-environment" && active && (
        <DeleteVaultItem
          close={close}
          environment
          name={active.name}
          remove={async () => {
            await source.deleteEnvironment(
              active.id,
              environmentRevision,
              active.name,
            );
            setFilter("");
            refresh("Environment deleted.");
          }}
        />
      )}
      {(panel === "new-variable" || (panel === "edit-variable" && edited)) && (
        <VaultDialog
          close={close}
          title={panel === "new-variable" ? "Add variable" : "Edit variable"}
          description={
            panel === "new-variable"
              ? "Vault masks the value once saved."
              : "Choose whether to replace the value. Replacements preserve the previous encrypted version."
          }
        >
          <VaultForm
            close={close}
            label="Save variable"
            submit={async (form) => {
              const editing = panel === "edit-variable";
              await source.saveVariable({
                id: editing ? edited!.id : undefined,
                revision: editing ? edited!.revision : undefined,
                environmentId: editing ? edited!.environmentId : target,
                name: String(form.get("name")),
                value:
                  !editing || form.has("replace")
                    ? String(form.get("value"))
                    : undefined,
              });
              if (!editing) setFilter(target);
              refresh("Variable saved.");
            }}
          >
            {panel === "new-variable" && (
              <EnvironmentSelect
                environments={data.environments}
                value={target}
                change={setTarget}
              />
            )}
            <label className="vault-field">
              Variable name
              <Input
                name="name"
                required
                pattern="[A-Za-z_][A-Za-z0-9_]*"
                defaultValue={
                  panel === "edit-variable" ? edited?.name : undefined
                }
                spellCheck={false}
              />
            </label>
            <label className="vault-field">
              Value
              <Textarea name="value" spellCheck={false} autoComplete="off" />
            </label>
            {panel === "edit-variable" && (
              <label className="vault-check">
                <input name="replace" type="checkbox" />
                Replace the stored value
              </label>
            )}
          </VaultForm>
        </VaultDialog>
      )}
      {panel === "delete-variable" && edited && (
        <DeleteVaultItem
          close={close}
          name={edited.name}
          remove={async () => {
            await source.deleteVariable(edited.id, edited.revision);
            setSelected(undefined);
            refresh("Variable deleted.");
          }}
        />
      )}
      {panel === "import" && (
        <ImportVault
          source={source}
          fixture={fixture}
          environments={data.environments}
          initialEnvironment={target}
          close={close}
          saved={() => refresh("Variables imported.")}
        />
      )}
      {panel === "export" && currentTarget && (
        <VaultExportDialog
          source={source}
          environments={data.environments}
          initialEnvironment={target}
          fixture={fixture}
          close={close}
          saved={() => setFeedback("Download started.")}
        />
      )}
    </div>
  );
}
