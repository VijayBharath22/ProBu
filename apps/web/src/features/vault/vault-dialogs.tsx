import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type {
  VaultEnvironment,
  VaultImportRow,
  VaultSource,
} from "./vault-model";

export function VaultDialog({
  title,
  description,
  close,
  children,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
}) {
  const previousFocus = useRef<HTMLElement | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="vault-dialog"
        onOpenAutoFocus={() => {
          previousFocus.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(event) => {
          const target = previousFocus.current;
          if (target?.isConnected && target !== document.body) {
            event.preventDefault();
            target.focus({ preventScroll: true });
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function EnvironmentSelect({
  environments,
  value,
  change,
}: {
  environments: VaultEnvironment[];
  value: string;
  change: (value: string) => void;
}) {
  return (
    <label className="vault-field">
      Environment
      <select value={value} onChange={(event) => change(event.target.value)}>
        {environments.map((env) => (
          <option value={env.id} key={env.id}>
            {env.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function VaultForm({
  close,
  submit,
  label,
  children,
  destructive,
  disabled,
}: {
  close: () => void;
  submit: (data: FormData) => void | Promise<void>;
  label: string;
  children: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      className="vault-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        try {
          await submit(new FormData(event.currentTarget));
          close();
        } catch (error) {
          setError(error instanceof Error ? error.message : "Try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      {children}
      {error && <p role="alert">{error}</p>}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">Cancel</Button>
        </DialogClose>
        <Button
          variant={destructive ? "destructive" : "default"}
          type="submit"
          disabled={disabled || pending}
        >
          {label}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteVaultItem({
  close,
  remove,
  name,
  environment,
}: {
  close: () => void;
  remove: () => void | Promise<void>;
  name: string;
  environment?: boolean;
}) {
  const [confirmation, setConfirmation] = useState("");
  return (
    <VaultDialog
      close={close}
      title={`Delete ${name}?`}
      description={
        environment
          ? "This permanently deletes the environment, its variables and their version history from the live Vault. Database backups can retain encrypted copies."
          : "This permanently deletes the variable and its version history from the live Vault. Database backups can retain encrypted copies."
      }
    >
      <VaultForm
        close={close}
        submit={remove}
        label="Permanently delete"
        destructive
        disabled={environment && confirmation !== name}
      >
        {environment && (
          <label className="vault-field">
            Type {name} to confirm
            <Input
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
            />
          </label>
        )}
      </VaultForm>
    </VaultDialog>
  );
}

function groupAssignments(rows: VaultImportRow[]) {
  const groups = new Map<string, VaultImportRow[]>();
  for (const row of rows) {
    const group = groups.get(row.name);
    if (group) group.push(row);
    else groups.set(row.name, [row]);
  }
  return groups;
}

export function ImportVault({
  source,
  environments,
  initialEnvironment,
  close,
  saved,
  fixture,
}: {
  source: VaultSource;
  environments: VaultEnvironment[];
  initialEnvironment: string;
  close: () => void;
  saved: () => void;
  fixture?: boolean;
}) {
  const [environment, setEnvironment] = useState(initialEnvironment);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<VaultImportRow[] | null>(null);
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [choices, setChoices] = useState(() => new Map<string, number>());
  const [error, setError] = useState("");
  const groups = groupAssignments(rows ?? []);
  const selected = (rows ?? []).filter(
    (row) => choices.get(row.name) === row.line,
  );
  async function read(file: File | undefined) {
    if (!file) return;
    if (file.size > 256 * 1024) {
      setError("Choose a file smaller than 256 KiB.");
      return;
    }
    try {
      setText(await file.text());
      setError("");
    } catch {
      setError("The file could not be read.");
    }
  }
  return (
    <VaultDialog
      close={close}
      title={rows ? "Review import" : "Import .env"}
      description={
        rows
          ? "Existing values are kept by default. Choose which conflicting or repeated entries to import."
          : fixture
            ? "Choose one environment, then paste sample dotenv text or open a local file with fictional values."
            : "Choose an environment, then paste dotenv text or open a local file."
      }
    >
      <form
        className="vault-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          setPending(true);
          try {
            if (rows) {
              await source.applyImport(environment, text, token, selected);
              saved();
              close();
              return;
            }
            const { rows: preview, token: previewToken } =
              await source.previewImport(environment, text);
            setToken(previewToken);
            if (!preview.length) {
              setError("No variables found.");
              return;
            }
            const duplicates = groupAssignments(preview);
            setChoices(
              new Map(
                preview
                  .filter(
                    (row) =>
                      !row.conflict && duplicates.get(row.name)?.length === 1,
                  )
                  .map((row) => [row.name, row.line]),
              ),
            );
            setRows(preview);
            setError("");
          } catch (error) {
            setError(error instanceof Error ? error.message : "Import failed.");
          } finally {
            setPending(false);
          }
        }}
      >
        {rows ? (
          <div className="vault-import-choices">
            {[...groups].map(([name, entries]) => (
              <label className="vault-field" key={name}>
                <code>{name}</code>
                <select
                  aria-label={name}
                  value={choices.get(name) ?? 0}
                  onChange={(event) => {
                    const line = Number(event.target.value);
                    setChoices((current) => new Map(current).set(name, line));
                  }}
                >
                  <option value={0}>
                    {entries[0]?.conflict ? "Keep existing" : "Skip"}
                  </option>
                  {entries.map((entry) => (
                    <option key={entry.line} value={entry.line}>
                      {entry.conflict ? "Replace" : "Add"} · line {entry.line}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        ) : (
          <>
            <EnvironmentSelect
              environments={environments}
              value={environment}
              change={setEnvironment}
            />
            <label className="vault-field">
              Dotenv content
              <Textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={5}
                placeholder="SERVICE_TOKEN=fictional_value"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="vault-field">
              Open a file
              <Input
                type="file"
                onChange={(event) => {
                  void read(event.target.files?.[0]);
                }}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <DialogFooter>
          {rows ? (
            <Button variant="outline" onClick={() => setRows(null)}>
              Back
            </Button>
          ) : (
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
          )}
          <Button
            type="submit"
            disabled={pending || (rows ? !selected.length : !text.trim())}
          >
            {rows ? `Import ${selected.length}` : "Preview changes"}
          </Button>
        </DialogFooter>
      </form>
    </VaultDialog>
  );
}
