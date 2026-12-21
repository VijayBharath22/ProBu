import { NotificationSettings } from "../notifications/settings";
import { apiFetch, frontendCallback } from "@/lib/api";
import {
  accountSettingsPath,
  addPasswordSchema,
  passwordLength,
  signInMethodsSchema,
  socialProviderSchema,
} from "@probu/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { InputControl } from "@/components/ui/input";
import googleLogo from "./assets/google.png";
import githubLogo from "./assets/github.svg";
import { authClient } from "./client";
import { Brand } from "./layout";
import "./account-settings.css";

const providers = [
  { id: "google", label: "Google", logo: googleLogo },
  { id: "github", label: "GitHub", logo: githubLogo },
] as const;
type Provider = (typeof providers)[number]["id"];
type Methods = ReturnType<typeof signInMethodsSchema.parse>;
type Work = Provider | "request" | "password" | "sign-out";
type Notice = { text: string; error?: boolean };
const callbackMessages = new Map([
  ["cancelled", "Connection cancelled. You can try again."],
  ["expired", "The connection expired. Sign in again and retry."],
  [
    "email",
    "The provider must return a verified email that matches your ProBu email.",
  ],
  [
    "conflict",
    "This provider account is already connected to another ProBu account.",
  ],
  ["exchange", "ProBu could not finish connecting to the provider. Try again."],
]);
const requestMessages = new Map([
  [
    "RECENT_SIGN_IN_REQUIRED",
    "Sign in again before changing your sign-in methods.",
  ],
  [
    "EMAIL_NOT_VERIFIED",
    "Verify your ProBu email before changing your sign-in methods.",
  ],
  ["RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."],
  [
    "INVALID_TOKEN",
    "This link is invalid or expired. Request another confirmation email.",
  ],
  ["PASSWORD_ALREADY_SET", "A password is already set for this account."],
]);

export function AccountSettings({
  email,
  refreshSession,
}: {
  email: string;
  refreshSession: () => Promise<void>;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(null);
  const [methods, setMethods] = useState<Methods>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<Work>();
  const [notice, setNotice] = useState<Notice>();
  const [showCallback, setShowCallback] = useState(true);
  const [requiresRecent, setRequiresRecent] = useState(false);

  useEffect(() => {
    if (!location.hash) return;
    const confirmation = new URLSearchParams(location.hash.slice(1)).get(
      "passwordConfirmation",
    );
    if (confirmation) {
      setToken(confirmation);
      setNotice(undefined);
      setShowCallback(false);
    }
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true },
    );
  }, [location.hash, location.pathname, location.search, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch("/api/account/methods", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const actual = signInMethodsSchema.parse(await response.json());
        if (!controller.signal.aborted) setMethods(actual);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [revision]);

  const query = new URLSearchParams(location.search);
  const linked = socialProviderSchema.safeParse(query.get("linked"));
  const linkedLabel =
    linked.success && methods?.connected[linked.data]
      ? providers.find((provider) => provider.id === linked.data)?.label
      : undefined;
  const callback =
    query.get("link") === "failed"
      ? {
          text:
            callbackMessages.get(query.get("feedback") ?? "") ??
            "This account could not be connected. Try again.",
          error: true,
        }
      : linkedLabel && { text: `${linkedLabel} is connected.`, error: false };
  const feedback = notice ?? (showCallback ? callback : undefined);
  const recent = Boolean(methods?.recent) && !requiresRecent;
  const canChange = Boolean(methods?.emailVerified) && recent && !pending;

  function start(work: Work) {
    setPending(work);
    setNotice(undefined);
    setShowCallback(false);
  }

  function reportError(code: string | undefined, fallback: string) {
    if (code === "RECENT_SIGN_IN_REQUIRED") setRequiresRecent(true);
    if (code === "INVALID_TOKEN" || code === "PASSWORD_ALREADY_SET")
      setToken(null);
    if (code === "PASSWORD_ALREADY_SET") setRevision((value) => value + 1);
    setNotice({
      text: requestMessages.get(code ?? "") ?? fallback,
      error: true,
    });
  }

  async function connect(provider: Provider) {
    start(provider);
    try {
      const { data, error } = await authClient.linkSocial({
        provider,
        callbackURL: frontendCallback(
          `${accountSettingsPath}?linked=${provider}`,
        ),
        errorCallbackURL: frontendCallback(
          `${accountSettingsPath}?link=failed`,
        ),
      });
      if (!error && data?.redirect) return;
      reportError(
        error?.code,
        "ProBu could not start the connection. Try again.",
      );
    } catch {
      reportError(
        undefined,
        "ProBu could not start the connection. Try again.",
      );
    }
    setPending(undefined);
  }

  async function signInAgain() {
    start("sign-out");
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error();
      await refreshSession();
      void navigate("/sign-in", { replace: true });
    } catch {
      reportError(undefined, "Sign-out could not be confirmed. Try again.");
      setPending(undefined);
    }
  }

  async function passwordRequest(work: "request" | "password", body?: unknown) {
    start(work);
    try {
      const response = await apiFetch(
        work === "request"
          ? "/api/account/password/request"
          : "/api/account/password",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body ?? {}),
        },
      );
      if (!response.ok) {
        const result = await response.json();
        reportError(
          result?.code,
          "The password request could not be completed. Try again.",
        );
      } else if (work === "request") {
        setNotice({
          text: "Check your email for a confirmation link. Open it in this browser.",
        });
      } else {
        setToken(null);
        setRevision((value) => value + 1);
        setNotice({
          text: "Your password is set. You can now sign in with email and password.",
        });
      }
    } catch {
      reportError(
        undefined,
        "The password request could not be completed. Try again.",
      );
    } finally {
      setPending(undefined);
    }
  }

  function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get("password");
    const input = addPasswordSchema.safeParse({ token, password });
    if (!input.success || password !== fields.get("confirmation")) {
      setNotice({
        text: "Enter matching passwords of 8–128 characters and use a valid confirmation link.",
        error: true,
      });
      return;
    }
    void passwordRequest("password", input.data);
  }

  return (
    <main className="entry account-settings">
      <header className="account-settings-header">
        <Brand />
        <Link to="/onboarding">← Back to onboarding</Link>
      </header>
      <section
        className="entry-sheet account-settings-sheet"
        aria-labelledby="account-settings-title"
      >
        <h1 id="account-settings-title">Account settings</h1>
        <p className="account-settings-email">{email}</p>
        <NotificationSettings />
        <h2>Sign-in methods</h2>
        {!methods &&
          (loadFailed ? (
            <>
              <p role="alert">Sign-in methods could not be loaded.</p>
              <Button
                variant="outline"
                onClick={() => {
                  setLoadFailed(false);
                  setRevision((value) => value + 1);
                }}
              >
                Retry
              </Button>
            </>
          ) : (
            <p role="status" aria-busy="true">
              Loading sign-in methods…
            </p>
          ))}
        {feedback && (
          <p
            role={feedback.error ? "alert" : "status"}
            className={`entry-message${feedback.error ? "" : " sent"}`}
          >
            {feedback.text}
          </p>
        )}
        {methods && (
          <>
            {!methods.emailVerified && (
              <p className="account-settings-note">
                Verify your email before adding a sign-in method.
              </p>
            )}
            {!recent && (
              <div className="account-settings-note">
                <p>
                  Sign in again before adding a method. Then return to Account
                  settings.
                </p>
                <Button
                  variant="outline"
                  onClick={() => void signInAgain()}
                  disabled={Boolean(pending)}
                >
                  {pending === "sign-out" ? "Signing out…" : "Sign in again"}
                </Button>
              </div>
            )}
            <ul className="account-methods" aria-busy={Boolean(pending)}>
              {!methods.available.remoteGoogleOnly && (
                <li>
                  <div>
                    <strong>Email and password</strong>
                    <p>
                      {methods.connected.email
                        ? methods.available.email
                          ? "Password set"
                          : "Password set · unavailable"
                        : methods.available.email
                          ? "No password set"
                          : "Unavailable"}
                    </p>
                  </div>
                  {!methods.connected.email &&
                    methods.available.email &&
                    !token && (
                      <Button
                        variant="outline"
                        onClick={() => void passwordRequest("request")}
                        disabled={!canChange}
                      >
                        {pending === "request"
                          ? "Sending email…"
                          : "Set password"}
                      </Button>
                    )}
                </li>
              )}
              {providers
                .filter(
                  ({ id }) =>
                    !methods.available.remoteGoogleOnly || id === "google",
                )
                .map(({ id, label, logo }) => (
                  <li key={id}>
                    <div className="account-method-provider">
                      <img src={logo} width={22} height={22} alt="" />
                      <div>
                        <strong>{label}</strong>
                        <p>
                          {methods.connected[id]
                            ? methods.available[id]
                              ? "Connected"
                              : "Connected · unavailable"
                            : methods.available[id]
                              ? "Not connected"
                              : "Unavailable"}
                        </p>
                      </div>
                    </div>
                    {!methods.connected[id] && methods.available[id] && (
                      <Button
                        variant="outline"
                        disabled={!canChange}
                        onClick={() => void connect(id)}
                      >
                        {pending === id ? "Connecting…" : `Connect ${label}`}
                      </Button>
                    )}
                  </li>
                ))}
            </ul>
            {token && methods.available.email && !methods.connected.email && (
              <form className="account-password-form" onSubmit={savePassword}>
                <h3>Set your password</h3>
                <p id="account-password-hint">
                  Use 8–128 characters, including spaces if you like.
                </p>
                <fieldset disabled={!canChange}>
                  {[
                    { id: "password", label: "New password" },
                    { id: "confirmation", label: "Confirm password" },
                  ].map(({ id, label }) => (
                    <div className="entry-field" key={id}>
                      <label htmlFor={`account-${id}`}>{label}</label>
                      <div className="entry-control">
                        <InputControl
                          id={`account-${id}`}
                          name={id}
                          type="password"
                          autoComplete="new-password"
                          minLength={passwordLength.min}
                          maxLength={passwordLength.max}
                          aria-describedby="account-password-hint"
                          required
                        />
                      </div>
                    </div>
                  ))}
                  <Button type="submit">
                    {pending === "password"
                      ? "Saving password…"
                      : "Save password"}
                  </Button>
                  <Button variant="ghost" onClick={() => setToken(null)}>
                    Cancel
                  </Button>
                </fieldset>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
