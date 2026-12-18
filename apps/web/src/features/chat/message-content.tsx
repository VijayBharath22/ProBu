import {
  Children,
  isValidElement,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import { Link } from "react-router";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import type { ChatArtifact, ChatFile } from "./chat-model";
import type { highlightCode } from "./code-highlight";

type Tokens = Awaited<ReturnType<typeof highlightCode>>;

export function CodeBlock({
  code,
  language,
}: {
  code: string;
  language?: string;
}) {
  const [highlight, setHighlight] = useState<{
    code: string;
    language: string;
    tokens: Tokens;
  }>();
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const tokens =
    highlight?.code === code && highlight.language === language
      ? highlight.tokens
      : undefined;
  useEffect(() => {
    if (!language || code.length > 20_000) return;
    let active = true;
    void import("./code-highlight")
      .then(({ highlightCode }) => highlightCode(code, language.toLowerCase()))
      .then((tokens) => {
        if (active) setHighlight({ code, language, tokens });
      })
      .catch(() => {
        /* Keep the source readable if highlighting is unavailable. */
      });
    return () => {
      active = false;
    };
  }, [code, language]);
  useEffect(() => {
    if (copy === "idle") return;
    const timer = window.setTimeout(() => setCopy("idle"), 2200);
    return () => window.clearTimeout(timer);
  }, [copy]);
  return (
    <div className="chat-code">
      <div className="chat-code-bar">
        <span>{language || "Plain text"}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopy("done");
            } catch {
              setCopy("failed");
            }
          }}
        >
          <Icon name="copy" size={14} /> Copy code
        </button>
      </div>
      <pre tabIndex={0} aria-label={language ? language + " code" : "Code"}>
        <code>
          {tokens
            ? tokens.map((line, i) => (
                <span key={i}>
                  {line.map((token) => (
                    <span key={token.offset} style={{ color: token.color }}>
                      {token.content}
                    </span>
                  ))}
                  {i < tokens.length - 1 ? "\n" : ""}
                </span>
              ))
            : code}
        </code>
      </pre>
      <span className="chat-code-feedback" role="status">
        {copy === "done"
          ? "Copied"
          : copy === "failed"
            ? "Couldn’t copy code"
            : ""}
      </span>
    </div>
  );
}

function CodePre({ children }: ComponentProps<"pre">) {
  const element = Children.toArray(children)[0];
  if (
    !isValidElement<{ className?: string; children?: ReactNode }>(element) ||
    element.type !== "code"
  )
    return <pre>{children}</pre>;
  const language = element.props.className?.match(
    /(?:^|\s)language-([^\s]+)/,
  )?.[1];
  return (
    <CodeBlock
      code={String(element.props.children ?? "").replace(/\n$/, "")}
      language={language}
    />
  );
}

export function MessageMarkdown({ body }: { body: string }) {
  return (
    <Markdown
      skipHtml
      disallowedElements={["img"]}
      remarkPlugins={[gfm]}
      components={{
        pre: CodePre,
        a: ({ href, children }) =>
          /^https?:\/\//i.test(href ?? "") ? (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ) : (
            <>{children}</>
          ),
      }}
    >
      {body}
    </Markdown>
  );
}

const fileTypes = {
  image: ["image", "Image"],
  pdf: ["file-text", "PDF"],
  document: ["file-text", "Document"],
  source: ["code", "Source code"],
  archive: ["archive", "ZIP archive"],
  file: ["paperclip", "File"],
} as const;

export function FilePreview({
  file,
  onRemove,
}: {
  file: ChatFile;
  onRemove?: () => Promise<void>;
}) {
  const [removing, setRemoving] = useState(false);
  const [icon, label] = fileTypes[file.kind];
  const metadata = (
    <span className="chat-file-details">
      <Icon name={icon} size={19} />
      <span>
        <strong>{file.name}</strong>
        <small>
          {label} · {file.size}
        </small>
      </span>
    </span>
  );
  const actions = (file.downloadUrl || onRemove) && (
    <div className="chat-file-actions">
      {file.downloadUrl && (
        <a
          href={file.downloadUrl}
          download={file.name}
          aria-label={"Download " + file.name}
        >
          <Icon name="download" size={14} /> Download
        </a>
      )}
      {onRemove && (
        <button
          type="button"
          disabled={removing}
          aria-label={"Remove " + file.name}
          onClick={() => {
            if (!confirm(`Remove ${file.name}?`)) return;
            setRemoving(true);
            void onRemove().finally(() => setRemoving(false));
          }}
        >
          <Icon name="x" size={14} /> Remove
        </button>
      )}
    </div>
  );
  return file.kind === "image" && file.image ? (
    <div className="chat-file chat-image">
      <Dialog>
        <DialogTrigger asChild>
          <button
            className="chat-image-trigger"
            type="button"
            aria-label={"View " + file.name}
          >
            <img src={file.image} alt="" loading="lazy" />
            {metadata}
          </button>
        </DialogTrigger>
        <DialogContent
          className="chat-media-dialog"
          tilt={false}
          aria-describedby={undefined}
        >
          <DialogTitle>{file.name}</DialogTitle>
          <img src={file.image} alt={file.alt ?? file.name} />
          {file.downloadUrl && (
            <div className="chat-file-actions">
              <a
                href={file.downloadUrl}
                download={file.name}
                aria-label={"Download " + file.name}
              >
                <Icon name="download" size={15} /> Download original (
                {file.size})
              </a>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {actions}
    </div>
  ) : file.downloadUrl ? (
    <div className="chat-file">
      <a
        className="chat-file-link"
        href={file.downloadUrl}
        download={file.name}
        aria-label={"Download " + file.name}
      >
        {metadata}
      </a>
      {actions}
    </div>
  ) : (
    <div className="chat-file">{metadata}</div>
  );
}

const artifactLabels = {
  pr: ["git-branch", "GitHub pull request"],
  issue: ["circle-alert", "GitHub issue"],
  commit: ["circle-dot", "GitHub commit"],
  task: ["list", "ProBu task"],
  document: ["file-text", "ProBu document"],
  link: ["link", "External link"],
} as const;

export function ArtifactPreview({ artifact }: { artifact: ChatArtifact }) {
  const [icon, label] = artifactLabels[artifact.kind];
  const git = "repository" in artifact ? artifact : undefined;
  const summary = (
    <>
      <span className="chat-artifact-eyebrow">
        <Icon name={icon} size={17} /> {label}
        {artifact.id.startsWith("message-link:") ? null : (
          <small>Fixture</small>
        )}
      </span>
      <strong className="chat-artifact-title">{artifact.title}</strong>
      <span className="chat-artifact-subtitle">
        {"repository" in artifact
          ? [artifact.repository, artifact.reference, artifact.author].join(
              " · ",
            )
          : artifact.subtitle}
      </span>
      {artifact.description && <p>{artifact.description}</p>}
      {(git?.status || git?.changes) && (
        <span className="chat-artifact-footer">
          {git.status && (
            <span className="chat-artifact-status" data-status={git.status}>
              {git.status}
            </span>
          )}
          {git.changes && (
            <span className="chat-artifact-stats">
              <span aria-label={git.changes[0] + " additions"}>
                +{git.changes[0]}
              </span>
              <span aria-label={git.changes[1] + " deletions"}>
                −{git.changes[1]}
              </span>
            </span>
          )}
        </span>
      )}
    </>
  );
  if (
    artifact.kind === "task" &&
    artifact.href?.startsWith("/dev/workspace/projects/")
  ) {
    return (
      <Link
        className="chat-artifact"
        data-kind={artifact.kind}
        to={artifact.href}
      >
        {summary}
      </Link>
    );
  }
  if (artifact.href && /^https?:\/\//i.test(artifact.href)) {
    return (
      <a
        className="chat-artifact"
        data-kind={artifact.kind}
        href={artifact.href}
        target="_blank"
        rel="noreferrer"
      >
        {summary}
      </a>
    );
  }
  return (
    <div className="chat-artifact" data-kind={artifact.kind}>
      {summary}
    </div>
  );
}
