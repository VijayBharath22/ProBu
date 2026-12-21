import { apiUrl } from "@/lib/api";
import {
  chatDetails,
  chatHistory,
  chatList,
  chatMessage,
  chatOverview,
  chatReceipt,
  chatSearchResults,
  chatSharedLinks,
  chatThreadHistory,
  uploadPolicy,
  uploadStatus,
  type chatSearch,
  type chatPage,
  type chatSend,
  type createChatChannel,
  type uploadReservation,
} from "@probu/contracts";
import type { AxiosProgressEvent } from "axios";
import type { z } from "zod";
import { projectClient, projectKey } from "../projects/api";

const url = (project: string) =>
  "/projects/" + encodeURIComponent(project) + "/chat";
const room = (project: string, id: string) =>
  url(project) + "/conversations/" + encodeURIComponent(id);
const message = (project: string, id: string, messageId: string) =>
  room(project, id) + "/messages/" + encodeURIComponent(messageId);
export const chatOverviewKey = (project: string) =>
  [...projectKey(project), "related", "chat-overview"] as const;
export const chatKey = (project: string, viewer: string) =>
  [...projectKey(project), "related", "chat", viewer] as const;

export const liveChatApi = {
  async list(project: string, signal: AbortSignal) {
    return chatList.parse(
      (await projectClient.get(url(project) + "/conversations", { signal }))
        .data,
    );
  },
  async overview(project: string, signal: AbortSignal) {
    return chatOverview.parse(
      (await projectClient.get(url(project) + "/overview", { signal })).data,
    );
  },
  async detail(project: string, id: string, signal: AbortSignal) {
    return chatDetails.parse(
      (await projectClient.get(room(project, id), { signal })).data,
    );
  },
  async history(
    project: string,
    id: string,
    params: z.input<typeof chatPage>,
    signal: AbortSignal,
  ) {
    return chatHistory.parse(
      (
        await projectClient.get(room(project, id) + "/messages", {
          params,
          signal,
        })
      ).data,
    );
  },
  async thread(
    project: string,
    id: string,
    rootId: string,
    params: z.input<typeof chatPage>,
    signal: AbortSignal,
  ) {
    return chatThreadHistory.parse(
      (
        await projectClient.get(message(project, id, rootId) + "/thread", {
          params,
          signal,
        })
      ).data,
    );
  },
  async message(
    project: string,
    id: string,
    messageId: string,
    signal: AbortSignal,
  ) {
    return chatMessage.parse(
      (await projectClient.get(message(project, id, messageId), { signal }))
        .data,
    );
  },
  async search(
    project: string,
    input: z.input<typeof chatSearch>,
    signal: AbortSignal,
  ) {
    return chatSearchResults.parse(
      (await projectClient.post(url(project) + "/search", input, { signal }))
        .data,
    );
  },
  async links(
    project: string,
    id: string,
    before: string | undefined,
    signal: AbortSignal,
  ) {
    return chatSharedLinks.parse(
      (
        await projectClient.get(room(project, id) + "/shared-links", {
          params: { before },
          signal,
        })
      ).data,
    );
  },
  async channel(project: string, input: z.input<typeof createChatChannel>) {
    return chatReceipt.parse(
      (await projectClient.post(url(project) + "/channels", input)).data,
    );
  },
  async direct(project: string, teammateId: string) {
    return chatReceipt.parse(
      (await projectClient.post(url(project) + "/direct", { teammateId })).data,
    );
  },
  async send(project: string, id: string, input: z.input<typeof chatSend>) {
    return chatReceipt.parse(
      (await projectClient.post(room(project, id) + "/messages", input)).data,
    );
  },
  async edit(
    project: string,
    id: string,
    messageId: string,
    body: string,
    version: number,
  ) {
    await projectClient.patch(message(project, id, messageId), {
      body,
      version,
    });
  },
  async remove(
    project: string,
    id: string,
    messageId: string,
    version: number,
  ) {
    await projectClient.delete(message(project, id, messageId), {
      data: { version },
    });
  },
  async react(
    project: string,
    id: string,
    messageId: string,
    emoji: string | null,
  ) {
    const path = message(project, id, messageId) + "/reaction";
    if (emoji) await projectClient.put(path, { emoji });
    else await projectClient.delete(path);
  },
  async read(
    project: string,
    id: string,
    sequence: string,
    threadRootId?: string,
  ) {
    await projectClient.put(room(project, id) + "/surface-read", {
      sequence,
      threadRootId,
    });
  },
  async uploadPolicy(project: string, id: string, signal: AbortSignal) {
    return uploadPolicy.parse(
      (
        await projectClient.get(room(project, id) + "/upload-policy", {
          signal,
        })
      ).data,
    );
  },
  async reserveUpload(
    project: string,
    id: string,
    input: z.input<typeof uploadReservation>,
    signal?: AbortSignal,
  ) {
    return uploadStatus.parse(
      (
        await projectClient.post(room(project, id) + "/uploads", input, {
          signal,
        })
      ).data,
    );
  },
  async uploadContent(
    project: string,
    id: string,
    fileId: string,
    file: File,
    onUploadProgress: (event: AxiosProgressEvent) => void,
    signal: AbortSignal,
  ) {
    return uploadStatus.parse(
      (
        await projectClient.put(
          room(project, id) +
            "/uploads/" +
            encodeURIComponent(fileId) +
            "/content",
          file,
          {
            headers: { "Content-Type": "application/octet-stream" },
            timeout: 180_000,
            onUploadProgress,
            signal,
          },
        )
      ).data,
    );
  },
  async uploadStatus(
    project: string,
    id: string,
    fileId: string,
    signal?: AbortSignal,
  ) {
    return uploadStatus.parse(
      (
        await projectClient.get(
          room(project, id) + "/uploads/" + encodeURIComponent(fileId),
          { signal },
        )
      ).data,
    );
  },
  async cancelUpload(project: string, id: string, fileId: string) {
    await projectClient.delete(
      room(project, id) + "/uploads/" + encodeURIComponent(fileId),
    );
  },
  async removeAttachment(
    project: string,
    id: string,
    messageId: string,
    fileId: string,
    version: number,
  ) {
    return chatReceipt.parse(
      (
        await projectClient.delete(
          message(project, id, messageId) +
            "/attachments/" +
            encodeURIComponent(fileId),
          { data: { version } },
        )
      ).data,
    );
  },
  attachmentUrl(
    project: string,
    id: string,
    messageId: string,
    fileId: string,
    kind: "download" | "preview",
  ) {
    return apiUrl(
      `/api${message(project, id, messageId)}/attachments/${encodeURIComponent(fileId)}/${kind}`,
    );
  },
};
