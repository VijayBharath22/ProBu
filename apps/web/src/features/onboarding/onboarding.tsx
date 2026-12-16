import { useState } from "react";
import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Brand, AgentNote } from "../auth/layout";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import "./onboarding.css";

function ProjectForm({ join = false }: { join?: boolean }) {
  const label = join ? "Invite link or code" : "What are you building?";
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(
      z.object({
        value: z
          .string()
          .trim()
          .min(
            1,
            join ? "Enter an invite link or code." : "Enter a project name.",
          ),
      }),
    ),
  });
  const [notice, setNotice] = useState(false);
  const id = join ? "invite" : "project";
  return (
    <form
      method="post"
      noValidate
      onChange={() => setNotice(false)}
      onSubmit={handleSubmit(() => setNotice(true))}
    >
      <label className={join ? "sr-only" : ""} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        {...register("value")}
        required
        placeholder={join ? label : "Untitled project"}
        aria-invalid={!!errors.value}
        aria-describedby={id + "-note"}
      />
      <p id={id + "-note"} role="status">
        {errors.value?.message ||
          (notice ? "Preview only. No project was created or joined." : null)}
      </p>
      {!join && (
        <p>
          Tasks will be numbered from the name, like <mark>HB-101</mark>. Rename
          anytime.
        </p>
      )}
      <Button
        className={join ? "entry-secondary" : "entry-primary"}
        type="submit"
      >
        {join ? "Join project" : "Create project"} →
      </Button>
    </form>
  );
}
function Archive() {
  const [message, setMessage] = useState("");
  function select(files: FileList | null) {
    setMessage(
      files?.length === 1 && /\.probu$/i.test(files[0]!.name)
        ? "Preview only. File selected but not opened."
        : "Choose one .probu archive.",
    );
  }
  return (
    <section className="archive">
      <Icon name="paperclip" size={42} />
      <h2>
        <Icon name="file-text" size={24} />
        Import an archive
      </h2>
      <p>Bring back a project from a .probu file.</p>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          select(e.dataTransfer.files);
        }}
      >
        <Icon name="upload" size={26} />
        <span>
          Drop a file or <u>browse</u>
        </span>
        <input
          className="sr-only"
          type="file"
          accept=".probu"
          onChange={(e) => {
            select(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      <p role="status">{message}</p>
    </section>
  );
}
export function Onboarding() {
  return (
    <main
      className="entry onboard"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <header>
        <Brand />
        <span>
          Preview · Maya (fictional){" "}
          <Link to="../sign-in">Not you? Sign out</Link>
        </span>
      </header>
      <div>
        <em>Welcome to ProBu, Maya</em>
        <h1>
          Every project starts
          <br />
          <mark>with a blank page.</mark>
        </h1>
        <p>
          Open a new page, join your team’s, or bring an old project back from
          an archive.
        </p>
        <section className="entry-sheet">
          <small>
            NEW PROJECT <span>NO. 0001</span>
          </small>
          <ProjectForm />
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
          <ProjectForm join />
        </section>
        <Archive />
        <AgentNote />
      </aside>
    </main>
  );
}
