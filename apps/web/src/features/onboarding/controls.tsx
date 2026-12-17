import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
export function ProjectForm({
  join = false,
  onPreview,
}: {
  join?: boolean;
  onPreview?: () => string;
}) {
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
  const [notice, setNotice] = useState("");
  const id = join ? "invite" : "project";
  return (
    <form
      method="post"
      noValidate
      onChange={() => setNotice("")}
      onSubmit={(event) => {
        if (!onPreview) {
          event.preventDefault();
          return;
        }
        void handleSubmit(() => setNotice(onPreview()))(event);
      }}
    >
      <label className={join ? "sr-only" : ""} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        {...register("value")}
        disabled={!onPreview}
        required
        placeholder={join ? label : "Untitled project"}
        aria-invalid={!!errors.value}
        aria-describedby={onPreview ? id + "-note" : "project-availability"}
      />
      <p id={id + "-note"} role="status">
        {errors.value?.message || notice}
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
        disabled={!onPreview}
        aria-describedby={onPreview ? undefined : "project-availability"}
      >
        {join ? "Join project" : "Create project"} →
      </Button>
    </form>
  );
}
export function Archive({
  onSelect,
}: {
  onSelect?: (files: FileList | null) => string;
}) {
  const [message, setMessage] = useState("");
  const upload = (
    <>
      <Icon name="upload" size={26} />
      <span>
        Drop a file or <u>browse</u>
      </span>
    </>
  );
  return (
    <section className="archive">
      <Icon name="paperclip" size={42} />
      <h2>
        <Icon name="file-text" size={24} />
        Import an archive
      </h2>
      <p>Bring back a project from a .probu file.</p>
      {onSelect ? (
        <label
          className="archive-dropzone"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            setMessage(onSelect(event.dataTransfer.files));
          }}
        >
          {upload}
          <input
            className="sr-only"
            type="file"
            accept=".probu"
            onChange={(event) => {
              setMessage(onSelect(event.target.files));
              event.target.value = "";
            }}
          />
        </label>
      ) : (
        <button
          className="archive-dropzone"
          type="button"
          disabled
          aria-describedby="project-availability"
        >
          {upload}
        </button>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
