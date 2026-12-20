import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LiveAgents } from "../agents/agent-live";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { Project } from "@probu/contracts";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Paper } from "@/components/ui/paper";
import { projectApi, projectError, projectKey, projectListKey } from "./api";
import { ProjectFields, projectFormData } from "./entry";
import { invitationLink } from "./invite-intent";

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const formatDate = (value: string) => date.format(new Date(value));

export function Members({ project }: { project: Project }) {
  return (
    <Paper
      as="section"
      edge="cut"
      tilt={false}
      className="workspace-page agents-page"
      key={project.id}
    >
      <h1>Members</h1>
      <Tabs defaultValue="people">
        <TabsList aria-label="Project members" variant="line">
          <TabsTrigger value="people">People</TabsTrigger>
          <TabsTrigger value="agents">AI Agents</TabsTrigger>
        </TabsList>
        <TabsContent value="people">
          <People project={project} />
        </TabsContent>
        <TabsContent value="agents">
          <LiveAgents projectId={project.id} />
        </TabsContent>
      </Tabs>
    </Paper>
  );
}

function People({ project }: { project: Project }) {
  const { id } = project;
  const query = useQueryClient();
  const memberList = useQuery({
    queryKey: [...projectKey(id), "related", "members"],
    queryFn: ({ signal }) => projectApi.members(id, signal),
  });
  const invitationsKey = [...projectKey(id), "related", "invitations"];
  const invitations = useQuery({
    queryKey: invitationsKey,
    queryFn: ({ signal }) => projectApi.invitations(id, signal),
  });
  const [issued, setIssued] = useState<{
    url: string;
    expiresAt: string;
  } | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const linkInput = useRef<HTMLInputElement>(null);

  async function change(invitationId?: string) {
    if (working) return;
    setWorking(invitationId ?? "issue");
    setStatus("");
    setError("");
    try {
      if (invitationId) {
        await projectApi.revoke(id, invitationId);
        setIssued(null);
        setStatus("Invitation revoked.");
      } else {
        const invitation = await projectApi.issue(id);
        setIssued({
          url: invitationLink(invitation.code),
          expiresAt: invitation.expiresAt,
        });
      }
      await query.invalidateQueries({ queryKey: invitationsKey });
    } catch (failure) {
      const code = projectError(failure);
      if (code === "PROJECT_NOT_FOUND")
        void query.invalidateQueries({ queryKey: projectKey(id) });
      setError(
        code === "RATE_LIMITED"
          ? "Too many requests. Try again in a minute."
          : "Could not update the invitations. Try again.",
      );
    } finally {
      setWorking(null);
    }
  }

  async function copy() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.url);
      setStatus("Invitation link copied.");
    } catch {
      linkInput.current?.select();
      setStatus("Link selected. Copy it with your keyboard or device menu.");
    }
  }

  return (
    <div className="project-sections">
      <Paper
        as="section"
        edge="cut"
        tilt={false}
        className="workspace-page project-sheet"
      >
        <h2>People</h2>
        {memberList.isPending && <p role="status">Loading members…</p>}
        {memberList.isError && (
          <p role="alert">
            Members could not be loaded.{" "}
            <Button variant="link" onClick={() => void memberList.refetch()}>
              Retry
            </Button>
          </p>
        )}
        {!memberList.isError && memberList.data && (
          <ul className="project-list">
            {memberList.data.map((member) => (
              <li key={member.id}>
                <Avatar size="sm">
                  {member.image && (
                    <AvatarImage
                      src={member.image}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <AvatarFallback tone="teal">
                    {member.name.trim()[0]?.toUpperCase() ?? "?"}
                  </AvatarFallback>
                </Avatar>
                <strong>{member.name}</strong>
                <span>Joined {formatDate(member.joinedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Paper>
      <Paper
        as="section"
        edge="cut"
        tilt={false}
        className="workspace-page project-sheet"
      >
        <h2>Invitations</h2>
        <p>Share one link with your team. It expires after 7 days.</p>
        <div className="project-actions">
          <Button disabled={Boolean(working)} onClick={() => void change()}>
            {working === "issue" ? "Creating…" : "Create invitation"}
          </Button>
        </div>
        {issued && (
          <div className="project-fields">
            <label htmlFor="created-project-invitation">Invitation link</label>
            <input
              id="created-project-invitation"
              ref={linkInput}
              readOnly
              value={issued.url}
            />
            <div className="project-actions">
              <Button variant="outline" onClick={() => void copy()}>
                Copy link
              </Button>
              <span>
                Expires {formatDate(issued.expiresAt)}. Copy before leaving this
                page.
              </span>
            </div>
          </div>
        )}
        <p role="status">{status}</p>
        {error && <p role="alert">{error}</p>}
        {invitations.isPending && <p role="status">Loading invitations…</p>}
        {invitations.isError && (
          <p role="alert">
            Invitations could not be loaded.{" "}
            <Button variant="link" onClick={() => void invitations.refetch()}>
              Retry
            </Button>
          </p>
        )}
        {!invitations.isError &&
          invitations.data &&
          (invitations.data.length ? (
            <ul className="project-list">
              {invitations.data.map((invite) => (
                <li key={invite.id}>
                  <div>
                    <strong>Created by {invite.createdBy}</strong>
                    <p>
                      {invite.status === "active"
                        ? "Expires"
                        : invite.status === "expired"
                          ? "Expired"
                          : "Revoked"}{" "}
                      {formatDate(invite.revokedAt ?? invite.expiresAt)}
                    </p>
                  </div>
                  {invite.status === "active" && (
                    <Button
                      variant="outline"
                      disabled={Boolean(working)}
                      onClick={() => void change(invite.id)}
                    >
                      {working === invite.id
                        ? "Revoking…"
                        : "Revoke invitation"}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>No invitations yet.</p>
          ))}
      </Paper>
    </div>
  );
}

export function ProjectSettings({ project }: { project: Project }) {
  const query = useQueryClient();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [leaveError, setLeaveError] = useState("");
  const [reload, setReload] = useState(false);
  const [editing, setEditing] = useState(project);

  async function save(form: HTMLFormElement) {
    const details = projectFormData(form);
    if (!details.success) {
      setError("Enter a project name and check the project details.");
      return;
    }
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const updated = await projectApi.update(
        project.id,
        details.data,
        editing.version,
      );
      query.setQueryData(projectKey(project.id), updated);
      await query.invalidateQueries({ queryKey: projectListKey });
      setEditing(updated);
      setStatus("Project details saved.");
    } catch (failure) {
      const code = projectError(failure);
      if (code === "PROJECT_VERSION_CONFLICT") {
        setReload(true);
        setError(
          "Project details changed while you were editing. Load the latest details before saving.",
        );
      } else {
        if (code === "PROJECT_NOT_FOUND")
          void query.invalidateQueries({ queryKey: projectKey(project.id) });
        setError("Could not save project details. Try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function latest() {
    setSaving(true);
    try {
      const current = await query.fetchQuery({
        queryKey: projectKey(project.id),
        queryFn: ({ signal }) => projectApi.get(project.id, signal),
      });
      setEditing(current);
      setReload(false);
      setError("");
    } catch {
      setError("Could not load the latest project details. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function leave() {
    setLeaving(true);
    setLeaveError("");
    try {
      await projectApi.leave(project.id);
      await query.cancelQueries({ queryKey: projectKey(project.id) });
      query.removeQueries({ queryKey: projectKey(project.id) });
      await query.invalidateQueries({
        queryKey: projectListKey,
        refetchType: "none",
      });
      await navigate("/", { replace: true });
    } catch (failure) {
      const code = projectError(failure);
      if (code === "PROJECT_NOT_FOUND")
        void query.invalidateQueries({ queryKey: projectKey(project.id) });
      setLeaveError(
        code === "FINAL_PROJECT_MEMBER"
          ? "You’re the last member. Another human must join before you can leave."
          : "Could not leave the project. Try again.",
      );
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className="project-sections">
      <Paper
        as="section"
        edge="cut"
        tilt={false}
        className="workspace-page project-sheet"
      >
        <h1>Project settings</h1>
        <form
          className="project-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving && !reload) void save(event.currentTarget);
          }}
        >
          <fieldset disabled={saving}>
            <ProjectFields key={editing.version} details={editing} />
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <p role="status">{status}</p>
          {reload ? (
            <Button
              variant="outline"
              type="button"
              disabled={saving}
              onClick={() => void latest()}
            >
              Load latest details
            </Button>
          ) : (
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save project details"}
            </Button>
          )}
        </form>
      </Paper>
      <Paper
        as="section"
        edge="cut"
        tilt={false}
        className="workspace-page project-sheet"
      >
        <h2>Leave project</h2>
        <p>
          You’ll lose access to this workspace. To rejoin, ask for a fresh
          invitation.
        </p>
        <div className="project-actions">
          <Dialog
            open={dialog}
            onOpenChange={(open) => {
              if (!leaving) {
                setDialog(open);
                setLeaveError("");
              }
            }}
          >
            <DialogTrigger asChild>
              <Button variant="outline">Leave project</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Leave {project.name}?</DialogTitle>
              <DialogDescription>
                You’ll lose access immediately after leaving.
              </DialogDescription>
              {leaveError && <p role="alert">{leaveError}</p>}
              <div className="project-actions">
                <Button
                  variant="outline"
                  disabled={leaving}
                  onClick={() => setDialog(false)}
                >
                  Cancel
                </Button>
                <Button disabled={leaving} onClick={() => void leave()}>
                  {leaving ? "Leaving…" : "Leave project"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </Paper>
    </div>
  );
}
