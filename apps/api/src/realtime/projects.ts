import type { Server as HttpServer } from "node:http";
import {
  projectSubscriptionSchema,
  type ProjectInvalidation,
} from "@probu/contracts";
import { fromNodeHeaders } from "better-auth/node";
import { and, eq, gt, sql } from "drizzle-orm";
import { Server, type Socket } from "socket.io";
import type { createHumanAuth } from "../auth/service.js";
import { projectMemberships, session } from "../db/schema/index.js";
import type { Database } from "../tasks/provision.js";

type Identity = { sessionId: string; userId: string };
type Subscription = Identity & { projectId?: string; attempt: number };
type Events = {
  subscribe: (input: unknown, reply: (result: { ok: boolean }) => void) => void;
};
type Updates = {
  "project:changed": (event: ProjectInvalidation) => void;
  "project:access-lost": () => void;
};
type ProjectSocket = Socket<
  Events,
  Updates,
  Record<string, never>,
  Subscription
>;

export function projectRealtime(
  db: Database,
  auth: ReturnType<typeof createHumanAuth>,
) {
  let io:
    Server<Events, Updates, Record<string, never>, Subscription> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let generation = 0;
  const pendingRevocations = new Set<Promise<void>>();
  const pendingEvents = new Map<string, ProjectInvalidation>();
  let publishing = false;
  const room = (id: string) => `project:${id}`;

  async function revoke<T>(work: () => Promise<T>) {
    const operation = Promise.resolve().then(work);
    const fence = operation.then(
      () => {},
      () => {},
    );
    generation++;
    pendingRevocations.add(fence);
    try {
      return await operation;
    } finally {
      generation++;
      pendingRevocations.delete(fence);
      void recheck();
    }
  }

  async function check(
    socket: ProjectSocket,
    projectId: string,
    apply: (allowed: boolean) => void,
  ) {
    const { sessionId, userId } = socket.data;
    while (socket.connected) {
      if (pendingRevocations.size) await Promise.all(pendingRevocations);
      const observed = generation;
      let result: { expiresAt: Date; member: string | null } | undefined;
      try {
        [result] = await db
          .select({
            expiresAt: session.expiresAt,
            member: projectMemberships.userId,
          })
          .from(session)
          .leftJoin(
            projectMemberships,
            and(
              eq(projectMemberships.projectId, projectId),
              eq(projectMemberships.userId, session.userId),
            ),
          )
          .where(
            and(
              eq(session.id, sessionId),
              eq(session.userId, userId),
              gt(session.expiresAt, sql`clock_timestamp()`),
            ),
          );
      } catch {
        // A failed authorization lookup grants no delivery.
      }
      if (pendingRevocations.size || observed !== generation) continue;
      if (!socket.connected) return;
      if (!result || result.expiresAt.getTime() <= Date.now()) {
        socket.emit("project:access-lost");
        socket.disconnect(true);
        return;
      }
      apply(Boolean(result.member));
      return;
    }
  }

  function evict(socket: ProjectSocket, projectId: string) {
    if (socket.data.projectId !== projectId) return;
    socket.data.projectId = undefined;
    void socket.leave(room(projectId));
    socket.emit("project:access-lost");
  }

  async function recheck() {
    if (!io) return;
    for (const socket of io.sockets.sockets.values()) {
      const id = socket.data.projectId;
      if (id)
        await check(socket, id, (allowed) => {
          if (!allowed) evict(socket, id);
        });
    }
  }

  async function flush() {
    if (publishing) return;
    publishing = true;
    try {
      for (const [key, event] of pendingEvents) {
        pendingEvents.delete(key);
        const sockets = io?.sockets.adapter.rooms.get(room(event.projectId));
        for (const socketId of [...(sockets ?? [])]) {
          const socket = io?.sockets.sockets.get(socketId);
          if (!socket) continue;
          await check(socket, event.projectId, (allowed) => {
            if (!allowed) evict(socket, event.projectId);
            else if (socket.data.projectId === event.projectId)
              socket.emit("project:changed", event);
          });
        }
      }
    } finally {
      publishing = false;
    }
  }

  function publish(event: ProjectInvalidation) {
    if (!io) return;
    pendingEvents.set(`${event.projectId}:${event.domain}`, event);
    void flush().catch(() =>
      console.error("Project realtime delivery failed."),
    );
  }

  function attach(server: HttpServer) {
    const origin = new URL(String(auth.options.baseURL));
    io = new Server(server, {
      path: "/api/realtime",
      maxHttpBufferSize: 1024,
      allowRequest(request, callback) {
        const { headers } = request;
        callback(
          null,
          headers.origin === origin.origin ||
            (!headers.origin &&
              headers.host === origin.host &&
              headers["sec-fetch-site"] === "same-origin"),
        );
      },
    });
    io.use(async (socket, next) => {
      try {
        const current = await auth.api.getSession({
          headers: fromNodeHeaders(socket.request.headers),
          query: { disableRefresh: true, disableCookieCache: true },
        });
        if (!current) return next(new Error("SIGN_IN_REQUIRED"));
        socket.data = {
          sessionId: current.session.id,
          userId: current.user.id,
          attempt: 0,
        };
        next();
      } catch {
        next(new Error("AUTH_UNAVAILABLE"));
      }
    });
    io.on("connection", (socket) => {
      socket.on("subscribe", (input, reply) => {
        if (typeof reply !== "function") return;
        const parsed = projectSubscriptionSchema.safeParse(input);
        if (!parsed.success) return reply({ ok: false });
        const attempt = ++socket.data.attempt;
        if (socket.data.projectId)
          void socket.leave(room(socket.data.projectId));
        socket.data.projectId = undefined;
        const { projectId } = parsed.data;
        void check(socket, projectId, (allowed) => {
          if (attempt !== socket.data.attempt || !allowed)
            return reply({ ok: false });
          socket.data.projectId = projectId;
          void socket.join(room(projectId));
          reply({ ok: true });
        });
      });
    });
    let checking = false;
    timer = setInterval(() => {
      if (checking) return;
      checking = true;
      void recheck().finally(() => {
        checking = false;
      });
    }, 15_000);
    timer.unref();
  }

  return {
    attach,
    publish,
    revoke,
    async close() {
      clearInterval(timer);
      await io?.close();
    },
  };
}
