import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { projectInvalidationSchema } from "@probu/contracts";
import { io } from "socket.io-client";
import { projectKey, projectListKey, sessionInvalid } from "../projects/api";
import { taskQueryKey } from "../tasks/api";

export function useProjectRealtime(projectId: string, authorized: boolean) {
  const query = useQueryClient();
  useEffect(() => {
    if (!authorized) return;
    const socket = io({ path: "/api/realtime", autoConnect: false });
    const related = [...projectKey(projectId), "related"];
    const accessLost = () => {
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
            } else if (ack?.ok)
              void query.invalidateQueries({ queryKey: related });
            else accessLost();
          },
        );
    };
    socket.on("connect", subscribe);
    socket.on("project:access-lost", accessLost);
    socket.on("connect_error", (error) => {
      if (error.message === "SIGN_IN_REQUIRED") {
        accessLost();
        window.dispatchEvent(new Event(sessionInvalid));
      }
    });
    socket.on("project:changed", (value: unknown) => {
      const parsed = projectInvalidationSchema.safeParse(value);
      if (!parsed.success || parsed.data.projectId !== projectId) return;
      void query.invalidateQueries({ queryKey: taskQueryKey(projectId) });
      if (parsed.data.domain === "members") {
        void query.invalidateQueries({ queryKey: [...related, "members"] });
      }
    });
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      void query.cancelQueries({ queryKey: related });
      query.removeQueries({ queryKey: related });
    };
  }, [projectId, authorized, query]);
}
