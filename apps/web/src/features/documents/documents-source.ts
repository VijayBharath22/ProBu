import type { DocumentVisibility } from "@probu/contracts";
import type { DocumentCollaborator } from "./document-components";

export type DocumentFolderRow = {
  id: string;
  name: string;
  parentId: string | null;
  version?: number;
};
export type DocumentRow = {
  id: string;
  title: string;
  folderId: string | null;
  visibility: DocumentVisibility;
  content?: string;
  editedBy?: string;
  editedByAgent?: boolean;
  version?: number;
  editedAgo?: string;
};
export type DocumentsView = {
  folders: DocumentFolderRow[];
  documents: DocumentRow[];
  collaborators: DocumentCollaborator[];
  recentIds?: string[];
};
export type DocumentsPreviewSource = (projectSlug: string) => DocumentsView;
