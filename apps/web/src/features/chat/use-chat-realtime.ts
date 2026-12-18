import { useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { chatPresence, chatSubscription } from "@probu/contracts";
import { ProjectSocketContext } from "../realtime/use-project-realtime";
import { chatKey } from "./api";

export function useChatRealtime(
  projectId: string,
  viewer: string,
  id?: string,
) {
  const socket = useContext(ProjectSocketContext);
  const query = useQueryClient();
  const [state, setState] = useState<{
    id?: string;
    connected: boolean;
    lost?: boolean;
  }>({ connected: false });
  const [presence, setPresence] = useState<{
    conversationId: string;
    online: string[];
    typing: string[];
  }>();

  useEffect(() => {
    if (!socket) return;
    let active = true;
    let watching = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pendingList = false;
    let pendingRoom = false;
    const key = chatKey(projectId, viewer);
    const roomKey = [...key, "conversation", id];
    const invalidate = (list: boolean, room: boolean) => {
      pendingList ||= list;
      pendingRoom ||= room;
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (pendingList)
          void query.invalidateQueries({ queryKey: [...key, "list"] });
        if (pendingRoom && id) {
          query.removeQueries({ queryKey: roomKey, type: "inactive" });
          void query.invalidateQueries({ queryKey: roomKey });
        }
        if (pendingList || pendingRoom) {
          query.removeQueries({
            queryKey: [...key, "search"],
            type: "inactive",
          });
          void query.invalidateQueries({ queryKey: [...key, "search"] });
        }
        pendingList = pendingRoom = false;
      }, 110);
    };
    const disconnected = () => {
      watching = false;
      setState({ id, connected: false });
      setPresence(undefined);
    };
    const lost = (value: unknown) => {
      const parsed = chatSubscription.safeParse(value);
      if (
        !parsed.success ||
        parsed.data.projectId !== projectId ||
        parsed.data.conversationId !== id
      )
        return;
      setPresence(undefined);
      setState({ id, connected: false, lost: true });
      void query.cancelQueries({ queryKey: roomKey });
      query.removeQueries({ queryKey: roomKey });
      invalidate(true, false);
    };
    const subscribe = () => {
      if (!socket.connected || watching) return;
      watching = true;
      socket
        .timeout(4500)
        .emit(
          "chat:watch",
          true,
          (error: Error | null, ack?: { ok: boolean }) => {
            if (!active) return;
            if (error || !ack?.ok) {
              watching = false;
              return;
            }
            invalidate(true, true);
            if (!id) return setState({ id, connected: true });
            const scope = { projectId, conversationId: id };
            socket
              .timeout(4500)
              .emit(
                "chat:subscribe",
                scope,
                (subscribeError: Error | null, result?: { ok: boolean }) => {
                  if (!active) return;
                  if (!subscribeError && result?.ok) {
                    setState({ id, connected: true });
                    invalidate(true, true);
                  } else if (!subscribeError) lost(scope);
                  else watching = false;
                },
              );
          },
        );
    };
    const ready = (event: Event) => {
      if ((event as CustomEvent).detail === socket) subscribe();
    };
    const changed = (value: unknown) => {
      const parsed = chatSubscription.safeParse(value);
      if (
        parsed.success &&
        parsed.data.projectId === projectId &&
        parsed.data.conversationId === id
      )
        invalidate(false, true);
    };
    const list = () => invalidate(true, false);
    const showPresence = (value: unknown) => {
      const parsed = chatPresence.safeParse(value);
      if (
        parsed.success &&
        parsed.data.projectId === projectId &&
        parsed.data.conversationId === id
      )
        setPresence(parsed.data);
    };
    const projectLost = () => {
      if (id) lost({ projectId, conversationId: id });
      else disconnected();
    };
    socket.on("disconnect", disconnected);
    socket.on("project:access-lost", projectLost);
    socket.on("chat:list-changed", list);
    socket.on("chat:changed", changed);
    socket.on("chat:presence", showPresence);
    socket.on("chat:access-lost", lost);
    window.addEventListener("probu:project-subscribed", ready);
    subscribe();
    const retry = setInterval(subscribe, 5000);
    return () => {
      active = false;
      clearInterval(retry);
      clearTimeout(timer);
      window.removeEventListener("probu:project-subscribed", ready);
      socket.off("disconnect", disconnected);
      socket.off("project:access-lost", projectLost);
      socket.off("chat:list-changed", list);
      socket.off("chat:changed", changed);
      socket.off("chat:presence", showPresence);
      socket.off("chat:access-lost", lost);
      if (socket.connected) socket.emit("chat:watch", false);
    };
  }, [socket, query, projectId, viewer, id]);

  const connected = Boolean(socket && state.id === id && state.connected);
  const typing = (value: boolean) => {
    if (socket?.connected && connected && id)
      socket.volatile.emit("chat:typing", {
        projectId,
        conversationId: id,
        typing: value,
      });
  };
  return {
    connected,
    lost: state.id === id && state.lost,
    presence:
      connected && presence?.conversationId === id ? presence : undefined,
    typing,
  };
}
