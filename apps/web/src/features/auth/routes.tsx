import { useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  type RouteObject,
} from "react-router";
import {
  accountSettingsPath,
  authCapabilitiesSchema,
  humanSessionProfileSchema,
  type AuthCapabilities,
} from "@probu/contracts";

import { Button } from "@/components/ui/button";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { sessionInvalid } from "../projects/api";
import { projectRoutes } from "../projects/routes";
import { SessionContext, useHumanSession } from "./session-context";
import { AuthPage } from "./auth-page";
import { AccountSettings } from "./account-settings";
import { authClient } from "./client";
import { AuthLayout } from "./layout";
import { RefinementActivity } from "./refinement-activity";
import type { Mode, Outcome, Submit } from "./forms";
import "./auth.css";

const verifyCallback = "/verify-email?checked=1";
const oauthError = "/sign-in?error=oauth";
const oauthFeedback = new Map([
  [
    "cancelled",
    "Sign-in was cancelled. Choose Google or GitHub to start again.",
  ],
  [
    "expired",
    "Your sign-in attempt expired or was interrupted. Start again in this tab.",
  ],
  [
    "exchange",
    "ProBu could not complete sign-in with the provider. Try again. If it keeps failing, check the provider credentials and callback URL in your OAuth settings.",
  ],
  ["email", "Use a provider account with a verified email address."],
]);

function SessionProjects({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
      }),
  );
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function SessionBoundary() {
  const session = authClient.useSession();
  const { pathname } = useLocation();
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    const invalidate = () => {
      setInvalid(true);
      void session.refetch().finally(() => setInvalid(false));
    };
    window.addEventListener(sessionInvalid, invalidate);
    return () => window.removeEventListener(sessionInvalid, invalidate);
  }, [session.refetch]);
  const lastPath = useRef(pathname);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!session.isPending && !session.error) setChecked(true);
  }, [session.isPending, session.error]);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (
      pathname === "/" ||
      pathname === "/onboarding" ||
      pathname.startsWith("/projects/")
    ) {
      void session.refetch();
    }
  }, [pathname, session.refetch]);
  const profile = session.data
    ? humanSessionProfileSchema.safeParse(session.data.user)
    : null;
  const illustration =
    pathname === "/sign-in" ? <RefinementActivity /> : undefined;
  if ((session.isPending && !checked) || invalid) {
    return (
      <AuthLayout illustration={illustration}>
        <p role="status" aria-busy="true">
          Checking your session…
        </p>
      </AuthLayout>
    );
  }
  if (session.error || profile?.success === false) {
    return (
      <AuthLayout illustration={illustration}>
        <h1>ProBu is unavailable</h1>
        <p role="alert">Your session could not be checked. Try again.</p>
        <Button type="button" onClick={() => void session.refetch()}>
          Retry
        </Button>
      </AuthLayout>
    );
  }
  return (
    <SessionContext.Provider
      value={{ profile: profile?.data ?? null, refresh: session.refetch }}
    >
      <SessionProjects key={profile?.data?.email ?? "guest"}>
        <Outlet />
      </SessionProjects>
    </SessionContext.Provider>
  );
}

function LiveAccountSettings() {
  const { profile, refresh } = useHumanSession();
  if (!profile) return <Navigate replace to="/sign-in" />;
  return (
    <AccountSettings
      key={profile.email}
      email={profile.email}
      refreshSession={refresh}
    />
  );
}

function useCapabilities() {
  const [value, setValue] = useState<AuthCapabilities>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth-capabilities", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setValue(authCapabilitiesSchema.parse(await response.json()));
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);
  return {
    value,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt(attempt + 1);
    },
  };
}

function authOutcome(
  error: { code?: string; status?: number },
  mode: Mode,
): Outcome {
  if (error.status === 429) return "rateLimited";
  if (error.status === 503) return "unavailable";
  if (error.code === "EMAIL_NOT_VERIFIED") return "verification";
  if (error.code === "INVALID_TOKEN") return "expired";
  if (mode === "sign-in" && error.code === "INVALID_EMAIL_OR_PASSWORD")
    return "mismatch";
  return "error";
}

function CredentialScreen({ mode }: { mode: Mode }) {
  const { profile, refresh } = useHumanSession();
  const location = useLocation();
  const navigate = useNavigate();
  const capabilities = useCapabilities();
  const [linkToken] = useState(() =>
    mode === "set-new-password"
      ? new URLSearchParams(location.hash.slice(1)).get("token")
      : null,
  );

  useEffect(() => {
    if (mode === "set-new-password" && (location.hash || location.search)) {
      void navigate("/set-new-password", { replace: true });
    }
  }, [mode, location.hash, location.search, navigate]);

  if (profile && (mode === "sign-in" || mode === "sign-up"))
    return <Navigate replace to="/onboarding" />;
  const illustration = mode === "sign-in" ? <RefinementActivity /> : undefined;
  if (!capabilities.value) {
    return (
      <AuthLayout illustration={illustration}>
        {capabilities.failed ? (
          <>
            <p role="alert">Sign-in options could not be loaded.</p>
            <Button type="button" onClick={capabilities.retry}>
              Retry
            </Button>
          </>
        ) : (
          <p role="status" aria-busy="true">
            Loading sign-in options…
          </p>
        )}
      </AuthLayout>
    );
  }

  const submit: Submit = async (current, values) => {
    if (current === "sign-in") {
      const { error } = await authClient.signIn.email({
        email: values.email!,
        password: values.password!,
        rememberMe: true,
      });
      if (error) return authOutcome(error, current);
      await refresh();
      return undefined;
    }
    if (current === "sign-up") {
      const { error } = await authClient.signUp.email({
        name: values.name!,
        email: values.email!,
        password: values.password!,
        callbackURL: verifyCallback,
      });
      return error ? authOutcome(error, current) : "verification";
    }
    if (current === "forgot-password") {
      const { error } = await authClient.requestPasswordReset({
        email: values.email!,
        redirectTo: "/set-new-password",
      });
      return error ? authOutcome(error, current) : "sent";
    }
    if (!linkToken) return "expired";
    const { error } = await authClient.resetPassword({
      token: linkToken,
      newPassword: values.password!,
    });
    if (error) return authOutcome(error, current);
    await refresh();
    return "resetComplete";
  };

  async function social(provider: "google" | "github") {
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: "/onboarding",
      errorCallbackURL: oauthError,
    });
    if (error) throw new Error("Social sign-in failed.");
  }

  const query = new URLSearchParams(location.search);
  const socialFeedback =
    mode === "sign-in" && query.get("error") === "oauth"
      ? (oauthFeedback.get(query.get("feedback") ?? "") ??
        "Social sign-in could not be completed. If you already have a ProBu account, use your original sign-in method.")
      : undefined;
  if (
    capabilities.value.remoteGoogleOnly &&
    mode !== "sign-in" &&
    mode !== "sign-up"
  )
    return <Navigate replace to="/sign-in" />;
  return (
    <AuthPage
      mode={mode}
      illustration={illustration}
      initial={
        mode === "set-new-password" && !linkToken ? "expired" : undefined
      }
      submit={submit}
      emailEnabled={capabilities.value.email}
      googleOnly={capabilities.value.remoteGoogleOnly}
      publicDemo={capabilities.value.publicDemo}
      socialFeedback={socialFeedback}
      providers={[
        {
          name: "Google",
          action: capabilities.value.google
            ? () => social("google")
            : undefined,
        },
        {
          name: "GitHub",
          action: capabilities.value.github
            ? () => social("github")
            : undefined,
        },
      ]}
    />
  );
}

function VerificationScreen() {
  const { search } = useLocation();
  const query = new URLSearchParams(search);
  const confirmed = query.get("checked") === "1" && !query.has("error");
  const failed = query.has("error");
  const capabilities = useCapabilities();
  const [state, setState] = useState<
    "idle" | "busy" | "accepted" | "error" | "rateLimited"
  >("idle");
  return (
    <AuthLayout>
      <h1>{confirmed ? "Email verified" : "Verify your email"}</h1>
      {failed && (
        <p role="alert">
          This link is invalid or has expired. Request a new one below.
        </p>
      )}
      {confirmed ? (
        <p>You can now sign in.</p>
      ) : (
        <>
          {capabilities.value?.email ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const email = new FormData(event.currentTarget).get("email");
                if (typeof email !== "string" || state === "busy") return;
                setState("busy");
                try {
                  const { error } = await authClient.sendVerificationEmail({
                    email,
                    callbackURL: verifyCallback,
                  });
                  setState(
                    error
                      ? error.status === 429
                        ? "rateLimited"
                        : "error"
                      : "accepted",
                  );
                } catch {
                  setState("error");
                }
              }}
            >
              <fieldset disabled={state === "busy"}>
                <label htmlFor="verify-address">Email</label>
                <input
                  className="entry-verify-input"
                  id="verify-address"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                />
                <Button type="submit" className="entry-primary">
                  {state === "busy"
                    ? "Requesting…"
                    : "Request verification link"}
                </Button>
              </fieldset>
            </form>
          ) : capabilities.failed ? (
            <Button onClick={capabilities.retry}>Retry</Button>
          ) : (
            <p role="status">
              {capabilities.value
                ? "Verification email is currently unavailable."
                : "Checking verification availability…"}
            </p>
          )}
          {state === "accepted" && (
            <p role="status">
              If the address needs verification, check its inbox in a few
              minutes.
            </p>
          )}
          {state === "error" && (
            <p role="alert">The request could not be completed. Try again.</p>
          )}
          {state === "rateLimited" && (
            <p role="alert">Too many attempts. Try again later.</p>
          )}
        </>
      )}
      <footer>
        <Link to="/sign-in">← Back to sign in</Link>
      </footer>
    </AuthLayout>
  );
}

function VaultReauthenticated() {
  useEffect(() => {
    const ok =
      new URLSearchParams(window.location.search).get("result") !== "failed";
    window.opener?.postMessage(
      { probuVaultReauth: true, ok },
      window.location.origin,
    );
  }, []);
  return (
    <AuthLayout>
      <h1>Vault sign-in</h1>
      <p>Return to your Vault tab to continue.</p>
    </AuthLayout>
  );
}

export const liveRoutes: RouteObject = {
  Component: SessionBoundary,
  children: [
    ...projectRoutes,
    { path: "/vault-reauthenticated", Component: VaultReauthenticated },
    { path: accountSettingsPath, Component: LiveAccountSettings },
    { path: "/verify-email", Component: VerificationScreen },
    ...(
      ["sign-in", "sign-up", "forgot-password", "set-new-password"] as const
    ).map((mode) => ({
      path: "/" + mode,
      element: <CredentialScreen key={mode} mode={mode} />,
    })),
    {
      path: "*",
      element: (
        <AuthLayout>
          <h1>Page not found</h1>
          <Link to="/">Back to ProBu</Link>
        </AuthLayout>
      ),
    },
  ],
};
