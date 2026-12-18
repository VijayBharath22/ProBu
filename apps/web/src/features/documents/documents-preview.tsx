import { useMemo, useState, type FormEvent } from "react";
import {
  Extension,
  EditorContent,
  useEditor,
  useEditorState,
} from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import {
  useLoaderData,
  useNavigate,
  useOutletContext,
  useParams,
} from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import {
  projectPath,
  type ProjectWorkspaceData,
} from "../workspace/workspace-model";
import { DocumentSlashMenu, type ToolbarAction } from "./document-components";
import type {
  DocumentsView,
  DocumentRow,
  DocumentFolderRow,
} from "./documents-source";

import {
  DocumentActionDialog,
  DocumentEditorFrame,
  DocumentsLayout,
  type DialogState,
} from "./documents-layout";

const extensions = [
  StarterKit.configure({
    link: {
      openOnClick: false,
      isAllowedUri: (url, ctx) =>
        /^(https?:|mailto:)/i.test(url) && ctx.defaultValidate(url),
    },
  }),
  TableKit.configure({ table: { renderWrapper: true } }),
  TaskList,
  TaskItem.configure({ nested: true }),
];

const previewCollaboratorCaret = Extension.create({
  name: "previewCollaboratorCaret",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(state) {
            const paragraph = state.doc.maybeChild(1);
            if (
              paragraph?.type.name !== "paragraph" ||
              !paragraph.textContent.includes("expire after 7 days")
            )
              return DecorationSet.empty;
            const end = state.doc.child(0).nodeSize + paragraph.nodeSize - 1;
            return DecorationSet.create(state.doc, [
              Decoration.widget(end, () => {
                const mark = document.createElement("span");
                mark.className = "documents-caret";
                mark.setAttribute("aria-hidden", "true");
                const name = document.createElement("span");
                name.textContent = "Ria";
                mark.append(name);
                return mark;
              }),
            ]);
          },
        },
      }),
    ];
  },
});

function PreviewEditor({
  doc,
  folders,
  collaborators,
  openTree,
  onAction,
  onContent,
}: {
  doc: DocumentRow;
  folders: DocumentFolderRow[];
  collaborators: DocumentsView["collaborators"];
  openTree: React.ReactNode;
  onAction: (dialog: DialogState) => void;
  onContent: (id: string, content: string) => void;
}) {
  const [insert, setInsert] = useState<"link" | "image" | "slash">();
  const editor = useEditor({
    extensions:
      doc.id === "api-documentation"
        ? [...extensions, previewCollaboratorCaret]
        : extensions,
    content: doc.content,
    editorProps: {
      attributes: {
        class: "documents-rich-text",
        "aria-label": "Document body",
      },
      handleKeyDown(_view, event) {
        if (
          event.key === "/" &&
          !event.altKey &&
          !event.metaKey &&
          !event.ctrlKey
        ) {
          setInsert("slash");
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: changed }) => onContent(doc.id, changed.getHTML()),
  });
  const marks = useEditorState({
    editor,
    selector: ({ editor: instance }) => ({
      h1: instance.isActive("heading", { level: 1 }),
      h2: instance.isActive("heading", { level: 2 }),
      bold: instance.isActive("bold"),
      italic: instance.isActive("italic"),
      underline: instance.isActive("underline"),
      link: instance.isActive("link"),
      list: instance.isActive("bulletList"),
      checklist: instance.isActive("taskList"),
      code: instance.isActive("codeBlock"),
      table: instance.isActive("table"),
      image: false,
    }),
  });

  function format(action: ToolbarAction) {
    setInsert(undefined);
    const command = editor.chain().focus();
    switch (action) {
      case "h1":
        command.toggleHeading({ level: 1 }).run();
        break;
      case "h2":
        command.toggleHeading({ level: 2 }).run();
        break;
      case "bold":
        command.toggleBold().run();
        break;
      case "italic":
        command.toggleItalic().run();
        break;
      case "underline":
        command.toggleUnderline().run();
        break;
      case "link":
        setInsert("link");
        break;
      case "list":
        command.toggleBulletList().run();
        break;
      case "checklist":
        command.toggleTaskList().run();
        break;
      case "code":
        command.toggleCodeBlock().run();
        break;
      case "table":
        command.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        break;
      case "image":
        setInsert("image");
        break;
    }
  }

  return (
    <>
      <DocumentEditorFrame
        doc={doc}
        folders={folders}
        collaborators={collaborators}
        openTree={openTree}
        onAction={onAction}
        format={format}
        isActive={(action) =>
          action in marks && marks[action as keyof typeof marks]
        }
        status="Saved"
      >
        <EditorContent editor={editor} />
      </DocumentEditorFrame>
      <Dialog
        open={insert !== undefined}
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
                  : "Insert a block"}
            </DialogTitle>
            <DialogDescription>
              {insert === "link"
                ? "Enter a link to apply to the selected text."
                : insert === "image"
                  ? "Images will use private document attachments in the connected editor."
                  : "Choose a block to insert at the cursor."}
            </DialogDescription>
          </DialogHeader>
          {insert === "slash" && <DocumentSlashMenu onAction={format} />}
          {insert === "link" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const href = String(
                  new FormData(event.currentTarget).get("href"),
                );
                if (/^(https?:\/\/|mailto:)/i.test(href)) {
                  editor.chain().focus().setLink({ href }).run();
                  setInsert(undefined);
                }
              }}
            >
              <Input
                name="href"
                aria-label="Link address"
                required
                placeholder="https://"
              />
              <DialogFooter className="mt-3">
                <Button type="submit">Apply link</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DocumentsPreview() {
  const seed = useLoaderData() as DocumentsView;
  const { project, navigationCollapsed } = useOutletContext<
    ProjectWorkspaceData & { navigationCollapsed?: boolean }
  >();
  return (
    <PreviewPage
      key={project.slug}
      seed={seed}
      base={projectPath(project, "documents")}
      navigationCollapsed={navigationCollapsed ?? false}
    />
  );
}

function PreviewPage({
  seed,
  base,
  navigationCollapsed,
}: {
  seed: DocumentsView;
  base: string;
  navigationCollapsed: boolean;
}) {
  const [data, setData] = useState(seed);
  const [expanded, setExpanded] = useState(
    () => new Set(["engineering", "hackathon"]),
  );
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<DialogState>();
  const [error, setError] = useState("");
  const { documentId } = useParams();
  const navigate = useNavigate();
  const selected = documentId
    ? data.documents.find(({ id }) => id === documentId)
    : data.documents[0];
  const tree = useMemo(
    () => ({
      data,
      selected,
      expanded,
      onToggle(id: string) {
        setExpanded((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      },
      onSelect(id: string) {
        void navigate(`${base}/${id}`);
      },
      onAction(action: DialogState) {
        setError("");
        setDialog(action);
      },
    }),
    [base, data, expanded, navigate, selected],
  );

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog) return;
    const form = new FormData(event.currentTarget);
    const value = String(form.get("name") ?? "").trim();
    const folderId = String(form.get("folderId") ?? "") || null;
    if (
      (dialog.kind === "create" ||
        dialog.kind === "folder" ||
        dialog.kind === "rename") &&
      !value
    ) {
      setError("Enter a name.");
      return;
    }
    const id = crypto.randomUUID();
    if (dialog.kind === "create") {
      setData((current) => ({
        ...current,
        documents: [
          ...current.documents,
          { id, title: value, folderId, visibility: "ai_enabled", content: "" },
        ],
      }));
      tree.onSelect(id);
    } else if (dialog.kind === "folder") {
      setData((current) => ({
        ...current,
        folders: [...current.folders, { id, name: value, parentId: folderId }],
      }));
    } else if (dialog.folder) {
      const folder = dialog.folder;
      if (
        dialog.kind === "delete" &&
        (data.folders.some((item) => item.parentId === folder.id) ||
          data.documents.some((doc) => doc.folderId === folder.id))
      ) {
        setError("Move this folder’s contents before deleting it.");
        return;
      }
      setData((current) => ({
        ...current,
        folders: current.folders.flatMap((item) =>
          item.id !== folder.id
            ? [item]
            : dialog.kind === "delete"
              ? []
              : [
                  dialog.kind === "rename"
                    ? { ...item, name: value }
                    : { ...item, parentId: folderId },
                ],
        ),
      }));
    } else if (selected) {
      setData((current) => ({
        ...current,
        documents: current.documents.flatMap((doc) =>
          doc.id !== selected.id
            ? [doc]
            : dialog.kind === "delete"
              ? []
              : [
                  {
                    ...doc,
                    ...(dialog.kind === "rename"
                      ? { title: value }
                      : dialog.kind === "move"
                        ? { folderId }
                        : {
                            visibility:
                              doc.visibility === "ai_enabled"
                                ? "human_only"
                                : "ai_enabled",
                          }),
                  },
                ],
        ),
      }));
      if (dialog.kind === "delete") void navigate(base);
    }
    if (folderId) setExpanded((current) => new Set([...current, folderId]));
    setDialog(undefined);
  }

  return (
    <>
      <DocumentsLayout
        data={data}
        selected={selected}
        expanded={expanded}
        search={search}
        setSearch={setSearch}
        navigationCollapsed={navigationCollapsed}
        onToggle={tree.onToggle}
        onSelect={tree.onSelect}
        onAction={tree.onAction}
        renderEditor={(openTree, openAction) =>
          selected ? (
            <PreviewEditor
              key={selected.id}
              doc={selected}
              folders={data.folders}
              collaborators={data.collaborators}
              openTree={openTree}
              onAction={openAction}
              onContent={(id, content) =>
                setData((current) => ({
                  ...current,
                  documents: current.documents.map((doc) =>
                    doc.id === id ? { ...doc, content } : doc,
                  ),
                }))
              }
            />
          ) : (
            <div className="documents-body">
              {openTree}
              <h1 className="documents-title">
                {documentId ? "Document unavailable" : "No documents yet"}
              </h1>
              <Button onClick={() => openAction({ kind: "create" })}>
                <Icon name="plus" /> New document
              </Button>
            </div>
          )
        }
      />
      <DocumentActionDialog
        dialog={dialog}
        selected={selected}
        folders={data.folders}
        error={error}
        apply={apply}
        onClose={() => setDialog(undefined)}
      />
    </>
  );
}
