import { useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  projectColors,
  projectDetailsSchema,
  projectIcons,
  type ProjectDetails,
} from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
import { AuthLayout } from "../auth/layout";
import { useProjectSignOut } from "./use-project-sign-out";
import { useHumanSession } from "../auth/session-context";
import { Onboarding } from "../onboarding/onboarding";
import {
  captureInvitation,
  parseInvitation,
  readInvitation,
  storeInvitation,
} from "./invite-intent";
import { projectApi, projectError, projectListKey } from "./api";

export const overviewPath = (id: string) =>
  "/projects/" + encodeURIComponent(id) + "/overview";
export const useProjects = () =>
  useQuery({
    queryKey: projectListKey,
    queryFn: ({ signal }) => projectApi.list(signal),
  });

export function EntryStatus({
  title,
  retry,
  back,
}: {
  title: string;
  retry?: () => void;
  back?: boolean;
}) {
  return (
    <main className="workspace-entry">
      <Paper edge="cut" tilt={false} className="workspace-page project-sheet">
        <h1>{title}</h1>
        {retry && (
          <Button type="button" onClick={retry}>
            Try again
          </Button>
        )}
        {back && (
          <Button variant="link" asChild>
            <Link to="/">Back to your projects</Link>
          </Button>
        )}
      </Paper>
    </main>
  );
}

export function ProjectEntry() {
  const { profile } = useHumanSession();
  if (!profile) return <Navigate replace to="/sign-in" />;
  if (readInvitation()) return <Navigate replace to="/join" />;
  return <ProjectLanding />;
}

function ProjectLanding() {
  const list = useProjects();
  if (list.isPending) return <EntryStatus title="Opening your projects…" />;
  if (list.isError)
    return (
      <EntryStatus
        title="Your projects could not be loaded"
        retry={() => void list.refetch()}
      />
    );
  const id = list.data.lastProjectId ?? list.data.projects[0]?.id;
  return id ? <Navigate replace to={overviewPath(id)} /> : <ManageProjects />;
}

export function ProjectFields({ details }: { details?: ProjectDetails }) {
  const id = useId();
  return (
    <div className="project-fields">
      <label htmlFor={id + "-name"}>Project name</label>
      <input
        id={id + "-name"}
        name="name"
        autoComplete="off"
        placeholder="Untitled project"
        maxLength={80}
        defaultValue={details?.name}
        required
      />
      <label htmlFor={id + "-description"}>Description (optional)</label>
      <textarea
        id={id + "-description"}
        name="description"
        maxLength={500}
        rows={3}
        defaultValue={details?.description}
      />
      <div className="project-appearance">
        <div>
          <label htmlFor={id + "-icon"}>Icon</label>
          <select
            id={id + "-icon"}
            name="icon"
            defaultValue={details?.icon ?? "square"}
          >
            {projectIcons.map((icon, index) => (
              <option value={icon} key={icon}>
                {["Square", "Book", "Folder", "Sparkles"][index]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={id + "-color"}>Color</label>
          <select
            id={id + "-color"}
            name="color"
            defaultValue={details?.color ?? "teal"}
          >
            {projectColors.map((color) => (
              <option key={color} value={color}>
                {color[0]!.toUpperCase() + color.slice(1)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

export function projectFormData(form: HTMLFormElement) {
  return projectDetailsSchema.safeParse(Object.fromEntries(new FormData(form)));
}

function CreateProject() {
  const navigate = useNavigate();
  const query = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);

  async function create(form: HTMLFormElement) {
    const details = projectFormData(form);
    if (!details.success) {
      setError("Enter a project name and check the project details.");
      return;
    }
    const fingerprint = JSON.stringify(details.data);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const project = await projectApi.create(
        details.data,
        attempt.current.key,
      );
      void query.invalidateQueries({ queryKey: projectListKey });
      await navigate(overviewPath(project.id), { replace: true });
    } catch (failure) {
      const conflict = projectError(failure) === "CREATION_KEY_CONFLICT";
      if (conflict) attempt.current = null;
      setError(
        conflict
          ? "That creation request is no longer available. Try again."
          : "The project could not be created. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="project-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void create(event.currentTarget);
      }}
    >
      <fieldset disabled={busy}>
        <ProjectFields />
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <Button className="entry-primary" type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create project →"}
      </Button>
    </form>
  );
}

function PasteInvitation() {
  const navigate = useNavigate();
  const [error, setError] = useState(false);
  return (
    <form
      className="project-form"
      onSubmit={(event) => {
        event.preventDefault();
        const code = parseInvitation(
          String(new FormData(event.currentTarget).get("invitation") ?? ""),
        );
        if (!code) {
          setError(true);
          return;
        }
        storeInvitation(code);
        void navigate("/join");
      }}
      onChange={() => setError(false)}
    >
      <label htmlFor="project-invitation-input">Invite link or code</label>
      <input
        id="project-invitation-input"
        name="invitation"
        autoComplete="off"
        maxLength={2048}
        required
      />
      {error && <p role="alert">Enter a ProBu invitation link or code.</p>}
      <Button className="entry-secondary" type="submit">
        Continue →
      </Button>
    </form>
  );
}

export function ManageProjects() {
  const { profile } = useHumanSession();
  const list = useProjects();
  const { signOut, busy, failed } = useProjectSignOut();
  if (!profile) return <Navigate replace to="/sign-in" />;

  const back = list.data?.lastProjectId ?? list.data?.projects[0]?.id;
  return (
    <Onboarding
      profile={profile}
      create={<CreateProject />}
      join={<PasteInvitation />}
      back={back ? overviewPath(back) : undefined}
      signOut={() => void signOut()}
      signingOut={busy}
      signOutFailed={failed}
    />
  );
}

export function JoinProject() {
  const { profile } = useHumanSession();
  const location = useLocation();
  const navigate = useNavigate();
  const query = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState(readInvitation);

  useEffect(() => {
    if (
      location.hash &&
      captureInvitation(
        new URL(
          location.pathname + location.search + location.hash,
          window.location.origin,
        ),
      )
    ) {
      setCode(readInvitation());
      void navigate("/join", { replace: true });
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  if (location.hash) return <EntryStatus title="Opening invitation…" />;
  if (!profile) return <Navigate replace to="/sign-in" />;

  async function accept() {
    if (!code || busy) return;
    setBusy(true);
    setError("");
    try {
      const project = await projectApi.accept(code);
      storeInvitation(null);
      void query.invalidateQueries({ queryKey: projectListKey });
      await navigate(overviewPath(project.id), { replace: true });
    } catch (failure) {
      const issue = projectError(failure);
      if (
        issue === "INVITATION_UNAVAILABLE" ||
        issue === "INVALID_PROJECT_INPUT"
      ) {
        storeInvitation(null);
        setCode(null);
        setError(
          "This invitation is unavailable. Ask a teammate for a new link.",
        );
      } else {
        setError(
          issue === "RATE_LIMITED"
            ? "Too many attempts. Wait a minute and try again."
            : "The project could not be joined. Try again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <h1>Join a project</h1>
      {code && (
        <p>
          Continue as {profile.name} ({profile.email}) to accept this
          invitation.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!code && !error && (
        <p>Open an invitation link or paste a code to continue.</p>
      )}
      <div className="project-actions">
        {code && (
          <Button type="button" onClick={() => void accept()} disabled={busy}>
            {busy ? "Joining…" : "Join project"}
          </Button>
        )}
        <Button variant="link" asChild>
          <Link to="/onboarding/manage" onClick={() => storeInvitation(null)}>
            {code ? "Cancel" : "Enter an invitation"}
          </Link>
        </Button>
      </div>
    </AuthLayout>
  );
}
