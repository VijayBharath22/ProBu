import { clearPresentations } from "../notifications/presentation-store";
import { notificationWorker } from "../notifications/client";
import { NotificationOpen } from "../notifications/open";
import { AccountRealtime } from "../notifications/account-realtime";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, frontendCallback } from "@/lib/api";
import { useApiReadiness } from "./readiness";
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
import { ProjectEntry } from "../projects/entry";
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

type ObservedSession = ReturnType<typeof authClient.useSession>;

function SessionObserver({
  update,
}: {
  update: (session: ObservedSession) => void;
}) {
  const session = authClient.useSession();
  useEffect(() => update(session), [session, update]);
  return null;
}

const returnKey = "probu:protected-return";
function protectedDestination(path: unknown) {
  return typeof path === "string" &&
    /^\/(?:projects\/|account\/settings(?:$|[?#])|notifications\/open\/[a-f0-9-]{36}(?:$|[?#])|onboarding\/manage(?:$|[?#]))/.test(
      path,
    ) &&
    !path.includes("\\")
    ? path
    : null;
}

function SessionBoundary() {
  const api = useApiReadiness();
  const [session, setSession] = useState<ObservedSession>();
  const location = useLocation();
  const { pathname } = location;
  const [invalid, setInvalid] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    profile: ReturnType<typeof humanSessionProfileSchema.parse> | null;
  }>();
  const refetch = session?.refetch;
  const refresh = useCallback(async () => {
    await refetch?.();
  }, [refetch]);
  useEffect(() => {
    const invalidate = () => {
      setConfirmed(undefined);
      setInvalid(true);
      void refresh().finally(() => setInvalid(false));
    };
    window.addEventListener(sessionInvalid, invalidate);
    return () => window.removeEventListener(sessionInvalid, invalidate);
  }, [refresh]);
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (
      pathname === "/" ||
      pathname === "/onboarding" ||
      pathname.startsWith("/projects/")
    ) {
      void refresh();
    }
  }, [pathname, refresh]);
  const parsed = session?.data
    ? humanSessionProfileSchema.safeParse(session.data.user)
    : null;
  const data = session?.data;
  const sessionError = session?.error;
  const pending = session?.isPending ?? true;
  useEffect(() => {
    if (pending || sessionError) return;
    const result = data ? humanSessionProfileSchema.safeParse(data.user) : null;
    if (result?.success === false) return;
    setConfirmed({ profile: result?.data ?? null });
  }, [data, pending, sessionError]);

  useEffect(() => {
    if (pending || sessionError) return;
    const id = data?.user.id;
    const previous = document.documentElement.dataset.probuAccount;
    if (!id || (previous && previous !== id)) {
      void clearPresentations().catch(() => {});
      if ("serviceWorker" in navigator)
        void navigator.serviceWorker
          .getRegistration()
          .then((registration) =>
            registration?.active?.postMessage({ v: 1, clear: true }),
          )
          .catch(() => {});
    }
    if (id) {
      document.documentElement.dataset.probuAccount = id;
      if (previous !== id && "serviceWorker" in navigator)
        void notificationWorker().catch(() => {});
    } else delete document.documentElement.dataset.probuAccount;
  }, [data?.user.id, pending, sessionError]);
  const checkFailed = Boolean(sessionError || parsed?.success === false);
  const profile = invalid
    ? null
    : checkFailed
      ? (confirmed?.profile ?? null)
      : (parsed?.data ?? null);
  const checking = invalid || (!confirmed && pending);
  const publicPage =
    pathname === "/" ||
    [
      "/sign-in",
      "/sign-up",
      "/forgot-password",
      "/verify-email",
      "/set-new-password",
      "/vault-reauthenticated",
    ].includes(pathname);
  const resume =
    profile && pathname === "/onboarding"
      ? protectedDestination(sessionStorage.getItem(returnKey))
      : null;
  useEffect(() => {
    if (resume) sessionStorage.removeItem(returnKey);
  }, [resume]);
  const destination = protectedDestination(
    pathname + location.search + location.hash,
  );

  let body = <Outlet />;
  if (resume) body = <Navigate to={resume} replace />;
  else if (!publicPage && !profile && (checking || checkFailed)) {
    body = (
      <AuthLayout>
        <p role="status">
          {checkFailed || api.phase === "unavailable"
            ? "Your session could not be checked."
            : "Connecting to ProBu…"}
        </p>
        {(checkFailed || api.phase === "unavailable") && (
          <Button
            type="button"
            onClick={api.phase === "ready" ? () => void refresh() : api.retry}
          >
            Try again
          </Button>
        )}
      </AuthLayout>
    );
  } else if (!publicPage && !profile && destination) {
    body = <Navigate to="/sign-in" replace state={{ destination }} />;
  }

  return (
    <SessionContext.Provider
      value={{
        profile,
        refresh,
        checking,
        checkFailed,
        apiPhase: api.phase,
        retryApi: api.retry,
      }}
    >
      {api.phase === "ready" && <SessionObserver update={setSession} />}
      <SessionProjects key={profile?.id ?? "guest"}>
        {profile ? (
          <AccountRealtime
            viewerId={profile.id}
            active={!checkFailed && !checking}
          >
            {body}
          </AccountRealtime>
        ) : (
          body
        )}
      </SessionProjects>
    </SessionContext.Provider>
  );
}

function Home() {
  const { profile } = useHumanSession();
  return profile ? <ProjectEntry /> : <CredentialScreen mode="sign-in" />;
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
  const { apiPhase } = useHumanSession();
  const [value, setValue] = useState<AuthCapabilities>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (apiPhase !== "ready") return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12_000),
    ]);
    void apiFetch("/api/auth-capabilities", { signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setValue(authCapabilitiesSchema.parse(await response.json()));
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [apiPhase, attempt]);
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
  const { profile, refresh, apiPhase, retryApi, checking, checkFailed } =
    useHumanSession();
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

  const illustration = mode === "sign-in" ? <RefinementActivity /> : undefined;
  const blocked =
    apiPhase !== "ready" ||
    !capabilities.value ||
    Boolean(checking || checkFailed);
  const failed =
    apiPhase === "unavailable" || capabilities.failed || checkFailed;
  const [showConnection, setShowConnection] = useState(false);
  useEffect(() => {
    if (!blocked) return;
    const timer = setTimeout(() => setShowConnection(true), 1_000);
    return () => clearTimeout(timer);
  }, [blocked]);
  function retry() {
    if (apiPhase !== "ready") retryApi?.();
    if (capabilities.failed) capabilities.retry();
    if (checkFailed) void refresh();
  }

  const destination = protectedDestination(location.state?.destination);
  if (profile && (mode === "sign-in" || mode === "sign-up"))
    return <Navigate replace to={destination ?? "/onboarding"} />;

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
        callbackURL: frontendCallback(verifyCallback),
      });
      return error ? authOutcome(error, current) : "verification";
    }
    if (current === "forgot-password") {
      const { error } = await authClient.requestPasswordReset({
        email: values.email!,
        redirectTo: frontendCallback("/set-new-password"),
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
    if (destination) sessionStorage.setItem(returnKey, destination);
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: frontendCallback("/onboarding"),
      errorCallbackURL: frontendCallback(oauthError),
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
    capabilities.value?.remoteGoogleOnly &&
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
      emailEnabled={capabilities.value?.email ?? true}
      connectionPending={blocked}
      connectionStatus={
        (failed || (blocked && showConnection)) && (
          <div className="entry-caption">
            <p role="status">
              {failed ? "ProBu could not connect yet." : "Connecting to ProBu…"}
            </p>
            {failed && (
              <Button type="button" variant="ghost" onClick={retry}>
                Try again
              </Button>
            )}
          </div>
        )
      }
      googleOnly={capabilities.value?.remoteGoogleOnly}
      publicDemo={capabilities.value?.publicDemo}
      socialFeedback={socialFeedback}
      providers={[
        {
          name: "Google",
          action:
            !blocked && capabilities.value?.google
              ? () => social("google")
              : undefined,
        },
        {
          name: "GitHub",
          action:
            !blocked && capabilities.value?.github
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
                    callbackURL: frontendCallback(verifyCallback),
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
    { index: true, Component: Home },
    ...projectRoutes.filter((route) => !route.index),
    { path: "/vault-reauthenticated", Component: VaultReauthenticated },
    { path: accountSettingsPath, Component: LiveAccountSettings },
    { path: "/notifications/open/:deliveryId", Component: NotificationOpen },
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
