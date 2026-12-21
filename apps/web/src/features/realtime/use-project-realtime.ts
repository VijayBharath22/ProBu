import { createContext, useContext, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { projectInvalidationSchema } from "@probu/contracts";
import type { Socket } from "socket.io-client";
import { AccountSocket } from "../notifications/account-realtime";
import { projectKey, projectListKey, sessionInvalid } from "../projects/api";
import { chatOverviewKey } from "../chat/api";
import { taskQueryKey } from "../tasks/api";
import { overviewKey } from "../overview/overview-api";

export const ProjectSocketContext = createContext<Socket | null>(null);

export function useProjectRealtime(projectId: string, authorized: boolean) {
  const query = useQueryClient();
  const socket = useContext(AccountSocket);
  useEffect(() => {
    if (!authorized || !socket) return;
    const related = [...projectKey(projectId), "related"];
    const accessLost = () => {
      socket.emit("chat:watch", false);
      void query.cancelQueries({ queryKey: related });
      query.removeQueries({ queryKey: related });
      void query.invalidateQueries({
        queryKey: projectKey(projectId),
        exact: true,
      });
      void query.invalidateQueries({ queryKey: projectListKey });
    };
    const subscribe = () => {
      socket
        .timeout(8000)
        .emit(
          "subscribe",
          { projectId },
          (error: Error | null, ack?: { ok: boolean }) => {
            if (error) {
              if (socket.connected) socket.disconnect().connect();
            } else if (ack?.ok) {
              void query.invalidateQueries({ queryKey: related });
              window.dispatchEvent(
                new CustomEvent("probu:project-subscribed", { detail: socket }),
              );
            } else accessLost();
          },
        );
    };
    const disconnected = (reason: string) => {
      if (reason === "io server disconnect")
        window.dispatchEvent(new Event(sessionInvalid));
    };
    socket.on("connect", subscribe);
    socket.on("disconnect", disconnected);
    socket.on("project:access-lost", accessLost);
    const connectError = (error: Error) => {
      if (error.message === "SIGN_IN_REQUIRED") {
        accessLost();
        window.dispatchEvent(new Event(sessionInvalid));
      }
    };
    socket.on("connect_error", connectError);
    socket.on("project:changed", (value: unknown) => {
      const parsed = projectInvalidationSchema.safeParse(value);
      if (!parsed.success || parsed.data.projectId !== projectId) return;
      void query.invalidateQueries(
        { queryKey: overviewKey(projectId) },
        { cancelRefetch: false },
      );
      if (parsed.data.domain === "chat") {
        void query.invalidateQueries(
          { queryKey: chatOverviewKey(projectId) },
          { cancelRefetch: false },
        );
        return;
      }
      if (parsed.data.domain === "canvas") {
        void query.invalidateQueries({ queryKey: [...related, "canvas"] });
        return;
      }
      if (parsed.data.domain === "agents") {
        void query.invalidateQueries({ queryKey: [...related, "agents"] });
        return;
      }
      if (parsed.data.domain === "documents") {
        void query.invalidateQueries({ queryKey: [...related, "documents"] });
        return;
      }
      void query.invalidateQueries({ queryKey: taskQueryKey(projectId) });
      if (parsed.data.domain === "members") {
        void query.invalidateQueries({ queryKey: [...related, "members"] });
        void query.invalidateQueries({ queryKey: [...related, "chat"] });
      }
    });
    if (socket.connected) subscribe();
    return () => {
      socket.off("connect", subscribe);
      socket.off("disconnect", disconnected);
      socket.off("project:access-lost", accessLost);
      socket.off("connect_error", connectError);
      socket.off("project:changed");
      if (socket.connected) socket.emit("project:unsubscribe");
      void query.cancelQueries({ queryKey: related });
      query.removeQueries({ queryKey: related });
    };
  }, [projectId, authorized, query, socket]);
  return authorized ? socket : null;
}
