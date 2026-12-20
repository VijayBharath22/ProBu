import { useContext, useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useOutletContext, useParams } from "react-router";
import { documentIdSchema, type DocumentMetadata } from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Skeleton } from "@/components/ui/skeleton";
import { projectApi, projectError, projectKey } from "../projects/api";
import { ProjectSocketContext } from "../realtime/use-project-realtime";
import type { ProjectWorkspaceData } from "../workspace/workspace-model";
import {
  DocumentActionDialog,
  DocumentsLayout,
  folderPath,
  type DialogState,
} from "./documents-layout";
import { documentError, documentsKey, liveDocumentsApi } from "./documents-api";
import { LiveDocumentEditor } from "./live-document-editor";
import type { DocumentRow } from "./documents-source";

type ActiveDialog = { action: DialogState; document?: DocumentMetadata };
function savedFolders(projectId: string) {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(`probu:document-folders:${projectId}`) ?? "null",
    );
    if (
      Array.isArray(value) &&
      value.every((id) => documentIdSchema.safeParse(id).success)
    )
      return new Set<string>(value);
  } catch {
    /* Storage can be blocked or cleared. */
  }
  return undefined;
}

const unavailable = (error: unknown) =>
  ["DOCUMENT_UNAVAILABLE", "PROJECT_NOT_FOUND", "SIGN_IN_REQUIRED"].includes(
    projectError(error) ?? "",
  );

function timeAgo(value: string | null) {
  if (!value) return undefined;
  const minutes = Math.max(
    1,
    Math.round((Date.now() - Date.parse(value)) / 60_000),
  );
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

export function LiveDocuments({
  projectId,
  viewerId,
}: {
  projectId: string;
  viewerId: string;
}) {
  const { navigationCollapsed = false } = useOutletContext<
    ProjectWorkspaceData & { navigationCollapsed?: boolean }
  >();
  const { documentId } = useParams();
  const socket = useContext(ProjectSocketContext);
  const client = useQueryClient();
  const navigate = useNavigate();
  const base = `/projects/${projectId}/documents`;
  const key = documentsKey(projectId);
  const [expanded, setExpanded] = useState(() => savedFolders(projectId));
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [accessLost, setAccessLost] = useState(false);
  const [dialog, setDialog] = useState<ActiveDialog>();
  const [busy, setBusy] = useState(false);
  const [afterDialogPath, setAfterDialogPath] = useState<string>();
  const [error, setError] = useState("");
  const [operation, setOperation] = useState<{ payload: string; id: string }>();
  const tree = useQuery({
    queryKey: [...key, "tree"],
    queryFn: ({ signal }) => liveDocumentsApi.tree(projectId, signal),
    enabled: !accessLost,
    retry: false,
  });
  const selected = tree.data?.documents.find(
    ({ id }) => id === (documentId ?? tree.data?.documents[0]?.id),
  );
  const detail = useQuery({
    queryKey: [...key, "detail", selected?.id],
    queryFn: ({ signal }) =>
      liveDocumentsApi.detail(projectId, selected!.id, signal),
    enabled: Boolean(selected) && !accessLost && !unavailable(tree.error),
    retry: false,
  });
  const members = useQuery({
    queryKey: [...projectKey(projectId), "related", "members"],
    queryFn: ({ signal }) => projectApi.members(projectId, signal),
    enabled: !accessLost && !unavailable(tree.error),
    retry: false,
  });
  const searchResults = useQuery({
    queryKey: [...key, "search", debouncedSearch],
    queryFn: ({ signal }) =>
      liveDocumentsApi.search(projectId, debouncedSearch, signal),
    enabled:
      debouncedSearch.length >= 2 && !accessLost && !unavailable(tree.error),
    retry: false,
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const revoked = () => setAccessLost(true);
    socket?.on("project:access-lost", revoked);
    return () => {
      socket?.off("project:access-lost", revoked);
    };
  }, [socket]);

  const selectedId = selected?.id;
  useEffect(() => {
    if (dialog || busy) return;
    const destination =
      afterDialogPath ??
      (!documentId && selectedId ? `${base}/${selectedId}` : undefined);
    if (!destination) return;
    const frame = requestAnimationFrame(() => {
      void navigate(destination, { replace: !afterDialogPath });
      if (afterDialogPath) setAfterDialogPath(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [afterDialogPath, base, busy, dialog, documentId, navigate, selectedId]);

  function select(id: string) {
    void navigate(`${base}/${id}`);
  }
  function onAction(action: DialogState) {
    setError("");
    setOperation(undefined);
    setDialog({ action, document: selected });
  }
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const folderId = String(form.get("folderId") ?? "") || null;
    const { action, document } = dialog;
    const payload = JSON.stringify([
      action.kind,
      name,
      folderId,
      action.folder?.id ?? document?.id,
    ]);
    const operationId =
      operation?.payload === payload ? operation.id : crypto.randomUUID();
    setOperation({ payload, id: operationId });
    setBusy(true);
    setError("");
    try {
      if (action.kind === "create") {
        const created = await liveDocumentsApi.create(projectId, {
          operationId,
          title: name,
          folderId,
        });
        await client.invalidateQueries({ queryKey: key });
        setAfterDialogPath(`${base}/${created.id}`);
      } else if (action.kind === "folder") {
        await liveDocumentsApi.createFolder(projectId, {
          operationId,
          name,
          parentId: folderId,
        });
      } else if (action.folder) {
        const target = action.folder;
        const mutation = { operationId, version: target.version! };
        if (action.kind === "delete")
          await liveDocumentsApi.deleteFolder(projectId, target.id, mutation);
        else
          await liveDocumentsApi.updateFolder(projectId, target.id, {
            ...mutation,
            ...(action.kind === "rename" ? { name } : { parentId: folderId }),
          });
      } else if (document) {
        const mutation = { operationId, version: document.version };
        if (action.kind === "delete") {
          await liveDocumentsApi.remove(projectId, document.id, mutation);
          await client.invalidateQueries({ queryKey: key });
          setAfterDialogPath(base);
        } else if (action.kind === "visibility") {
          const visibility =
            document.visibility === "human_only" ? "ai_enabled" : "human_only";
          await liveDocumentsApi.visibility(projectId, document.id, {
            ...mutation,
            visibility,
            confirm: visibility === "ai_enabled",
          });
        } else {
          await liveDocumentsApi.update(projectId, document.id, {
            ...mutation,
            ...(action.kind === "rename" ? { title: name } : { folderId }),
          });
        }
      }
      await client.invalidateQueries({ queryKey: key });
      setDialog(undefined);
    } catch (failure) {
      setError(documentError(failure));
      void client.invalidateQueries({ queryKey: key });
    } finally {
      setBusy(false);
    }
  }

  if (accessLost || unavailable(tree.error))
    return (
      <Paper className="workspace-page" role="alert">
        You no longer have access to these documents.
      </Paper>
    );
  if (tree.isPending || (tree.isError && !tree.data))
    return (
      <Paper className="workspace-page">
        <h1>Documents</h1>
        {tree.isPending ? (
          <Skeleton className="h-24 w-full" aria-label="Loading documents" />
        ) : (
          <p role="alert">
            Documents could not load.{" "}
            <Button size="sm" onClick={() => void tree.refetch()}>
              Retry
            </Button>
          </p>
        )}
      </Paper>
    );

  const folders = tree.data?.folders ?? [];
  const recentIds = [...(tree.data?.documents ?? [])]
    .filter((doc) => doc.editedAt !== null)
    .sort((a, b) => b.editedAt!.localeCompare(a.editedAt!))
    .map(({ id }) => id);
  const docs: DocumentRow[] = (tree.data?.documents ?? []).map((doc) => ({
    ...doc,
    editedBy:
      doc.editorName ??
      members.data?.find(({ id }) => id === doc.editedBy)?.name,
    editedByAgent: doc.editorKind === "agent",
    editedAgo: timeAgo(doc.editedAt),
  }));
  // Recent is ordered by activity while the folder tree retains alphabetical ordering.
  const selectedView = docs.find(({ id }) => id === selectedId);
  const openFolders =
    expanded ??
    new Set(
      folderPath(folders, selected?.folderId ?? null).map(({ id }) => id),
    );
  const searchInProgress =
    search.trim().length >= 2 &&
    (debouncedSearch !== search.trim() || searchResults.isPending);

  return (
    <>
      <DocumentsLayout
        data={{ folders, documents: docs, collaborators: [], recentIds }}
        selected={selectedView}
        expanded={openFolders}
        onToggle={(id) => {
          const next = new Set(openFolders);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          setExpanded(next);
          try {
            localStorage.setItem(
              `probu:document-folders:${projectId}`,
              JSON.stringify([...next]),
            );
          } catch {
            /* Temporary UI state still works. */
          }
        }}
        onSelect={select}
        onAction={onAction}
        search={search}
        setSearch={setSearch}
        results={searchResults.data?.map(({ documentId }) => documentId) ?? []}
        searching={searchInProgress}
        searchFailed={searchResults.isError}
        navigationCollapsed={navigationCollapsed}
        renderEditor={(openTree, openAction) => {
          if (!selectedView || unavailable(detail.error))
            return (
              <div className="documents-body">
                {openTree}
                <h1 className="documents-title">
                  {documentId ? "Document unavailable" : "No documents yet"}
                </h1>
                <Button onClick={() => openAction({ kind: "create" })}>
                  <Icon name="plus" /> New document
                </Button>
              </div>
            );
          if (!detail.data)
            return (
              <div className="documents-body">
                {openTree}
                <h1 className="documents-title">{selectedView.title}</h1>
                {detail.isError ? (
                  <Button onClick={() => void detail.refetch()}>
                    Retry opening document
                  </Button>
                ) : (
                  <Skeleton
                    className="h-24 w-full"
                    aria-label="Opening document"
                  />
                )}
              </div>
            );
          return (
            <LiveDocumentEditor
              key={selectedView.id}
              projectId={projectId}
              viewerId={viewerId}
              metadata={detail.data}
              doc={selectedView}
              folders={folders}
              members={members.data ?? []}
              openTree={openTree}
              onAction={openAction}
              onRename={async (title, version) => {
                await liveDocumentsApi.update(projectId, selectedView.id, {
                  title,
                  version,
                  operationId: crypto.randomUUID(),
                });
                await client.invalidateQueries({ queryKey: key });
              }}
            />
          );
        }}
      />
      <DocumentActionDialog
        dialog={dialog?.action}
        selected={
          dialog?.document
            ? docs.find(({ id }) => id === dialog.document?.id)
            : selectedView
        }
        folders={folders}
        error={error}
        pending={busy}
        apply={(event) => void apply(event)}
        onClose={() => {
          if (!busy) setDialog(undefined);
        }}
      />
    </>
  );
}
