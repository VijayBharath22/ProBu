import { apiFetch, frontendCallback } from "@/lib/api";
import { useEffect, useRef, useState } from "react";
import { signInMethodsSchema } from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "../auth/client";
import { EnvironmentSelect, VaultDialog, VaultForm } from "./vault-dialogs";
import type { VaultEnvironment, VaultSource } from "./vault-model";

export const vaultAuthCode = "VAULT_RECENT_SIGN_IN_REQUIRED";
export class VaultRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function VaultExportDialog({
  source,
  environments,
  initialEnvironment,
  fixture,
  close,
  saved,
}: {
  source: VaultSource;
  environments: VaultEnvironment[];
  initialEnvironment: string;
  fixture: boolean;
  close: () => void;
  saved: () => void;
}) {
  const [target, setTarget] = useState(initialEnvironment);
  const [format, setFormat] = useState("example");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [providerError, setProviderError] = useState("");
  const [providers, setProviders] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const popup = useRef<Window | null>(null);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    if (!needsSignIn || fixture) return;
    const controller = new AbortController();
    void apiFetch("/api/account/methods", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const methods = signInMethodsSchema.parse(await response.json());
        const connected = (["email", "google", "github"] as const).filter(
          (method) => methods.connected[method] && methods.available[method],
        );
        if (!controller.signal.aborted) setProviders(connected);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setProviderError("Sign-in methods could not be loaded.");
      });
    function returned(event: MessageEvent) {
      if (
        event.origin !== window.location.origin ||
        event.source !== popup.current ||
        event.data?.probuVaultReauth !== true
      )
        return;
      setWorking(false);
      if (event.data.ok) {
        setProviderError("");
        setNeedsSignIn(false);
      } else
        setProviderError(
          "Sign-in could not be confirmed. Use your connected account.",
        );
      popup.current?.close();
      popup.current = null;
    }
    window.addEventListener("message", returned);
    return () => {
      controller.abort();
      window.removeEventListener("message", returned);
    };
  }, [needsSignIn, fixture]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (popup.current?.closed) {
        popup.current = null;
        setWorking(false);
      }
    }, 500);
    return () => {
      window.clearInterval(timer);
      popup.current?.close();
      request.current?.abort();
    };
  }, []);

  async function social(provider: "google" | "github") {
    const tab = window.open(
      "",
      "probu-vault-sign-in",
      "popup,width=560,height=700",
    );
    if (!tab) {
      setProviderError("Allow the sign-in window and try again.");
      return;
    }
    popup.current = tab;
    setWorking(true);
    setProviderError("");
    try {
      const { data, error } = await authClient.signIn.social({
        provider,
        callbackURL: frontendCallback("/vault-reauthenticated"),
        errorCallbackURL: frontendCallback(
          "/vault-reauthenticated?result=failed",
        ),
        disableRedirect: true,
      });
      if (error || !data?.url) throw new Error();
      if (!tab.closed) tab.location.replace(data.url);
    } catch {
      tab.close();
      popup.current = null;
      setWorking(false);
      setProviderError("Could not start sign-in.");
    }
  }

  async function download(form: FormData) {
    const namesOnly = format === "example";
    const password = form.get("password");
    const controller = new AbortController();
    request.current = controller;
    let result: string | Blob;
    try {
      result = await source.export(
        target,
        namesOnly,
        typeof password === "string" && password ? password : undefined,
        controller.signal,
      );
    } catch (error) {
      if (error instanceof VaultRequestError && error.code === vaultAuthCode)
        setNeedsSignIn(true);
      throw error;
    }
    if (controller.signal.aborted) return;
    const url = URL.createObjectURL(
      typeof result === "string"
        ? new Blob([result], { type: "application/octet-stream" })
        : result,
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = namesOnly ? ".env.example" : ".env";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    saved();
  }

  return (
    <VaultDialog
      close={close}
      title="Export environment"
      description="Download a dotenv file for the selected environment."
    >
      <VaultForm
        close={close}
        label="Download"
        disabled={working || (fixture && format === "values" && !fresh)}
        submit={download}
      >
        <EnvironmentSelect
          environments={environments}
          value={target}
          change={setTarget}
        />
        <label className="vault-field">
          File type
          <select
            value={format}
            onChange={(event) => {
              setFormat(event.target.value);
              setFresh(false);
              setNeedsSignIn(false);
            }}
          >
            <option value="example">.env.example · names only</option>
            <option value="values">.env · plaintext values</option>
          </select>
        </label>
        {format === "values" && (
          <>
            <p>
              Plaintext exports require authentication within 15 minutes. Keep
              downloaded secrets out of Git and shared channels.
            </p>
            {import.meta.env.DEV && fixture && !fresh && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFresh(true)}
              >
                Simulate recent sign-in
              </Button>
            )}
            {!fixture && needsSignIn && (
              <>
                {providers.includes("email") && (
                  <label className="vault-field">
                    Confirm your password
                    <Input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                    />
                  </label>
                )}
                <div className="vault-actions">
                  {(["google", "github"] as const)
                    .filter((provider) => providers.includes(provider))
                    .map((provider) => (
                      <Button
                        key={provider}
                        variant="outline"
                        size="sm"
                        disabled={working}
                        onClick={() => {
                          void social(provider);
                        }}
                      >
                        Continue with{" "}
                        {provider === "google" ? "Google" : "GitHub"}
                      </Button>
                    ))}
                </div>
                {providerError && <p role="alert">{providerError}</p>}
              </>
            )}
          </>
        )}
      </VaultForm>
    </VaultDialog>
  );
}
