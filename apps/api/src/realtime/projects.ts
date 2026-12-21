import type {
  IncomingMessage,
  Server as HttpServer,
  ServerResponse,
} from "node:http";
import {
  projectSubscriptionSchema,
  chatSubscription,
  chatTyping,
  type ChatSubscription,
  type ProjectInvalidation,
} from "@probu/contracts";
import { fromNodeHeaders } from "better-auth/node";
import { and, eq, gt, sql } from "drizzle-orm";
import { Server, type Socket } from "socket.io";
import { matchesOrigin } from "../http/origin.js";
import type { createHumanAuth } from "../auth/service.js";
import { projectMemberships, session } from "../db/schema/index.js";
import type { Database } from "../tasks/provision.js";

import { visibleConversation } from "../chat/policy.js";
import type { ChatChange } from "../chat/service.js";

type Ack = (result: { ok: boolean }) => void;
type Identity = { sessionId: string; userId: string };
type Subscription = Identity & {
  projectId?: string;
  attempt: number;
  chatAttempt?: number;
  conversation?: ChatSubscription;
  chatWatch?: boolean;
  accountProjects?: Set<string>;
  watchAttempt?: number;
  vaultWatch?: boolean;
  typingUntil?: number;
  lastTyping?: number;
  typingAttempt?: number;
};
type Events = {
  subscribe: (input: unknown, reply: Ack) => void;
  "project:unsubscribe": () => void;
  "notifications:watch": (reply: Ack) => void;
  "chat:subscribe": (input: unknown, reply: Ack) => void;
  "chat:unsubscribe": () => void;
  "chat:watch": (enabled: unknown, reply: Ack) => void;
  "chat:typing": (input: unknown) => void;
  "vault:watch": (enabled: unknown) => void;
};
type Updates = {
  "project:changed": (event: ProjectInvalidation) => void;
  "notifications:unread": () => void;
  "notifications:reset": () => void;
  "notifications:settings": () => void;
  "notifications:message": (
    hint: ChatSubscription & { messageId: string; threadRootId?: string },
  ) => void;
  "vault:changed": () => void;
  "project:access-lost": () => void;
  "chat:access-lost": (room: ChatSubscription) => void;
  "chat:changed": (room: ChatSubscription) => void;
  "chat:list-changed": () => void;
  "chat:presence": (
    event: ChatSubscription & { online: string[]; typing: string[] },
  ) => void;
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
  webOrigin?: string,
) {
  let io:
    Server<Events, Updates, Record<string, never>, Subscription> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let generation = 0;
  const pendingRevocations = new Set<Promise<void>>();
  const pendingEvents = new Map<string, ProjectInvalidation>();
  let publishing = false;
  const room = (id: string) => `project:${id}`;

  const chatRoom = (scope: ChatSubscription) =>
    `chat:${scope.projectId}:${scope.conversationId}`;
  const matches = (socket: ProjectSocket, scope: ChatSubscription) =>
    socket.data.conversation?.projectId === scope.projectId &&
    socket.data.conversation.conversationId === scope.conversationId;
  const pendingChat = new Map<string, ChatChange>();
  const pendingPresence = new Map<string, ChatSubscription>();
  let chatTimer: ReturnType<typeof setTimeout> | undefined;
  let presenceTimer: ReturnType<typeof setInterval> | undefined;
  let flushingChat = false;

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
    apply: (allowed: boolean, chatAllowed: boolean) => void,
    scope?: ChatSubscription,
  ) {
    const { sessionId, userId } = socket.data;
    while (socket.connected) {
      if (pendingRevocations.size) await Promise.all(pendingRevocations);
      const observed = generation;
      let result: { expiresAt: Date; member: string | null } | undefined;
      let chatAllowed = false;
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
              gt(session.expiresAt, sql`clock_timestamp() at time zone 'UTC'`),
            ),
          );
        if (scope && result?.member && scope.projectId === projectId)
          chatAllowed = Boolean(
            await visibleConversation(
              db,
              { kind: "human", id: userId },
              projectId,
              scope.conversationId,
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
      apply(Boolean(result.member), chatAllowed);
      return;
    }
  }

  function evict(socket: ProjectSocket, projectId: string) {
    if (socket.data.projectId !== projectId) return;
    socket.data.projectId = undefined;
    socket.data.vaultWatch = false;
    socket.data.chatWatch = false;
    leaveChat(socket);
    void socket.leave(room(projectId));
    socket.emit("project:access-lost");
  }

  async function recheck() {
    if (!io) return;
    for (const socket of io.sockets.sockets.values()) {
      const id = socket.data.projectId;
      if (id) await revalidate(socket, id);
      else if (socket.data.accountProjects)
        await check(socket, "00000000-0000-4000-8000-000000000000", () => {});
    }
  }

  function revalidate(socket: ProjectSocket, projectId: string) {
    const scope = socket.data.conversation;
    return check(
      socket,
      projectId,
      (allowed, chatAllowed) => {
        if (!allowed) evict(socket, projectId);
        else if (scope && !chatAllowed && matches(socket, scope)) {
          leaveChat(socket);
          socket.emit("chat:access-lost", scope);
        }
      },
      scope,
    );
  }

  function leaveChat(socket: ProjectSocket) {
    socket.data.chatAttempt = (socket.data.chatAttempt ?? 0) + 1;
    const scope = socket.data.conversation;
    socket.data.conversation = undefined;
    socket.data.typingUntil = undefined;
    if (scope) {
      void socket.leave(chatRoom(scope));
      queuePresence(scope);
    }
  }

  function candidateSockets(key: string) {
    return [...(io?.sockets.adapter.rooms.get(key) ?? [])].flatMap((id) => {
      const socket = io?.sockets.sockets.get(id);
      return socket ? [socket] : [];
    });
  }

  function scheduleChat() {
    if (!io || chatTimer || flushingChat) return;
    chatTimer = setTimeout(() => {
      chatTimer = undefined;
      void flushChat().catch(() =>
        console.error("Chat realtime delivery failed."),
      );
    }, 90);
    chatTimer.unref();
  }

  function queuePresence(scope: ChatSubscription) {
    pendingPresence.set(chatRoom(scope), scope);
    scheduleChat();
  }

  async function broadcastPresence(scope: ChatSubscription) {
    const observed = generation;
    const authorized: ProjectSocket[] = [];
    for (const socket of candidateSockets(chatRoom(scope))) {
      await check(
        socket,
        scope.projectId,
        (member, allowed) => {
          if (!member) evict(socket, scope.projectId);
          else if (matches(socket, scope)) {
            if (allowed) authorized.push(socket);
            else {
              leaveChat(socket);
              socket.emit("chat:access-lost", scope);
            }
          }
        },
        scope,
      );
    }
    if (generation !== observed || pendingRevocations.size) {
      queuePresence(scope);
      return;
    }
    const current = authorized.filter((s) => s.connected && matches(s, scope));
    const online = [...new Set(current.map((s) => s.data.userId))];
    const typing = [
      ...new Set(
        current
          .filter((s) => (s.data.typingUntil ?? 0) > Date.now())
          .map((s) => s.data.userId),
      ),
    ];
    for (const socket of current)
      socket.emit("chat:presence", { ...scope, online, typing });
  }

  async function flushChat() {
    flushingChat = true;
    try {
      const events = [...pendingChat.values()];
      const presence = [...pendingPresence.values()];
      pendingChat.clear();
      pendingPresence.clear();
      const notified = new Set<string>();
      const accountNotified = new Set<string>();
      for (const {
        projectId,
        conversationId,
        change,
        actorId,
        kind,
        messageId,
        threadRootId,
      } of events) {
        const scope = { projectId, conversationId };
        if (kind === "shared" && (change === "message" || change === "created"))
          publish({ projectId, domain: "chat" });
        if (change !== "reaction" && change !== "created") {
          for (const socket of candidateSockets("notifications")) {
            if (
              (!messageId && accountNotified.has(socket.id)) ||
              !socket.data.accountProjects?.has(projectId) ||
              (change === "read" && socket.data.userId !== actorId)
            )
              continue;
            await check(
              socket,
              projectId,
              (_member, allowed) => {
                if (!allowed) return;
                if ((change === "message" && !messageId) || change === "read")
                  socket.emit("notifications:reset");
                if (messageId && actorId !== socket.data.userId)
                  socket.emit("notifications:message", {
                    ...scope,
                    messageId,
                    threadRootId,
                  });
                if (!accountNotified.has(socket.id)) {
                  accountNotified.add(socket.id);
                  socket.emit("notifications:unread");
                }
              },
              scope,
            );
          }
        }
        for (const socket of candidateSockets(room(projectId))) {
          if (!socket.data.chatWatch) continue;
          const active = matches(socket, scope);
          const listChanged =
            change !== "reaction" &&
            (change !== "read" || socket.data.userId === actorId);
          if (
            (!active || change === "read" || change === "created") &&
            (!listChanged || notified.has(socket.id))
          )
            continue;
          await check(
            socket,
            projectId,
            (member, allowed) => {
              if (!member) evict(socket, projectId);
              if (!socket.data.chatWatch || socket.data.projectId !== projectId)
                return;
              if (!allowed && matches(socket, scope)) {
                leaveChat(socket);
                socket.emit("chat:access-lost", scope);
              }
              if (!allowed) return;
              if (
                (change === "message" || change === "reaction") &&
                matches(socket, scope)
              )
                socket.emit("chat:changed", scope);
              if (listChanged && !notified.has(socket.id)) {
                notified.add(socket.id);
                socket.emit("chat:list-changed");
              }
            },
            scope,
          );
        }
      }
      for (const scope of presence) await broadcastPresence(scope);
    } finally {
      flushingChat = false;
      if (pendingChat.size || pendingPresence.size) scheduleChat();
    }
  }

  function publishChat(event: ChatChange) {
    if (!io) return;
    const key =
      event.change === "read"
        ? event.actorId
        : (event.messageId ?? event.change);
    pendingChat.set(`${chatRoom(event)}:${event.change}:${key}`, event);
    scheduleChat();
  }

  async function flush() {
    if (publishing) return;
    publishing = true;
    try {
      for (const [key, event] of pendingEvents) {
        pendingEvents.delete(key);
        if (event.domain === "members") {
          for (const socket of candidateSockets("notifications")) {
            await check(socket, event.projectId, (member) => {
              const projects = socket.data.accountProjects;
              if (!projects) return;
              const previously = projects.has(event.projectId);
              if (member) projects.add(event.projectId);
              else projects.delete(event.projectId);
              if (previously || member) {
                socket.emit("notifications:reset");
                socket.emit("notifications:unread");
              }
            });
          }
        }
        const sockets = io?.sockets.adapter.rooms.get(room(event.projectId));
        for (const socketId of [...(sockets ?? [])]) {
          const socket = io?.sockets.sockets.get(socketId);
          if (!socket) continue;
          await check(socket, event.projectId, (allowed) => {
            if (!allowed) evict(socket, event.projectId);
            else if (socket.data.projectId === event.projectId) {
              if (event.domain === "vault") {
                if (socket.data.vaultWatch) socket.emit("vault:changed");
              } else socket.emit("project:changed", event);
            }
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

  function attach(server: HttpServer, sharedUpgrade = false) {
    const origin = new URL(String(auth.options.baseURL));
    io = new Server(server, {
      path: "/api/realtime",
      maxHttpBufferSize: 1024,
      destroyUpgrade: !sharedUpgrade,
      cors: webOrigin
        ? {
            origin: webOrigin,
            credentials: true,
            methods: ["GET", "POST"],
          }
        : undefined,
      allowRequest(request, callback) {
        callback(
          null,
          webOrigin
            ? request.headers.host === origin.host &&
                request.headers.origin === webOrigin
            : matchesOrigin(origin, request.headers),
        );
      },
    });
    if (webOrigin) {
      io.engine.use(
        (
          request: IncomingMessage,
          _response: ServerResponse,
          next: (error?: Error) => void,
        ) => {
          if (
            request.headers.host !== origin.host ||
            request.headers.origin !== webOrigin
          )
            next(new Error("Invalid realtime origin."));
          else next();
        },
      );
    }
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
      socket.on("project:unsubscribe", () => {
        socket.data.attempt++;
        socket.data.vaultWatch = false;
        socket.data.chatWatch = false;
        leaveChat(socket);
        if (socket.data.projectId)
          void socket.leave(room(socket.data.projectId));
        socket.data.projectId = undefined;
      });
      socket.on("notifications:watch", (reply) => {
        if (typeof reply !== "function") return;
        if (socket.data.accountProjects) return reply({ ok: true });
        const { userId, sessionId } = socket.data;
        void db
          .select({ projectId: projectMemberships.projectId })
          .from(session)
          .leftJoin(
            projectMemberships,
            eq(projectMemberships.userId, session.userId),
          )
          .where(
            and(
              eq(session.id, sessionId),
              eq(session.userId, userId),
              gt(session.expiresAt, sql`clock_timestamp() at time zone 'UTC'`),
            ),
          )
          .then((rows) => {
            if (!socket.connected) return;
            if (!rows.length) return reply({ ok: false });
            socket.data.accountProjects = new Set(
              rows.flatMap(({ projectId }) => (projectId ? [projectId] : [])),
            );
            void socket.join("notifications");
            reply({ ok: true });
          })
          .catch(() => reply({ ok: false }));
      });
      socket.on("vault:watch", (enabled) => {
        socket.data.vaultWatch =
          enabled === true && Boolean(socket.data.projectId);
      });
      socket.on("chat:watch", (enabled, reply) => {
        if (typeof reply !== "function") return;
        const attempt = (socket.data.watchAttempt ?? 0) + 1;
        socket.data.watchAttempt = attempt;
        if (enabled === false) {
          socket.data.chatWatch = false;
          leaveChat(socket);
          return reply({ ok: true });
        }
        const projectId = socket.data.projectId;
        if (enabled !== true || !projectId) return reply({ ok: false });
        void check(socket, projectId, (allowed) => {
          if (
            !allowed ||
            socket.data.projectId !== projectId ||
            socket.data.watchAttempt !== attempt
          )
            return reply({ ok: false });
          socket.data.chatWatch = true;
          reply({ ok: true });
        });
      });
      socket.on("chat:subscribe", (input, reply) => {
        if (typeof reply !== "function") return;
        const result = chatSubscription.safeParse(input);
        leaveChat(socket);
        if (
          !result.success ||
          socket.data.projectId !== result.data.projectId ||
          !socket.data.chatWatch
        )
          return reply({ ok: false });
        const scope = result.data;
        const attempt = socket.data.chatAttempt;
        void check(
          socket,
          scope.projectId,
          (member, allowed) => {
            if (
              !member ||
              !allowed ||
              socket.data.chatAttempt !== attempt ||
              !socket.data.chatWatch
            )
              return reply({ ok: false });
            socket.data.conversation = scope;
            void socket.join(chatRoom(scope));
            reply({ ok: true });
            queuePresence(scope);
          },
          scope,
        );
      });
      socket.on("chat:unsubscribe", () => leaveChat(socket));
      socket.on("disconnect", () => leaveChat(socket));
      socket.on("chat:typing", (input) => {
        const parsed = chatTyping.safeParse(input);
        const scope = socket.data.conversation;
        if (!scope || !parsed.success || !matches(socket, parsed.data)) return;
        const time = Date.now();
        if (parsed.data.typing && time - (socket.data.lastTyping ?? 0) < 350)
          return;
        if (parsed.data.typing) socket.data.lastTyping = time;
        const attempt = socket.data.chatAttempt;
        const typingAttempt = (socket.data.typingAttempt ?? 0) + 1;
        socket.data.typingAttempt = typingAttempt;
        void check(
          socket,
          scope.projectId,
          (member, allowed) => {
            if (!member) evict(socket, scope.projectId);
            if (
              attempt !== socket.data.chatAttempt ||
              typingAttempt !== socket.data.typingAttempt
            )
              return;
            if (!allowed) {
              leaveChat(socket);
              socket.emit("chat:access-lost", scope);
              return;
            }
            socket.data.typingUntil = parsed.data.typing
              ? Date.now() + 4500
              : undefined;
            queuePresence(scope);
          },
          scope,
        );
      });
      socket.on("subscribe", (input, reply) => {
        if (typeof reply !== "function") return;
        const parsed = projectSubscriptionSchema.safeParse(input);
        if (!parsed.success) return reply({ ok: false });
        const attempt = ++socket.data.attempt;
        leaveChat(socket);
        socket.data.chatWatch = false;
        if (socket.data.projectId)
          void socket.leave(room(socket.data.projectId));
        socket.data.projectId = undefined;
        socket.data.vaultWatch = false;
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
    presenceTimer = setInterval(() => {
      for (const socket of io?.sockets.sockets.values() ?? []) {
        const { conversation, typingUntil } = socket.data;
        if (conversation && typingUntil && typingUntil <= Date.now()) {
          socket.data.typingUntil = undefined;
          queuePresence(conversation);
        }
      }
    }, 1000);
    presenceTimer.unref();
  }

  return {
    attach,
    publish,
    publishChat,
    notificationSettingsChanged(userId: string) {
      for (const socket of candidateSockets("notifications")) {
        if (socket.data.userId === userId) {
          socket.emit("notifications:reset");
          socket.emit("notifications:settings");
        }
      }
    },
    revoke,
    async close() {
      clearInterval(timer);
      clearInterval(presenceTimer);
      clearTimeout(chatTimer);
      const server = io;
      io = undefined;
      await server?.close();
      pendingChat.clear();
      pendingPresence.clear();
    },
  };
}
