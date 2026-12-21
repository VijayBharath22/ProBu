import type {
  ChatConversation,
  ChatMessage,
  attachment,
} from "@probu/contracts";
import type { z } from "zod";
import { projectError } from "../projects/api";
import type { WorkspaceProject } from "../workspace/workspace-model";
import { liveChatApi } from "./api";
import type { Channel, ChatFile, Message, Person } from "./chat-model";

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentToFile(
  att: z.infer<typeof attachment>,
  projectId?: string,
  roomId?: string,
  messageId?: string,
): ChatFile {
  const kind: ChatFile["kind"] = att.mediaType.startsWith("image/")
    ? "image"
    : att.mediaType === "application/pdf"
      ? "pdf"
      : "document";
  return {
    id: att.id,
    kind,
    name: att.filename,
    size: formatBytes(att.sizeBytes),
    mediaType: att.mediaType,
    image:
      att.preview && projectId && roomId && messageId
        ? liveChatApi.attachmentUrl(
            projectId,
            roomId,
            messageId,
            att.id,
            "preview",
          )
        : undefined,
    downloadUrl:
      projectId && roomId && messageId
        ? liveChatApi.attachmentUrl(
            projectId,
            roomId,
            messageId,
            att.id,
            "download",
          )
        : undefined,
  };
}

export const denied = (error: unknown) =>
  ["CHAT_UNAVAILABLE", "SIGN_IN_REQUIRED"].includes(projectError(error) ?? "");
const tones: Person["tone"][] = ["teal", "lemon", "tomato", "grape"];
export function face(value: {
  id: string;
  name: string;
  kind?: "human" | "agent";
}): Person {
  const sum = [...value.id].reduce((n, char) => n + char.charCodeAt(0), 0);
  return {
    ...value,
    tone: tones[sum % tones.length]!,
    agent: value.kind === "agent",
  };
}

export function channel(
  row: ChatConversation,
  viewer: string,
  messages: Message[],
): Channel {
  const base = { ...row, messages };
  return row.kind === "dm"
    ? { ...base, kind: "dm", participants: [viewer, row.peer!.id] }
    : { ...base, kind: row.kind };
}

export function toMessage(
  m: ChatMessage,
  projectId?: string,
  roomId?: string,
): Message {
  return {
    id: m.id,
    author: m.author.id,
    mentions: m.mentions,
    body: m.body ?? "",
    root: m.threadRootId ?? undefined,
    threadReplyCount: m.threadReplyCount,
    date: m.date,
    sequence: m.sequence,
    version: m.version,
    edited: m.edited,
    deleted: m.deleted,
    submissionId: m.submissionId,
    files: m.attachments.map((att) =>
      attachmentToFile(att, projectId, roomId, m.id),
    ),
    reactions: Object.fromEntries(
      m.reactions.map((r) => [r.actor.id, r.emoji]),
    ),
    quotePreview: m.quote
      ? {
          source: m.quote.available
            ? {
                id: m.quote.id,
                author: m.quote.author.id,
                body: m.quote.excerpt,
                date: m.date,
              }
            : undefined,
        }
      : undefined,
  };
}

export type HistoryCursor = {
  around?: string;
  before?: string;
  after?: string;
};
export type QueuedUpload = {
  localId: string;
  uploadId: string;
  file: File;
  fileId?: string;
  state:
    "queued" | "reserving" | "uploading" | "validating" | "ready" | "error";
  progress: number;
  error?: string;
  attachment?: z.infer<typeof attachment>;
  controller?: AbortController;
};
export type Pending = {
  mentionIds?: string[];
  key: string;
  body: string;
  attachmentIds?: string[];
  attachments?: z.infer<typeof attachment>[];
  quoteId?: string;
  date: string;
  state: "sending" | "retry" | "sent";
  id?: string;
};
export type Scratch = {
  drafts: Map<string, string>;
  mentionDrafts: Map<string, string[]>;
  quotes: Map<string, string>;
  sends: Map<string, Pending[]>;
  positions: Map<string, number>;
  uploads: Map<string, QueuedUpload[]>;
};
export type ChatProps = { project: WorkspaceProject; viewer: Person };
