import { z } from "zod";
import { NotificationPresenter } from "./presenter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { chatUnreadSummary } from "@probu/contracts";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import { apiFetch, apiOrigin } from "@/lib/api";
import { sessionInvalid } from "../projects/api";

export const AccountSocket = createContext<Socket | null>(null);
const Unread = createContext<ReadonlyMap<string, number>>(new Map());

export function AccountRealtime({
  children,
  active,
  viewerId,
}: {
  children: ReactNode;
  active: boolean;
  viewerId: string;
}) {
  const client = useQueryClient();
  const [socket] = useState(() =>
    io(apiOrigin, {
      path: "/api/realtime",
      autoConnect: false,
      forceNew: true,
      withCredentials: true,
    }),
  );
  const [watching, setWatching] = useState(false);
  const summary = useQuery({
    queryKey: ["notification-summary"],
    enabled: active,
    queryFn: async ({ signal }) => {
      const response = await apiFetch("/api/notifications/summary", {
        signal,
        cache: "no-store",
      });
      if (response.status === 401)
        window.dispatchEvent(new Event(sessionInvalid));
      if (!response.ok) throw new Error("Unread counts are unavailable.");
      const result = z
        .object({ userId: z.string(), projects: chatUnreadSummary })
        .parse(await response.json());
      if (result.userId !== viewerId) {
        window.dispatchEvent(new Event(sessionInvalid));
        throw new Error("Session changed.");
      }
      return result.projects;
    },
    refetchInterval: !watching && active ? 15000 : false,
  });
  useEffect(() => {
    if (!active) return;
    const invalidate = () => {
      void client.invalidateQueries({ queryKey: ["notification-summary"] });
    };
    const connect = () => {
      socket
        .timeout(8000)
        .emit(
          "notifications:watch",
          (error: unknown, result?: { ok: boolean }) => {
            if (!socket.connected) return;
            setWatching(!error && Boolean(result?.ok));
            invalidate();
          },
        );
    };
    const disconnect = (reason: string) => {
      setWatching(false);
      if (reason === "io server disconnect")
        window.dispatchEvent(new Event(sessionInvalid));
    };
    const rejected = (error: Error) => {
      if (error.message === "SIGN_IN_REQUIRED")
        window.dispatchEvent(new Event(sessionInvalid));
    };
    socket.on("connect", connect);
    socket.on("disconnect", disconnect);
    socket.on("connect_error", rejected);
    socket.on("notifications:unread", invalidate);
    socket.connect();
    return () => {
      socket.off("connect", connect);
      socket.off("disconnect", disconnect);
      socket.off("connect_error", rejected);
      socket.off("notifications:unread", invalidate);
      socket.disconnect();
      void client.cancelQueries({ queryKey: ["notification-summary"] });
      client.removeQueries({ queryKey: ["notification-summary"] });
    };
  }, [active, client, socket]);

  useEffect(() => {
    const badge = navigator as Navigator & {
      setAppBadge?: (value: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const total =
      active && !summary.isError
        ? (summary.data ?? []).reduce((sum, row) => sum + row.unread, 0)
        : 0;
    if (total) void badge.setAppBadge?.(total).catch(() => {});
    else void badge.clearAppBadge?.().catch(() => {});
    return () => {
      void badge.clearAppBadge?.().catch(() => {});
    };
  }, [active, summary.data, summary.isError]);
  const total =
    active && !summary.isError
      ? (summary.data ?? []).reduce((sum, row) => sum + row.unread, 0)
      : 0;
  useEffect(() => {
    const update = () => {
      const base = document.title.replace(/^\(\d+\) /, "");
      const title = total ? `(${total}) ${base}` : base;
      if (document.title !== title) document.title = title;
    };
    const observer = new MutationObserver(update);
    const title = document.querySelector("title");
    if (title) observer.observe(title, { childList: true });
    update();
    return () => {
      observer.disconnect();
      document.title = document.title.replace(/^\(\d+\) /, "");
    };
  }, [total]);
  const counts = new Map(
    (active && !summary.isError ? (summary.data ?? []) : []).map(
      ({ projectId, unread }) => [projectId, unread],
    ),
  );
  return (
    <AccountSocket.Provider value={active ? socket : null}>
      <Unread.Provider value={counts}>
        {children}
        <NotificationPresenter socket={active ? socket : null} />
      </Unread.Provider>
    </AccountSocket.Provider>
  );
}

export function useUnread(projectId?: string) {
  const counts = useContext(Unread);
  const active = projectId ? (counts.get(projectId) ?? 0) : 0;
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return { counts, active, other: total - active, total };
}

export function UnreadBadge({
  count,
  other = false,
}: {
  count: number;
  other?: boolean;
}) {
  if (!count) return null;
  return (
    <span
      className="workspace-unread"
      data-other={other || undefined}
      aria-hidden="true"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
