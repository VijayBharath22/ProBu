import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Extension, type Editor } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { documentExtensions } from "@probu/document-schema";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { Placeholder } from "@tiptap/extensions";
import { FileHandler } from "@tiptap/extension-file-handler";
import {
  Suggestion,
  exitSuggestion,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { PluginKey } from "@tiptap/pm/state";
import type { DocumentDetail } from "@probu/contracts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { documentError, documentsKey, liveDocumentsApi } from "./documents-api";
import {
  DocumentFilesContext,
  DocumentImage,
  DocumentAttachmentNode,
} from "./document-file-node";
import {
  slashDocumentActions,
  type DocumentCollaborator,
  type ToolbarAction,
} from "./document-components";
import { DocumentEditorFrame, type DialogState } from "./documents-layout";
import type { DocumentRow, DocumentFolderRow } from "./documents-source";
import { useDocumentCollaboration } from "./use-document-collaboration";

const slashKey = new PluginKey("documentsSlash");
type SlashItem = (typeof slashDocumentActions)[number];
type Member = { id: string; name: string };
type CollaborationState = ReturnType<typeof useDocumentCollaboration>;
type Props = {
  projectId: string;
  viewerId: string;
  metadata: DocumentDetail;
  doc: DocumentRow;
  folders: DocumentFolderRow[];
  members: Member[];
  openTree: ReactNode;
  onAction: (dialog: DialogState) => void;
  onRename: (title: string, version: number) => Promise<void>;
};

const normalizeTitle = (value: string) =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/** The first block is a plain H1 that repeats the document title. */
function repeatsTitle(editor: Editor, title: string) {
  const first = editor.state.doc.firstChild;
  return (
    first?.type.name === "heading" &&
    first.attrs.level === 1 &&
    normalizeTitle(first.textContent) === normalizeTitle(title) &&
    first.textContent.trim().length > 0
  );
}

function person(member: Member): DocumentCollaborator {
  const tones = ["violet", "yellow", "mint"] as const;
  const color = [...member.id].reduce(
    (value, char) => (value + char.charCodeAt(0)) % tones.length,
    0,
  );
  return {
    ...member,
    initials: member.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join(""),
    tone: tones[color]!,
  };
}

function editorAction(editor: Editor, action: ToolbarAction) {
  const command = editor.chain().focus();
  switch (action) {
    case "paragraph":
      return command.setParagraph().run();
    case "h1":
      return command.toggleHeading({ level: 1 }).run();
    case "h2":
      return command.toggleHeading({ level: 2 }).run();
    case "h3":
      return command.toggleHeading({ level: 3 }).run();
    case "bold":
      return command.toggleBold().run();
    case "italic":
      return command.toggleItalic().run();
    case "underline":
      return command.toggleUnderline().run();
    case "strike":
      return command.toggleStrike().run();
    case "list":
      return command.toggleBulletList().run();
    case "ordered":
      return command.toggleOrderedList().run();
    case "checklist":
      return command.toggleTaskList().run();
    case "quote":
      return command.toggleBlockquote().run();
    case "code":
      return command.toggleCodeBlock().run();
    case "table":
      return command
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run();
    case "divider":
      return command.setHorizontalRule().run();
    case "undo":
      return command.undo().run();
    case "redo":
      return command.redo().run();
    default:
      return false;
  }
}

function Title({
  doc,
  version,
  rename,
}: {
  doc: DocumentRow;
  version: number;
  rename: Props["onRename"];
}) {
  const [editing, setEditing] = useState<{ title: string; version: number }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!editing || saving) return;
    const title = editing.title.trim();
    if (!title || title === doc.title) {
      setEditing(undefined);
      return;
    }
    setSaving(true);
    try {
      await rename(title, editing.version);
      setEditing(undefined);
    } catch (failure) {
      setError(documentError(failure));
      setEditing(undefined);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      {editing ? (
        <input
          aria-label="Document title"
          className="documents-title-input"
          autoFocus
          maxLength={160}
          disabled={saving}
          value={editing.title}
          onChange={(event) =>
            setEditing({ ...editing, title: event.target.value })
          }
          onBlur={() => void save()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              setEditing(undefined);
            }
          }}
        />
      ) : (
        <button
          className="documents-title-button"
          type="button"
          onClick={() => {
            setError("");
            setEditing({ title: doc.title, version });
          }}
        >
          {doc.title}
        </button>
      )}
      {error && (
        <small className="documents-inline-error" role="alert">
          {error}
        </small>
      )}
    </>
  );
}

export function LiveDocumentEditor(props: Props) {
  if (!props.metadata.collab.enabled)
    return (
      <div className="documents-body">
        {props.openTree}
        <h1 className="documents-title">{props.doc.title}</h1>
        <p role="status">Collaboration is disabled on this host.</p>
      </div>
    );
  return <CollaborativeDocument {...props} />;
}

function CollaborativeDocument(props: Props) {
  const collaboration = useDocumentCollaboration(
    props.doc.id,
    props.metadata.collab.schemaVersion,
  );
  if (collaboration.restricted)
    return (
      <div className="documents-body">
        {props.openTree}
        <h1 className="documents-title">Document unavailable</h1>
        <p role="alert">
          The document was deleted or you no longer have access.
        </p>
      </div>
    );
  if (!collaboration.session || !collaboration.ready) {
    return (
      <div className="documents-body">
        {props.openTree}
        <h1 className="documents-title">{props.doc.title}</h1>
        {collaboration.notice ? (
          <p role="alert">{collaboration.notice}</p>
        ) : (
          <Skeleton
            className="h-24 w-full"
            aria-label="Connecting to the document"
          />
        )}
      </div>
    );
  }
  return (
    <ConnectedEditor
      {...props}
      collaboration={collaboration}
      session={collaboration.session}
    />
  );
}

function ConnectedEditor({
  collaboration,
  session,
  ...props
}: Props & {
  collaboration: CollaborationState;
  session: NonNullable<CollaborationState["session"]>;
}) {
  const { projectId, doc, metadata, viewerId, members, ...frame } = props;
  const client = useQueryClient();
  const [schemaError, setSchemaError] = useState(false);
  const [insert, setInsert] = useState<"link" | "image" | "file">();
  const [linkError, setLinkError] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>();
  const [uploadError, setUploadError] = useState("");
  const [slash, setSlash] = useState<SuggestionProps<SlashItem>>();
  const [slashIndex, setSlashIndex] = useState(0);
  const slashSelection = useRef(0);
  const upload = useRef<AbortController | undefined>(undefined);
  const authorized = useRef(new Map<string, Member>());
  const commands = useRef<(editor: Editor, action: ToolbarAction) => void>(
    () => {},
  );
  const uploadFiles = useRef<(editor: Editor, files: File[]) => void>(() => {});
  const fileKey = [...documentsKey(projectId), "files", doc.id];
  const attachments = useQuery({
    queryKey: fileKey,
    queryFn: ({ signal }) =>
      liveDocumentsApi.attachments(projectId, doc.id, signal),
    enabled: metadata.files.enabled,
    retry: false,
  });
  const blocked = collaboration.readOnly || schemaError;
  const collaborators = collaboration.people.flatMap((id) => {
    const member = members.find((entry) => entry.id === id);
    return member && id !== viewerId ? [person(member)] : [];
  });

  useEffect(() => {
    authorized.current = new Map(members.map((member) => [member.id, member]));
  }, [members]);
  useEffect(() => () => upload.current?.abort(), []);

  const editor = useEditor(
    {
      immediatelyRender: true,
      content: undefined,
      enableContentCheck: true,
      onContentError: ({ editor }) => {
        editor.setEditable(false, false);
        setSchemaError(true);
        session.provider.configuration.websocketProvider.disconnect();
      },
      extensions: [
        ...documentExtensions(),
        Placeholder.configure({
          placeholder: "Start writing, or type / to insert a block",
        }),
        DocumentImage,
        DocumentAttachmentNode,
        Collaboration.configure({
          document: session.document,
          field: "body",
          ySyncOptions: { onInvalidContent: () => setSchemaError(true) },
        }),
        CollaborationCaret.configure({
          provider: session.provider,
          user: { userId: viewerId },
          render(userValue) {
            const cursor = document.createElement("span");
            cursor.className = "documents-caret";
            cursor.setAttribute("aria-hidden", "true");
            const label = document.createElement("span");
            const member =
              typeof userValue.userId === "string"
                ? authorized.current.get(userValue.userId)
                : undefined;
            cursor.dataset.tone = member ? person(member).tone : "mint";
            label.textContent = member?.name ?? "Project member";
            cursor.append(label);
            return cursor;
          },
          selectionRender: () => ({
            class: "documents-collaboration-selection",
          }),
        }),
        FileHandler.configure({
          allowedMimeTypes: [
            "image/png",
            "image/jpeg",
            "image/webp",
            "application/pdf",
            "text/plain",
            "text/markdown",
          ],
          onPaste: (editor, files) => uploadFiles.current(editor, files),
          onDrop: (editor, files, position) => {
            editor.commands.setTextSelection(position);
            uploadFiles.current(editor, files);
          },
        }),
        Extension.create({
          name: "documentsSlash",
          addProseMirrorPlugins() {
            return [
              Suggestion<SlashItem>({
                editor: this.editor,
                pluginKey: slashKey,
                char: "/",
                items: ({ query }) =>
                  slashDocumentActions.filter(({ label }) =>
                    label.toLowerCase().includes(query.toLowerCase()),
                  ),
                command: ({ editor, range, props }) => {
                  editor.commands.deleteRange(range);
                  commands.current(editor, props.action);
                },
                render: () => {
                  let current: SuggestionProps<SlashItem> | undefined;
                  function show(props: SuggestionProps<SlashItem>) {
                    current = props;
                    slashSelection.current = 0;
                    setSlashIndex(0);
                    setSlash(props);
                  }
                  return {
                    onStart: show,
                    onUpdate: show,
                    onExit: () => {
                      current = undefined;
                      setSlash(undefined);
                    },
                    onKeyDown: ({ event, view }) => {
                      if (event.key === "Escape") {
                        exitSuggestion(view, slashKey);
                        return true;
                      }
                      const items = current?.items ?? [];
                      if (event.key === "Enter" && items.length) {
                        current?.command(items[slashSelection.current]!);
                        return true;
                      }
                      if (
                        !items.length ||
                        !["ArrowDown", "ArrowUp"].includes(event.key)
                      )
                        return false;
                      const next =
                        (slashSelection.current +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          items.length) %
                        items.length;
                      slashSelection.current = next;
                      setSlashIndex(next);
                      return true;
                    },
                  };
                },
              }),
            ];
          },
        }),
      ],
      editorProps: {
        attributes: {
          class: "documents-rich-text",
          "aria-label": "Document body",
        },
      },
    },
    [session],
  );

  useEffect(() => {
    editor.setEditable(!blocked, false);
  }, [blocked, editor]);

  const [removedDuplicate, setRemovedDuplicate] = useState(false);
  const [active, context] = useEditorState({
    editor,
    selector: ({ editor: ed }) =>
      [
        {
          h1: ed.isActive("heading", { level: 1 }),
          h2: ed.isActive("heading", { level: 2 }),
          bold: ed.isActive("bold"),
          italic: ed.isActive("italic"),
          underline: ed.isActive("underline"),
          link: ed.isActive("link"),
          list: ed.isActive("bulletList"),
          checklist: ed.isActive("taskList"),
          code: ed.isActive("codeBlock"),
          table: ed.isActive("table"),
          duplicateTitle: repeatsTitle(ed, doc.title),
        },
        ed.isActive("table")
          ? "table"
          : ed.isActive("codeBlock")
            ? String(ed.getAttributes("codeBlock").language ?? "")
            : undefined,
      ] as const,
  });

  function runAction(editor: Editor, action: ToolbarAction) {
    if (blocked) return;
    if (action === "link" || action === "image" || action === "file") {
      setLinkError(false);
      setInsert(action);
    } else editorAction(editor, action);
  }

  async function uploadSelection(target: Editor, files: File[]) {
    if (blocked || !metadata.files.enabled || upload.current || !files.length)
      return;
    const controller = new AbortController();
    upload.current = controller;
    setUploadError("");
    setUploadProgress(0);
    try {
      for (const file of files) {
        const result = await liveDocumentsApi.upload(
          projectId,
          doc.id,
          file,
          controller.signal,
          setUploadProgress,
        );
        const attachment = result.file;
        if (!attachment || controller.signal.aborted || target.isDestroyed)
          continue;
        client.setQueryData<typeof attachments.data>(fileKey, (existing) => [
          ...(existing ?? []).filter(({ id }) => id !== attachment.id),
          attachment,
        ]);
        if (target.isEditable)
          target
            .chain()
            .focus()
            .insertContent({
              type: attachment.preview ? "image" : "documentAttachment",
              attrs: { fileId: attachment.id },
            })
            .run();
      }
    } catch (error) {
      if (!controller.signal.aborted) setUploadError(documentError(error));
    } finally {
      upload.current = undefined;
      if (!controller.signal.aborted) setUploadProgress(undefined);
    }
  }

  useEffect(() => {
    commands.current = runAction;
    uploadFiles.current = (target, files) => {
      void uploadSelection(target, files);
    };
  });
  useEffect(() => {
    if (!metadata.files.enabled) return;
    // Attachments can be referenced in the CRDT before the next durable commit.
    let timer: ReturnType<typeof setTimeout>;
    const changed = (_update: Uint8Array, origin: unknown) => {
      if (origin !== session.provider) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void client.invalidateQueries({
          queryKey: [...documentsKey(projectId), "files", doc.id],
        });
      }, 350);
    };
    session.document.on("update", changed);
    return () => {
      clearTimeout(timer);
      session.document.off("update", changed);
    };
  }, [client, doc.id, metadata.files.enabled, projectId, session]);

  const code = context !== "table" && active.code;
  return (
    <>
      <DocumentEditorFrame
        doc={doc}
        folders={frame.folders}
        collaborators={collaborators}
        openTree={frame.openTree}
        onAction={frame.onAction}
        format={(action) => runAction(editor, action)}
        isActive={(action) =>
          action in active && active[action as keyof typeof active]
        }
        status={schemaError ? "Read-only" : collaboration.status}
        disabled={blocked}
        advanced
        titleField={
          <Title doc={doc} version={metadata.version} rename={frame.onRename} />
        }
      >
        {schemaError ? (
          <p role="alert">Reload to keep editing this document.</p>
        ) : collaboration.notice ? (
          <p role="status">{collaboration.notice}</p>
        ) : collaboration.status === "Offline" ? (
          <p role="status">Offline. Changes are kept in this tab.</p>
        ) : collaboration.status === "Couldn't save" ? (
          <p role="status">Couldn’t save. Retrying.</p>
        ) : null}
        {context === "table" && !blocked && (
          <div className="documents-context-actions" aria-label="Table actions">
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editor.chain().focus().addRowAfter().run()}
            >
              Add row
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
            >
              Add column
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editor.chain().focus().deleteRow().run()}
            >
              Delete row
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editor.chain().focus().deleteColumn().run()}
            >
              Delete column
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editor.chain().focus().toggleHeaderRow().run()}
            >
              Header row
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              Delete table
            </Button>
          </div>
        )}
        {code && !blocked && (
          <label className="documents-context-actions">
            Code language
            <Input
              aria-label="Code language"
              maxLength={24}
              key={String(context)}
              defaultValue={String(context ?? "")}
              onBlur={(event) => {
                const language = event.target.value
                  .trim()
                  .replace(/[^a-zA-Z0-9+#-]/g, "");
                editor.commands.updateAttributes("codeBlock", { language });
              }}
            />
          </label>
        )}
        {uploadProgress !== undefined && (
          <p role="status">Uploading attachment · {uploadProgress}%</p>
        )}
        {uploadError && <p role="alert">{uploadError}</p>}
        {!blocked && (active.duplicateTitle || removedDuplicate) && (
          <p className="documents-duplicate-note" role="status">
            {active.duplicateTitle ? (
              <>
                <span>This note repeats its title as the first heading.</span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    const first = editor.state.doc.firstChild;
                    if (!first) return;
                    editor
                      .chain()
                      .focus()
                      .deleteRange({ from: 0, to: first.nodeSize })
                      .run();
                    setRemovedDuplicate(true);
                  }}
                >
                  Remove duplicate
                </Button>
              </>
            ) : (
              <>
                <span>Duplicate heading removed.</span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    editor.chain().focus().undo().run();
                    setRemovedDuplicate(false);
                  }}
                >
                  Undo
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setRemovedDuplicate(false)}
                >
                  Dismiss
                </Button>
              </>
            )}
          </p>
        )}
        <DocumentFilesContext.Provider
          value={{
            projectId,
            documentId: doc.id,
            attachments: attachments.data ?? [],
          }}
        >
          <EditorContent editor={editor} />
        </DocumentFilesContext.Provider>
        {slash && !blocked && slash.items.length > 0 && (
          <div
            className="documents-slash-menu"
            role="listbox"
            aria-label="Insert a block"
          >
            {slash.items.map((item, index) => (
              <button
                key={item.action}
                role="option"
                aria-selected={index === slashIndex}
                tabIndex={-1}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => slash.command(item)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </DocumentEditorFrame>
      <Dialog
        open={!!insert && !blocked}
        onOpenChange={(open) => {
          if (!open) setInsert(undefined);
        }}
      >
        <DialogContent tilt={false}>
          <DialogHeader>
            <DialogTitle>
              {insert === "link"
                ? "Insert link"
                : insert === "image"
                  ? "Insert image"
                  : "Attach file"}
            </DialogTitle>
            <DialogDescription>
              {insert === "link"
                ? "Apply a web or email link to the selected text."
                : metadata.files.enabled
                  ? "The file is available to project members with document access."
                  : "Attachment storage is unavailable."}
            </DialogDescription>
          </DialogHeader>
          {insert === "link" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const href = String(
                  new FormData(event.currentTarget).get("href") ?? "",
                );
                try {
                  const target = new URL(href);
                  if (!["https:", "http:", "mailto:"].includes(target.protocol))
                    throw new Error();
                  editor.chain().focus().setLink({ href: target.href }).run();
                  setInsert(undefined);
                } catch {
                  setLinkError(true);
                }
              }}
            >
              <Input
                name="href"
                aria-label="Link address"
                required
                defaultValue={editor.getAttributes("link").href}
                autoComplete="off"
              />
              {linkError && (
                <p role="alert">Enter an HTTPS, HTTP or mailto link.</p>
              )}
              <DialogFooter className="mt-3">
                {active.link && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      editor.chain().focus().unsetLink().run();
                      setInsert(undefined);
                    }}
                  >
                    Remove link
                  </Button>
                )}
                <Button type="submit">Apply link</Button>
              </DialogFooter>
            </form>
          ) : metadata.files.enabled ? (
            <Input
              type="file"
              aria-label="Select a file"
              multiple
              accept={
                insert === "image"
                  ? "image/png,image/jpeg,image/webp"
                  : "image/png,image/jpeg,image/webp,application/pdf,text/plain,text/markdown"
              }
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                setInsert(undefined);
                void uploadSelection(editor, files);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
