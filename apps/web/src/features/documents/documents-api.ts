import { apiUrl } from "@/lib/api";
import {
  attachment,
  documentDetailSchema,
  documentReceiptSchema,
  documentSearchResultsSchema,
  documentVisibilityReceiptSchema,
  documentsTreeSchema,
  uploadStatus,
  type DocumentVisibility,
} from "@probu/contracts";
import { z } from "zod";
import { projectClient, projectError, projectKey } from "../projects/api";

export const documentsKey = (projectId: string) =>
  [...projectKey(projectId), "related", "documents"] as const;
const path = (projectId: string, documentId?: string) =>
  `/projects/${encodeURIComponent(projectId)}/documents${documentId ? "/" + encodeURIComponent(documentId) : ""}`;
export const documentFileUrl = (
  projectId: string,
  documentId: string,
  id: string,
  kind: "preview" | "download",
) =>
  apiUrl(
    `/api${path(projectId, documentId)}/files/${encodeURIComponent(id)}/${kind}`,
  );
type Versioned = { operationId: string; version: number };
export type DocumentAttachment = z.infer<typeof attachment>;

export const liveDocumentsApi = {
  async tree(projectId: string, signal: AbortSignal) {
    return documentsTreeSchema.parse(
      (await projectClient.get(path(projectId) + "/tree", { signal })).data,
    );
  },
  async detail(projectId: string, documentId: string, signal: AbortSignal) {
    return documentDetailSchema.parse(
      (await projectClient.get(path(projectId, documentId), { signal })).data,
    );
  },
  async search(projectId: string, q: string, signal: AbortSignal) {
    return documentSearchResultsSchema.parse(
      (
        await projectClient.get(path(projectId) + "/search", {
          params: { q },
          signal,
        })
      ).data,
    );
  },
  async create(
    projectId: string,
    data: {
      operationId: string;
      title: string;
      folderId: string | null;
      visibility?: DocumentVisibility;
    },
  ) {
    return documentReceiptSchema.parse(
      (await projectClient.post(path(projectId), data)).data,
    );
  },
  async update(
    projectId: string,
    documentId: string,
    data: Versioned & { title?: string; folderId?: string | null },
  ) {
    return documentReceiptSchema.parse(
      (await projectClient.patch(path(projectId, documentId), data)).data,
    );
  },
  async remove(projectId: string, documentId: string, data: Versioned) {
    return documentReceiptSchema.parse(
      (await projectClient.delete(path(projectId, documentId), { data })).data,
    );
  },
  async visibility(
    projectId: string,
    documentId: string,
    data: Versioned & { visibility: DocumentVisibility; confirm?: boolean },
  ) {
    return documentVisibilityReceiptSchema.parse(
      (
        await projectClient.put(
          path(projectId, documentId) + "/visibility",
          data,
        )
      ).data,
    );
  },
  async createFolder(
    projectId: string,
    data: { operationId: string; name: string; parentId: string | null },
  ) {
    return documentReceiptSchema.parse(
      (await projectClient.post(path(projectId) + "/folders", data)).data,
    );
  },
  async updateFolder(
    projectId: string,
    folderId: string,
    data: Versioned & { name?: string; parentId?: string | null },
  ) {
    return documentReceiptSchema.parse(
      (
        await projectClient.patch(
          path(projectId) + "/folders/" + encodeURIComponent(folderId),
          data,
        )
      ).data,
    );
  },
  async deleteFolder(projectId: string, folderId: string, data: Versioned) {
    return documentReceiptSchema.parse(
      (
        await projectClient.delete(
          path(projectId) + "/folders/" + encodeURIComponent(folderId),
          { data },
        )
      ).data,
    );
  },
  async attachments(
    projectId: string,
    documentId: string,
    signal: AbortSignal,
  ) {
    return z.array(attachment).parse(
      (
        await projectClient.get(path(projectId, documentId) + "/files", {
          signal,
        })
      ).data,
    );
  },
  async upload(
    projectId: string,
    documentId: string,
    file: File,
    signal: AbortSignal,
    onProgress: (sent: number) => void,
  ) {
    const collection = path(projectId, documentId) + "/files";
    const draft = uploadStatus.parse(
      (
        await projectClient.post(
          collection,
          {
            uploadId: crypto.randomUUID(),
            filename: file.name,
            sizeBytes: file.size,
            contentType: file.type || undefined,
          },
          { signal },
        )
      ).data,
    );
    try {
      return uploadStatus.parse(
        (
          await projectClient.put(
            collection + "/" + draft.id + "/content",
            file,
            {
              signal,
              headers: { "Content-Type": "application/octet-stream" },
              onUploadProgress: (event) =>
                onProgress(
                  Math.min(100, Math.round((100 * event.loaded) / file.size)),
                ),
            },
          )
        ).data,
      );
    } catch (error) {
      void projectClient.delete(collection + "/" + draft.id).catch(() => {});
      throw error;
    }
  },
};

export function documentError(error: unknown) {
  switch (projectError(error)) {
    case "DOCUMENT_VERSION_CONFLICT":
    case "FOLDER_VERSION_CONFLICT":
      return "This item changed. Close this dialog, review the latest version, and try again.";
    case "FOLDER_NOT_EMPTY":
      return "Move this folder’s contents before deleting it.";
    case "FOLDER_CYCLE":
      return "Choose a folder outside this folder’s subtree.";
    case "FOLDER_DEPTH_LIMIT":
      return "The resulting folder tree would be too deep.";
    case "FOLDER_LIMIT":
      return "This project has reached its folder limit.";
    case "DOCUMENT_LIMIT":
      return "This project has reached its document limit.";
    case "DOCUMENT_UNAVAILABLE":
    case "FOLDER_UNAVAILABLE":
      return "This item is unavailable. Check whether it was moved, deleted or you lost access.";
    case "FILE_LIMIT":
      return "This file or document exceeds the attachment limit.";
    case "FILE_QUOTA":
      return "Your project attachment quota has been reached.";
    case "FILE_STORAGE_UNAVAILABLE":
      return "Attachment storage is unavailable.";
    case "FILE_TYPE":
    case "FILE_CONTENT":
      return "Choose a supported file type.";
    default:
      return "The change could not be saved. Try again.";
  }
}
