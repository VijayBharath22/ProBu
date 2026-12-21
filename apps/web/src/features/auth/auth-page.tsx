import googleLogo from "./assets/google.png";
import githubLogo from "./assets/github.svg";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { InputControl } from "@/components/ui/input";
import { AgentNote, AuthLayout } from "./layout";
import {
  pages,
  passwordHint,
  useAuthForm,
  type Mode,
  type Outcome,
  type Submit,
} from "./forms";
import type { UseFormRegisterReturn } from "react-hook-form";

function Field({
  registration,
  label,
  hint,
  error,
  autoComplete,
  forgot,
}: {
  registration: UseFormRegisterReturn;
  label: string;
  hint?: string;
  error?: string;
  autoComplete: string;
  forgot?: boolean;
}) {
  const [visible, toggle] = useState(false);
  const id = registration.name;
  const secret = autoComplete.endsWith("password");
  return (
    <div className="entry-field">
      <label htmlFor={id}>{label}</label>
      {forgot && <Link to="../forgot-password">Forgot password?</Link>}
      <div className="entry-control">
        <Icon
          name={secret ? "lock" : id === "name" ? "user" : "mail"}
          size={17}
        />
        <InputControl
          {...registration}
          id={id}
          required
          autoComplete={autoComplete}
          type={
            secret && !visible ? "password" : id === "email" ? "email" : "text"
          }
          aria-invalid={!!error}
          aria-describedby={error || hint ? id + "-note" : undefined}
        />
        {secret && (
          <button
            type="button"
            aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
            onClick={() => toggle(!visible)}
          >
            <Icon name={visible ? "eye-off" : "eye"} size={18} />
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id={id + "-note"} role={error ? "alert" : undefined}>
          {error && <Icon name="circle-alert" size={14} />}
          {error || hint}
        </p>
      )}
    </div>
  );
}
const messages = {
  unavailable: "Development preview only. No changes were made or email sent.",
  mismatch: (
    <>
      That email and password don’t match. Check them and try again, or{" "}
      <Link to="../forgot-password">reset your password</Link>.
    </>
  ),
  expired: (
    <>
      This link has expired.{" "}
      <Link to="../forgot-password">Request a new link</Link>.
    </>
  ),
  error: "Something went wrong. Please try again.",
  sent: "If this address can receive a reset link, check its inbox in a few minutes.",
  verification:
    "Check your inbox for a verification link. If you already have an account, sign in or request another link.",
  resetComplete: "Your password was updated. Sign in with your new password.",
  rateLimited: "Too many attempts. Try again later.",
};
export function AuthPage({
  mode,
  submit,
  initial,
  preview = false,
  previewBusy = false,
  illustration,
  emailEnabled,
  googleOnly,
  publicDemo,
  providers,
  socialFeedback,
  connectionStatus,
  connectionPending = false,
  verifyLink = "/verify-email",
}: {
  mode: Mode;
  submit: Submit;
  initial?: Outcome;
  preview?: boolean;
  previewBusy?: boolean;
  illustration?: ReactNode;
  emailEnabled: boolean;
  googleOnly?: boolean;
  publicDemo?: boolean;
  providers: { name: "Google" | "GitHub"; action?: () => Promise<void> }[];
  socialFeedback?: string;
  connectionStatus?: ReactNode;
  connectionPending?: boolean;
  verifyLink?: string;
}) {
  const login = mode === "sign-in",
    signup = mode === "sign-up",
    reset = mode === "set-new-password";
  const [socialError, setSocialError] = useState(socialFeedback);
  const [socialBusy, setSocialBusy] = useState(false);
  async function startSocial(action: () => Promise<void>) {
    setSocialError(undefined);
    setSocialBusy(true);
    try {
      await action();
    } catch {
      setSocialError("Could not start social sign-in. Please try again.");
    } finally {
      setSocialBusy(false);
    }
  }
  const {
    form: {
      register,
      formState: { errors, isSubmitting },
    },
    feedback,
    onSubmit,
    clear,
  } = useAuthForm(mode, submit, initial);
  const busy = isSubmitting || previewBusy || socialBusy;
  const [note, title, description, action, pending] = pages[mode];
  return (
    <AuthLayout illustration={illustration}>
      <em>{note}</em>
      <h1>{title}</h1>
      <p>
        {googleOnly
          ? "Continue with Google to open your workspace."
          : description}
      </p>
      {connectionStatus}
      {publicDemo && (
        <p className="entry-caption">
          Public demo. Attachments and Vault are disabled. The app may take a
          minute to wake after a period of inactivity.
        </p>
      )}
      {feedback && (
        <div className={"entry-message " + feedback} role="alert">
          {preview && feedback !== "unavailable" && <strong>Preview · </strong>}
          {feedback === "unavailable" && !preview
            ? "Email authentication is currently unavailable."
            : messages[feedback]}
        </div>
      )}
      {socialError && (
        <div className="entry-message error" role="alert">
          {socialError}
        </div>
      )}
      {!emailEnabled ? (
        googleOnly ? null : (
          <p role="status">Email authentication is currently unavailable.</p>
        )
      ) : feedback === "verification" ? (
        <Link className="entry-secondary" to={verifyLink}>
          Request a verification link
        </Link>
      ) : feedback === "resetComplete" ||
        (feedback === "expired" && !preview) ? null : feedback === "sent" &&
        preview ? (
        <Link className="entry-secondary" to="../forgot-password">
          Resend link
        </Link>
      ) : (
        <form
          method="post"
          noValidate
          onChange={clear}
          onSubmit={
            busy || connectionPending ? (e) => e.preventDefault() : onSubmit
          }
        >
          <fieldset disabled={busy} aria-busy={busy}>
            {signup && (
              <Field
                registration={register("name")}
                label="Full name"
                autoComplete="name"
                error={errors.name?.message}
              />
            )}
            {!reset && (
              <Field
                registration={register("email")}
                label="Email"
                autoComplete={login || signup ? "username" : "email"}
                error={errors.email?.message}
              />
            )}
            {(login || signup || reset) && (
              <Field
                registration={register("password")}
                label={reset ? "New password" : "Password"}
                forgot={login}
                autoComplete={login ? "current-password" : "new-password"}
                hint={login ? undefined : passwordHint}
                error={errors.password?.message}
              />
            )}
            {reset && (
              <Field
                registration={register("confirmation")}
                label="Confirm new password"
                autoComplete="new-password"
                error={errors.confirmation?.message}
              />
            )}
            <Button
              className="entry-primary"
              type="submit"
              disabled={busy || connectionPending}
            >
              {busy && <span aria-hidden="true" className="entry-spinner" />}
              {busy ? pending : action + " →"}
            </Button>
          </fieldset>
          <span className="sr-only" role="status">
            {busy && <span aria-hidden="true" className="entry-spinner" />}
            {busy ? pending : ""}
          </span>
        </form>
      )}
      {(login || signup) && (
        <>
          {!googleOnly && (
            <small className="auth-providers-label">OR CONTINUE WITH</small>
          )}
          <div className="auth-providers">
            {providers
              .filter((p) => !googleOnly || p.action)
              .map((p) => (
                <button
                  key={p.name}
                  type="button"
                  disabled={!p.action || busy}
                  onClick={
                    p.action ? () => void startSocial(p.action!) : undefined
                  }
                  aria-describedby="provider-status"
                >
                  <img
                    src={p.name === "Google" ? googleLogo : githubLogo}
                    alt=""
                    width="18"
                    height="18"
                  />
                  {p.name}
                </button>
              ))}
          </div>
          <p id="provider-status" className="entry-caption">
            {preview
              ? "Development preview · Social sign-in unavailable"
              : connectionPending || providers.some((p) => p.action)
                ? ""
                : "Social sign-in is currently unavailable."}
          </p>
        </>
      )}
      <footer>
        {login ? "New to ProBu? " : signup ? "Already have an account? " : ""}
        <Link
          className={login && illustration ? "auth-account-link" : undefined}
          to={login ? "../sign-up" : "../sign-in"}
        >
          {login
            ? "Create an account →"
            : signup
              ? "Sign in →"
              : "← Back to sign in"}
        </Link>
      </footer>
      {login && <AgentNote />}
    </AuthLayout>
  );
}
