import { accountSettingsPath, type HumanProfile } from "@probu/contracts";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Brand, AgentNote } from "../auth/layout";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { Archive, ProjectForm } from "./controls";
import "./onboarding.css";

export function Onboarding({
  profile,
  signOut,
  signingOut,
  signOutFailed,
  create,
  join,
  back,
}: {
  profile: HumanProfile;
  signOut: () => void;
  signingOut?: boolean;
  signOutFailed?: boolean;
  create?: ReactNode;
  join?: ReactNode;
  back?: string;
}) {
  return (
    <OnboardingLayout
      name={profile.name}
      account={
        <span className="onboarding-account">
          {profile.image ? (
            <img
              src={profile.image}
              alt=""
              referrerPolicy="no-referrer"
              width={28}
              height={28}
            />
          ) : (
            <span className="onboarding-initial" aria-hidden="true">
              {Array.from(profile.name)[0]?.toUpperCase() ?? "?"}
            </span>
          )}
          <span>
            {profile.name} · {profile.email}
          </span>
          <span className="onboarding-account-actions">
            {back && (
              <Button variant="link" asChild>
                <Link to={back}>Back to workspace</Link>
              </Button>
            )}
            <Button variant="link" asChild>
              <Link to={accountSettingsPath}>Account settings</Link>
            </Button>
            <Button
              variant="link"
              className="onboarding-sign-out"
              type="button"
              onClick={signOut}
              disabled={signingOut}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </Button>
          </span>
        </span>
      }
      notice={
        signOutFailed ? (
          <p role="alert">Sign-out could not be confirmed. Try again.</p>
        ) : null
      }
      create={create ?? <ProjectForm />}
      join={join ?? <ProjectForm join />}
      live={Boolean(create)}
      archive={<Archive />}
      availability="Archive import is currently unavailable."
    />
  );
}

export function OnboardingLayout({
  name,
  account,
  notice,
  availability,
  create,
  join,
  archive,
  live = false,
}: {
  name: string;
  account: ReactNode;
  notice?: ReactNode;
  availability?: string;
  create: ReactNode;
  join: ReactNode;
  archive: ReactNode;
  live?: boolean;
}) {
  return (
    <main className="entry onboard">
      <header>
        <Brand />
        {account}
      </header>
      <div>
        {notice}
        <em>Welcome to ProBu, {name}</em>
        <h1>
          Every project starts
          <br />
          <mark>with a blank page.</mark>
        </h1>
        <p>
          {live
            ? "Create a workspace for your team or join one with an invitation."
            : "Open a new page, join your team’s, or bring an old project back from an archive."}
        </p>
        <section className="entry-sheet">
          <small>NEW PROJECT</small>
          {create}
          {!live && (
            <>
              <small>EVERY PROJECT OPENS WITH</small>
              {[
                ["message-square", "Chat", "A general channel for the team"],
                [
                  "square-check",
                  "Tasks",
                  "A blank board, ready for the first task",
                ],
                ["file-text", "Documents", "Docs and notes, ready to share"],
              ].map(([icon, title, summary]) => (
                <div className="starter" key={title}>
                  <Icon name={icon!} size={18} />
                  <strong>{title}</strong>
                  {summary}
                </div>
              ))}
            </>
          )}
        </section>
      </div>
      <aside>
        <section className="join">
          <em>got an invite? ↘</em>
          <h2>
            <Icon name="key-round" size={24} />
            Join a project
          </h2>
          <p>
            Your teammates are already here. Paste the invite link or code they
            sent you.
          </p>
          {join}
        </section>
        {archive}
        {!live && <AgentNote />}
        {availability && (
          <p id="project-availability" className="onboarding-availability">
            {availability}
          </p>
        )}
      </aside>
    </main>
  );
}
