import { AgentBadge } from "../agents/agent-badge";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import {
  DocumentPresence,
  DocumentToolbar,
  DocumentTreeRow,
  DocumentVisibilityLabel,
  PersistenceStatus,
  type DocumentStatus,
  type ToolbarAction,
} from "./document-components";
import type {
  DocumentsView,
  DocumentFolderRow,
  DocumentRow,
} from "./documents-source";

export function folderPath(
  folders: DocumentFolderRow[],
  folderId: string | null,
) {
  const path: DocumentFolderRow[] = [];
  while (folderId) {
    const folder = folders.find(({ id }) => id === folderId);
    if (!folder) break;
    path.unshift(folder);
    folderId = folder.parentId;
  }
  return path;
}

type DialogKind =
  "create" | "folder" | "rename" | "move" | "delete" | "visibility";
type FolderDialog = {
  kind: "rename" | "move" | "delete";
  folder: DocumentFolderRow;
};
export type DialogState =
  { kind: DialogKind; folder?: undefined } | FolderDialog;
const dialogTitle: Record<DialogKind, string> = {
  create: "New document",
  folder: "New folder",
  rename: "Rename",
  move: "Move",
  delete: "Delete",
  visibility: "Change visibility",
};

function Tree({
  data,
  expanded,
  selected,
  onSelect,
  onToggle,
  onAction,
  search,
  setSearch,
  results,
  searching,
  searchFailed,
}: {
  data: DocumentsView;
  expanded: ReadonlySet<string>;
  selected?: DocumentRow;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onAction: (action: DialogState) => void;
  search: string;
  setSearch: (query: string) => void;
  results?: string[];
  searching?: boolean;
  searchFailed?: boolean;
}) {
  const query = search.trim().toLowerCase();
  const matches = results
    ? results.flatMap((id) => data.documents.filter((doc) => doc.id === id))
    : data.documents.filter((document) =>
        [
          document.title,
          (document.content ?? "").replace(/<[^>]*>/g, " "),
        ].some((text) => text.toLowerCase().includes(query)),
      );
  const recent = (
    data.recentIds
      ? data.recentIds.flatMap((id) =>
          data.documents.filter((document) => document.id === id),
        )
      : data.documents.filter(({ editedAgo }) => editedAgo)
  )
    .filter(({ id }) => id !== selected?.id)
    .slice(0, 3);

  function documentRow(
    document: DocumentRow,
    depth: number,
    kind: "document" | "recent" = "document",
  ) {
    return (
      <DocumentTreeRow
        key={document.id}
        kind={kind}
        active={selected?.id === document.id}
        depth={depth}
        onClick={() => onSelect(document.id)}
      >
        {document.title}
      </DocumentTreeRow>
    );
  }

  function branch(parentId: string | null, depth: number) {
    return (
      <>
        {data.folders
          .filter((folder) => folder.parentId === parentId)
          .map((folder) => (
            <div key={folder.id}>
              <div className="documents-folder-line">
                <DocumentTreeRow
                  kind="folder"
                  depth={depth}
                  expanded={expanded.has(folder.id)}
                  onClick={() => onToggle(folder.id)}
                >
                  {folder.name}
                </DocumentTreeRow>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Actions for ${folder.name}`}
                    >
                      <Icon name="ellipsis" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => onAction({ kind: "rename", folder })}
                    >
                      Rename folder
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => onAction({ kind: "move", folder })}
                    >
                      Move folder
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => onAction({ kind: "delete", folder })}
                    >
                      Delete folder
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {expanded.has(folder.id) && branch(folder.id, depth + 1)}
            </div>
          ))}
        {data.documents
          .filter((document) => document.folderId === parentId)
          .map((document) => documentRow(document, depth))}
      </>
    );
  }

  return (
    <div className="documents-notebook-content">
      <div className="documents-tree-header">
        <h2>Documents</h2>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-xs" aria-label="Add to Documents">
              <Icon name="plus" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onAction({ kind: "create" })}>
              New document
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAction({ kind: "folder" })}>
              New folder
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <label className="documents-search">
        <Icon name="search" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search documents"
          placeholder="Search docs"
        />
      </label>
      <div className="documents-tree-scroll">
        {query ? (
          <section
            className="documents-tree-section"
            aria-label="Search results"
          >
            <h3>Search results</h3>
            {searchFailed ? (
              <p role="alert">Search is unavailable.</p>
            ) : searching ? (
              <p role="status">Searching…</p>
            ) : matches.length ? (
              matches.map((document) => documentRow(document, 0))
            ) : (
              <p>No matching documents.</p>
            )}
          </section>
        ) : (
          <>
            <section
              className="documents-tree-section"
              aria-label="Folders and documents"
            >
              <h3>Folders</h3>
              {branch(null, 0)}
              {!data.folders.length && !data.documents.length && (
                <p>No documents yet.</p>
              )}
            </section>
            {recent.length > 0 && (
              <section
                className="documents-tree-section"
                aria-label="Recent documents"
              >
                <h3>Recent</h3>
                {recent.map((document) => documentRow(document, 0, "recent"))}
              </section>
            )}
          </>
        )}
      </div>
      <div className="documents-new-folder">
        <Button
          size="xs"
          variant="ghost"
          onClick={() => onAction({ kind: "folder" })}
        >
          <Icon name="folder-plus" /> New folder
        </Button>
      </div>
    </div>
  );
}

export function DocumentEditorFrame({
  doc,
  folders,
  collaborators,
  openTree,
  onAction,
  format,
  isActive,
  status,
  disabled,
  titleField,
  advanced,
  children,
}: {
  doc: DocumentRow;
  folders: DocumentFolderRow[];
  collaborators: DocumentsView["collaborators"];
  openTree: ReactNode;
  onAction: (dialog: DialogState) => void;
  format: (action: ToolbarAction) => void;
  isActive: (action: ToolbarAction) => boolean;
  status: DocumentStatus;
  disabled?: boolean;
  titleField?: ReactNode;
  advanced?: boolean;
  children: ReactNode;
}) {
  const path = folderPath(folders, doc.folderId);
  return (
    <>
      <header className="documents-editor-head">
        <div className="documents-editor-meta">
          {openTree}
          <p className="documents-crumbs documents-capital-label">
            <span>Documents</span>
            {path.map((folder) => (
              <span key={folder.id}>/ {folder.name}</span>
            ))}
            <strong>/ {doc.title}</strong>
          </p>
          <div className="documents-editor-actions">
            <PersistenceStatus state={status} />
            <DocumentPresence people={collaborators} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Document actions"
                >
                  <Icon name="ellipsis" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onAction({ kind: "rename" })}>
                  Rename document
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAction({ kind: "move" })}>
                  Move document
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => onAction({ kind: "visibility" })}
                >
                  Change visibility
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAction({ kind: "delete" })}>
                  Delete document
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <DocumentToolbar
          onAction={format}
          isActive={isActive}
          disabled={disabled}
          advanced={advanced}
        />
      </header>
      <div className="documents-body">
        <div className="documents-document-caption">
          <span className="documents-capital-label">
            {path.at(-1)?.name ?? "Documents"}
            {doc.editedAgo &&
              ` · Last edited ${doc.editedAgo} ago by ${doc.editedBy}`}
            {doc.editedByAgent && (
              <>
                {" "}
                <AgentBadge />
              </>
            )}
          </span>
          <DocumentVisibilityLabel visibility={doc.visibility} />
        </div>
        <h1 className="documents-title">{titleField ?? doc.title}</h1>
        {children}
      </div>
    </>
  );
}

export function DocumentsLayout({
  navigationCollapsed,
  onAction,
  onSelect,
  renderEditor,
  ...treeProps
}: Omit<Parameters<typeof Tree>[0], "onAction" | "onSelect"> & {
  navigationCollapsed: boolean;
  onAction: (dialog: DialogState) => void;
  onSelect: (id: string) => void;
  renderEditor: (
    openTree: ReactNode,
    openAction: (dialog: DialogState) => void,
  ) => ReactNode;
}) {
  const [collapsed, setCollapsed] = useState<boolean>();
  const [drawer, setDrawer] = useState(false);
  const treeCollapsed = collapsed ?? navigationCollapsed;
  const tree = {
    ...treeProps,
    onSelect(id: string) {
      setDrawer(false);
      onSelect(id);
    },
    onAction(dialog: DialogState) {
      setDrawer(false);
      onAction(dialog);
    },
  };
  const openTree = (
    <Dialog open={drawer} onOpenChange={setDrawer}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="documents-mobile-trigger"
          aria-label="Open document folders"
        >
          <Icon name="folder-open" />
        </Button>
      </DialogTrigger>
      <DialogContent
        tilt={false}
        rules="ruled"
        edge="cut"
        className="documents-drawer"
        onOpenAutoFocus={(event) => {
          const search = (
            event.currentTarget as HTMLElement
          ).querySelector<HTMLInputElement>(
            'input[aria-label="Search documents"]',
          );
          if (search) {
            event.preventDefault();
            search.focus();
          }
        }}
      >
        <DialogTitle className="sr-only">Document folders</DialogTitle>
        <DialogDescription className="sr-only">
          Browse and search this project’s documents.
        </DialogDescription>
        <Tree {...tree} />
      </DialogContent>
    </Dialog>
  );

  return (
    <div
      className="documents"
      data-tree-collapsed={treeCollapsed}
      data-tree-open={!treeCollapsed}
    >
      <Paper
        as="aside"
        aria-label="Document navigation"
        tilt={false}
        edge="cut"
        rules="ruled"
        tape="top"
        tapeKind="washi-gingham"
        className="documents-notebook"
      >
        <div className="documents-notebook-inner">
          <Button
            variant="ghost"
            size="icon-xs"
            className="documents-notebook-toggle"
            aria-expanded={!treeCollapsed}
            aria-label={
              treeCollapsed
                ? "Expand document folders"
                : "Collapse document folders"
            }
            onClick={() => setCollapsed(!treeCollapsed)}
          >
            <Icon
              name={treeCollapsed ? "panel-left-open" : "panel-left-close"}
            />
          </Button>
          <Tree {...tree} />
        </div>
      </Paper>
      <Paper
        as="article"
        tilt={false}
        edge="cut"
        tape="top"
        className="documents-editor-paper"
      >
        {renderEditor(openTree, tree.onAction)}
      </Paper>
    </div>
  );
}

export function DocumentActionDialog({
  dialog,
  selected,
  folders,
  error,
  pending,
  apply,
  onClose,
}: {
  dialog?: DialogState;
  selected?: DocumentRow;
  folders: DocumentFolderRow[];
  error: string;
  pending?: boolean;
  apply: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={!!dialog}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {dialog && (
        <DialogContent tilt={false}>
          <DialogHeader>
            <DialogTitle>
              {dialogTitle[dialog.kind]}
              {["rename", "move", "delete"].includes(dialog.kind)
                ? dialog.folder
                  ? " folder"
                  : " document"
                : ""}
            </DialogTitle>
            <DialogDescription>
              {dialog.kind === "visibility"
                ? selected?.visibility === "human_only"
                  ? "Make this document available for AI features when they are added."
                  : "Keep this document available to project members only."
                : dialog.kind === "delete"
                  ? `Delete ${dialog.folder?.name ?? selected?.title ?? "this document"}?`
                  : "Choose where this belongs in the project notebook."}
            </DialogDescription>
          </DialogHeader>
          <form className="documents-dialog-form" onSubmit={apply}>
            {["rename", "create", "folder"].includes(dialog.kind) && (
              <label>
                Name
                <Input
                  name="name"
                  required
                  maxLength={
                    dialog.folder || dialog.kind === "folder" ? 80 : 160
                  }
                  defaultValue={
                    dialog.kind === "rename"
                      ? (dialog.folder?.name ?? selected?.title)
                      : undefined
                  }
                />
              </label>
            )}
            {["move", "create", "folder"].includes(dialog.kind) && (
              <label>
                Folder
                <select
                  name="folderId"
                  defaultValue={
                    dialog.folder?.parentId ?? selected?.folderId ?? ""
                  }
                >
                  <option value="">Documents (root)</option>
                  {folders
                    .filter(
                      (folder) =>
                        !dialog.folder ||
                        !folderPath(folders, folder.id).some(
                          ({ id }) => id === dialog.folder?.id,
                        ),
                    )
                    .map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folderPath(folders, folder.id)
                          .map(({ name }) => name)
                          .join(" / ")}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onClose()}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending}
                variant={dialog.kind === "delete" ? "destructive" : "default"}
              >
                {pending
                  ? "Saving…"
                  : dialog.kind === "delete"
                    ? "Delete"
                    : "Confirm"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}
