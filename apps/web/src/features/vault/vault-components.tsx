import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type {
  VaultEnvironment,
  VaultVariable,
  VaultVersion,
} from "./vault-model";

export function VaultEnvironmentTag({
  environment,
}: {
  environment: VaultEnvironment;
}) {
  return (
    <span className="vault-tag" data-tone={environment.tone}>
      {environment.name}
    </span>
  );
}

export function VaultNotice() {
  return (
    <div className="vault-notice">
      <Icon name="lock" size={21} />
      <div>
        <strong>Values are encrypted and masked.</strong>
        <p>
          Only human project members can reveal them. Vault stays outside search
          and AI.
        </p>
      </div>
    </div>
  );
}

export function VaultMask() {
  return (
    <span className="vault-mask" aria-label="Masked value">
      ••••••••••••
    </span>
  );
}

export function VaultValueControl({
  label,
  reveal,
  compact,
  copyLabel,
}: {
  label: string;
  reveal: (
    signal: AbortSignal,
  ) => Promise<string | undefined> | string | undefined;
  compact?: boolean;
  copyLabel?: string;
}) {
  const [value, setValue] = useState<string>();
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    function clear() {
      request.current?.abort();
      request.current = undefined;
      setValue(undefined);
      setPending(false);
    }
    const timer =
      value === undefined ? undefined : window.setTimeout(clear, 30_000);
    function visibility() {
      if (document.hidden) clear();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", clear);
    return () => {
      request.current?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", clear);
    };
  }, [value]);

  async function disclose(copy: boolean) {
    if (!copy && value !== undefined) {
      setValue(undefined);
      return;
    }
    if (request.current && pending) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFeedback("");
    try {
      const disclosed = await reveal(controller.signal);
      if (controller.signal.aborted) return;
      if (disclosed === undefined) {
        setFeedback("Value unavailable.");
        return;
      }
      if (copy) {
        await navigator.clipboard.writeText(disclosed);
        if (!controller.signal.aborted) setFeedback("Value copied.");
      } else setValue(disclosed);
    } catch {
      if (!controller.signal.aborted)
        setFeedback(
          copy ? "Could not copy the value." : "Could not reveal the value.",
        );
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }
  const shown = value !== undefined;
  return (
    <div className={compact ? "vault-row-value" : "vault-value"}>
      {shown ? <code>{value}</code> : <VaultMask />}
      <Button
        size={compact ? "icon-xs" : "xs"}
        variant="outline"
        disabled={pending}
        aria-label={compact ? (shown ? "Hide " : "Reveal ") + label : undefined}
        aria-pressed={shown}
        onClick={() => {
          void disclose(false);
        }}
      >
        <Icon name={shown ? "eye-off" : "eye"} />
        {!compact && (shown ? "Hide" : "Reveal")}
      </Button>
      <Button
        size="icon-xs"
        variant="outline"
        aria-label={copyLabel ?? "Copy " + label}
        disabled={pending}
        onClick={() => {
          void disclose(true);
        }}
      >
        <Icon name="copy" />
      </Button>
      {feedback && (
        <span role="status" className={compact ? "sr-only" : "vault-feedback"}>
          {feedback}
        </span>
      )}
    </div>
  );
}

function PastVersion({
  item,
  reveal,
}: {
  item: VaultVersion;
  reveal: (
    version: number,
    signal: AbortSignal,
  ) => Promise<string | undefined> | string | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Version {item.number}</summary>
      {open && (
        <VaultValueControl
          label={`version ${item.number}`}
          reveal={(signal) => reveal(item.number, signal)}
        />
      )}
    </details>
  );
}

export function VaultDetails({
  variable,
  environment,
  reveal,
  history,
  edit,
  remove,
}: {
  variable: VaultVariable;
  environment: VaultEnvironment;
  reveal: (
    version: number,
    signal: AbortSignal,
  ) => Promise<string | undefined> | string | undefined;
  history?: (
    variable: VaultVariable,
    signal: AbortSignal,
  ) => Promise<VaultVersion[]>;
  edit: () => void;
  remove: () => void;
}) {
  const [loaded, setLoaded] = useState<VaultVersion[]>();
  const [error, setError] = useState(false);
  const version = variable.versions[0];
  useEffect(() => {
    if (!history) return;
    const controller = new AbortController();
    void history(variable, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setLoaded(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [history, variable]);
  return (
    <>
      <div className="vault-detail-heading">
        <span className="vault-key">
          <Icon name="key-round" size={18} />
        </span>
        <h2>{variable.name}</h2>
        <VaultEnvironmentTag environment={environment} />
      </div>
      {version && (
        <div className="vault-current">
          <span className="vault-caption">Value</span>
          <VaultValueControl
            label={variable.name}
            copyLabel={`Copy version ${version.number}`}
            reveal={(signal) => reveal(version.number, signal)}
          />
        </div>
      )}
      <div className="vault-actions">
        <Button size="sm" onClick={edit}>
          <Icon name="pencil" />
          Edit variable
        </Button>
        <Button size="sm" variant="outline" onClick={remove}>
          <Icon name="trash" />
          Delete
        </Button>
      </div>
      <div className="vault-history">
        <h3 className="vault-caption">Version history</h3>
        {history && !loaded && (
          <p role="status">
            {error ? "Version history unavailable." : "Loading versions…"}
          </p>
        )}
        <ol>
          {(loaded ?? variable.versions).map((item, index) => (
            <li key={item.number}>
              <div className="vault-history-line">
                <span>
                  <strong>{item.actor}</strong> · {item.action}
                </span>
                <time>{item.date}</time>
              </div>
              {index > 0 && <PastVersion item={item} reveal={reveal} />}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
