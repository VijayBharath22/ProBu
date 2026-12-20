import { useQuery } from "@tanstack/react-query";
import { projectClient, projectKey } from "../projects/api";
import type { Scene } from "./scene";

export type CanvasVisibility = "ai_enabled" | "human_only";
export type Metadata = {
  id: string;
  title: string;
  visibility: CanvasVisibility;
  version: number;
  editorName?: string;
  editorKind?: "human" | "agent";
};
export type Detail = { canvas: Metadata; scene: Scene };

/** Query-key prefix for every canvas query of one viewer in one project. */
export const canvasKeys = (projectId: string, viewerId: string) => [
  ...projectKey(projectId),
  "related",
  "canvas",
  viewerId,
];

export const canvasApi = (projectId: string) =>
  "/projects/" + projectId + "/canvases";
export const canvasRoot = (projectId: string) =>
  "/projects/" + projectId + "/canvas";

export const failureStatus = (error: unknown) =>
  typeof error === "object" && error ? Reflect.get(error, "status") : undefined;

const pageSize = 50;
const maxPages = 12;

/**
 * Every canvas the viewer may open, ordered by the server (title, id). Tabs and
 * the explorer need the full set, so this walks the keyset pages.
 */
export function useCanvasList(projectId: string, viewerId: string) {
  return useQuery({
    queryKey: [...canvasKeys(projectId, viewerId), "all"],
    queryFn: async ({ signal }) => {
      const all: Metadata[] = [];
      let cursor: Metadata | undefined;
      for (let page = 0; page < maxPages; page++) {
        const { data } = await projectClient.get<Metadata[]>(
          canvasApi(projectId),
          {
            signal,
            params: { afterTitle: cursor?.title, afterId: cursor?.id },
          },
        );
        all.push(...data);
        if (data.length < pageSize) break;
        cursor = data.at(-1);
      }
      return all;
    },
    refetchInterval: 30000,
  });
}

const lastKey = (projectId: string, viewerId: string) =>
  `probu:canvas:last:${viewerId}:${projectId}`;

/** The last canvas this human opened in this project (a hint, never trusted). */
export function readLastCanvas(projectId: string, viewerId: string) {
  try {
    return localStorage.getItem(lastKey(projectId, viewerId)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function rememberCanvas(
  projectId: string,
  viewerId: string,
  canvasId: string | null,
) {
  try {
    if (canvasId) localStorage.setItem(lastKey(projectId, viewerId), canvasId);
    else localStorage.removeItem(lastKey(projectId, viewerId));
  } catch {
    // Storage can be unavailable; the first canvas is the fallback.
  }
}
