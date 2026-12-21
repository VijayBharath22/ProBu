import { createHash } from "node:crypto";
import type { AgentActor } from "../agents/guard.js";
import {
  editDocumentBlocks,
  readDocumentBlocks,
  type AgentDocumentOps,
} from "../documents/agent-blocks.js";
import { documentUnavailable } from "../documents/policy.js";
import { ProjectError } from "../http/project-error.js";
import type { IncomingMessage as UpgradeRequest, Server } from "node:http";
import type { Duplex } from "node:stream";
import {
  Hocuspocus,
  IncomingMessage,
  MessageType,
  type Document,
  type WebSocketLike,
} from "@hocuspocus/server";
import {
  documentIdSchema,
  documentLimits,
  documentSchemaVersion,
} from "@probu/contracts";
import crossws from "crossws/adapters/node";
import type { WebSocket } from "ws";
import * as Y from "yjs";
import {
  messageYjsSyncStep1,
  messageYjsSyncStep2,
  messageYjsUpdate,
} from "y-protocols/sync";
import { z } from "zod";
import type { createHumanAuth } from "../auth/service.js";
import {
  extractDocument,
  type documentProjection,
} from "../documents/projection.js";
import { matchesOrigin } from "../http/origin.js";
import {
  allowedDocuments,
  authorizationKey,
  authorizeDocument,
  readUpgradeIdentity,
  type Database,
  type DocumentIdentity,
  type UpgradeIdentity,
} from "./auth.js";
import {
  loadDocumentSnapshot,
  loadAgentDocument,
  saveAgentDocument,
  mergeCheckedSnapshot,
  snapshotDigest,
  storeDocumentSnapshot,
} from "./store.js";

type SocketState = {
  raw: WebSocket;
  upgrade: UpgradeIdentity;
  identity?: DocumentIdentity;
  address?: string;
  pendingBytes: number;
  pendingCount: number;
  rate: { until: number; frames: number; bytes: number };
  outgoing: Uint8Array[];
  outgoingBytes: number;
  revoked: boolean;
  awarenessId?: number;
  release?: () => void;
  authDeadline?: ReturnType<typeof setTimeout>;
};
type Context =
  | { socket: SocketState }
  | { direct: { projectId: string; documentId: string } };

function socketContext(context: Context) {
  if (!("socket" in context)) throw denied();
  return context.socket;
}
const durableOrigin = { source: "local", skipStoreHooks: true } as const;
type Snapshot = {
  document: Document;
  digest: string;
  revision: bigint;
  bytes: number;
  editor?: DocumentIdentity;
  references: ReadonlySet<string>;
  dirtySince?: number;
  failedSince?: number;
  retry?: ReturnType<typeof setTimeout>;
  retryDelay: number;
};

const mib = 1024 * 1024;
const totalDocumentBytes = 32 * mib;
const denied = () =>
  Object.assign(new Error("Document access denied"), {
    code: 4403,
    reason: "document-unavailable",
  });
const relativeId = z.strictObject({
  client: z.int().nonnegative(),
  clock: z.int().nonnegative(),
});
const coordinates = z
  .strictObject({
    type: relativeId.nullish(),
    tname: z.literal("body").nullish(),
    item: relativeId.nullish(),
    assoc: z.int().min(-1).max(1).optional(),
  })
  .refine((position) => position.type != null || position.tname === "body");
const cursorSchema = z.strictObject({ anchor: coordinates, head: coordinates });

export function collaborationServer(
  db: Database,
  auth: ReturnType<typeof createHumanAuth>,
  timing: {
    debounce: number;
    maxDebounce: number;
    revocationInterval: number;
    maxDocumentBytes?: number;
    maxConnections?: number;
  } = { debounce: 2000, maxDebounce: 10_000, revocationInterval: 15_000 },
  projection?: ReturnType<typeof documentProjection>,
  webOrigin?: string,
) {
  const origin = new URL(String(auth.options.baseURL));
  const snapshotMax = timing.maxDocumentBytes ?? documentLimits.snapshotBytes;
  const connectionMax = timing.maxConnections ?? 100;
  const frameMax = snapshotMax + 1024;
  const pendingFrameBytes = frameMax + 64 * 1024;

  const sockets = new Set<SocketState>();
  const snapshots = new Map<string, Snapshot>();
  const cleaning = new Set<string>();
  const documentQueues = new Map<string, Promise<void>>();
  const revocations = new Set<Promise<void>>();
  let generation = 0;
  let stopping = false;
  let pendingUpgrades = 0;
  let pendingDownloadBytes = 0;
  let pendingUploadBytes = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let recheckRunning = false;

  function clearOutgoing(socket: SocketState) {
    pendingDownloadBytes -= socket.outgoingBytes;
    socket.outgoingBytes = 0;
    socket.outgoing.length = 0;
  }

  function closeSocket(socket: SocketState, code: number, reason: string) {
    if (socket.revoked) return;
    socket.revoked = true;
    clearOutgoing(socket);
    const doc =
      socket.identity && snapshots.get(socket.identity.documentId)?.document;
    for (const connection of doc?.getConnections() ?? []) {
      if (socketContext(connection.context as Context) === socket)
        connection.readOnly = true;
    }
    socket.raw.close(code, reason);
  }

  function send(socket: SocketState, bytes: Uint8Array) {
    if (socket.revoked) return;
    if (socket.upgrade.expiresAt.getTime() <= Date.now()) {
      closeSocket(socket, 4403, "document-unavailable");
      return;
    }
    if (revocations.size) {
      if (
        socket.outgoing.length >= 32 ||
        socket.outgoingBytes + bytes.byteLength > pendingFrameBytes ||
        pendingDownloadBytes + bytes.byteLength > totalDocumentBytes
      ) {
        closeSocket(socket, 4408, "busy");
        return;
      }
      socket.outgoing.push(bytes);
      socket.outgoingBytes += bytes.byteLength;
      pendingDownloadBytes += bytes.byteLength;
      return;
    }
    if (socket.raw.bufferedAmount + bytes.byteLength > pendingFrameBytes) {
      closeSocket(socket, 4408, "busy");
      return;
    }
    socket.raw.send(bytes);
  }

  function drain() {
    if (revocations.size) return;
    for (const socket of sockets) {
      const queue = [...socket.outgoing];
      clearOutgoing(socket);
      for (const bytes of queue) {
        if (socket.revoked || socket.raw.readyState !== socket.raw.OPEN) break;
        send(socket, bytes);
      }
    }
  }

  async function checkConnections() {
    const active = [...sockets].flatMap((socket) =>
      socket.identity && !socket.revoked
        ? [{ socket, identity: socket.identity }]
        : [],
    );
    try {
      const allowed = await allowedDocuments(
        db,
        active.map(({ identity }) => identity),
      );
      for (const { socket, identity } of active)
        if (!allowed.has(authorizationKey(identity)))
          closeSocket(socket, 4403, "document-unavailable");
    } catch {
      for (const { socket } of active) closeSocket(socket, 1013, "busy");
    }
  }

  async function revoke<T>(work: () => Promise<T>): Promise<T> {
    const result = Promise.resolve().then(work);
    const fence = result.then(checkConnections, checkConnections);
    generation++;
    revocations.add(fence);
    try {
      return await result;
    } finally {
      await fence;
      generation++;
      revocations.delete(fence);
      drain();
    }
  }

  async function admitted(socket: SocketState) {
    while (revocations.size) await Promise.all(revocations);
    if (
      socket.revoked ||
      socket.raw.readyState !== socket.raw.OPEN ||
      socket.upgrade.expiresAt.getTime() <= Date.now()
    )
      throw denied();
  }

  function status(
    snapshot: Snapshot,
    state: "saving" | "saved" | "failed" | "read-only",
  ) {
    return JSON.stringify({
      type: "persistence",
      state,
      revision: snapshot.revision.toString(),
      ...(state === "saved" ? { digest: snapshot.digest } : {}),
    });
  }

  function queueDocument(documentId: string) {
    const previous = documentQueues.get(documentId);
    let release!: () => void;
    const present = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = (previous ?? Promise.resolve()).then(() => present);
    documentQueues.set(documentId, tail);
    void tail.then(() => {
      if (documentQueues.get(documentId) === tail)
        documentQueues.delete(documentId);
    });
    return { previous, release };
  }

  function releaseFrame(socket: SocketState, bytes: number) {
    if (!socket.pendingCount) return;
    socket.pendingCount--;
    socket.pendingBytes -= bytes;
    pendingUploadBytes -= bytes;
  }

  function availableBytes(documentId: string) {
    let used = 0;
    for (const [id, entry] of snapshots)
      if (id !== documentId) used += entry.bytes;
    return Math.max(0, Math.min(snapshotMax, totalDocumentBytes - used));
  }

  async function persist(snapshot: Snapshot) {
    const editor = snapshot.editor;
    if (!editor || !snapshot.dirtySince) return;
    for (let attempt = 0; attempt < 3; attempt++) {
      const state = Y.encodeStateAsUpdate(snapshot.document);
      const digest = snapshotDigest(snapshot.document);
      const references = extractDocument(state).fileIds;
      const referencesChanged =
        references.size !== snapshot.references.size ||
        [...references].some((id) => !snapshot.references.has(id));
      const result = await storeDocumentSnapshot(
        db,
        editor,
        snapshot.revision,
        documentSchemaVersion,
        state,
        referencesChanged ? references : undefined,
      );
      if (result.outcome === "deleted") return;
      if (result.outcome === "saved") {
        snapshot.revision = result.revision;
        snapshot.references = references;
        projection?.queue(snapshot.document.name);
        snapshot.digest = digest;
        snapshot.failedSince = undefined;
        snapshot.retryDelay = 1000;
        clearTimeout(snapshot.retry);
        snapshot.retry = undefined;
        if (snapshot.digest === snapshotDigest(snapshot.document))
          snapshot.dirtySince = undefined;
        snapshot.document.broadcastStateless(status(snapshot, "saved"));
        return;
      }
      if (result.state) mergeDurableState(snapshot, result.state);
      snapshot.revision = result.revision;
    }
    throw new Error("Document snapshot write conflicted");
  }

  function mergeDurableState(snapshot: Snapshot, state: Uint8Array) {
    const current = Y.encodeStateAsUpdate(snapshot.document);
    const merged = mergeCheckedSnapshot(
      current,
      state,
      availableBytes(snapshot.document.name),
    );
    if (!merged) throw new ProjectError(413, "DOCUMENT_SIZE");
    Y.applyUpdate(snapshot.document, state, durableOrigin);
    snapshot.bytes = merged.byteLength;
  }

  async function openAgentDocument<T>(
    actor: AgentActor,
    documentId: string,
    work: (
      snapshot: Snapshot,
      row: NonNullable<Awaited<ReturnType<typeof loadAgentDocument>>>,
    ) => Promise<T>,
  ) {
    if (
      stopping ||
      cleaning.has(documentId) ||
      !(await loadAgentDocument(db, actor.projectId, documentId))
    )
      throw documentUnavailable();
    const direct = await hocus.openDirectConnection(documentId, {
      direct: { projectId: actor.projectId, documentId },
    });
    const queued = queueDocument(documentId);
    await queued.previous;
    try {
      const snapshot = snapshots.get(documentId);
      const row = await loadAgentDocument(db, actor.projectId, documentId);
      if (!snapshot || !row || row.schemaVersion !== documentSchemaVersion)
        throw documentUnavailable();
      reconcile(snapshot, row);
      return await work(snapshot, row);
    } finally {
      queued.release();
      await direct.disconnect();
    }
  }

  function reconcile(
    snapshot: Snapshot,
    row: NonNullable<Awaited<ReturnType<typeof loadAgentDocument>>>,
  ) {
    if (row.revision <= snapshot.revision) return;
    if (row.state) {
      mergeDurableState(snapshot, row.state);
      if (!snapshot.dirtySince) {
        snapshot.digest = snapshotDigest(snapshot.document);
        snapshot.references = extractDocument(row.state).fileIds;
      }
    }
    snapshot.revision = row.revision;
    if (!snapshot.dirtySince)
      snapshot.document.broadcastStateless(status(snapshot, "saved"));
  }

  const hocus = new Hocuspocus<Context>({
    debounce: timing.debounce,
    maxDebounce: timing.maxDebounce,
    maxPendingDocuments: 1,
    maxUnauthenticatedQueueMessages: 16,
    maxUnauthenticatedQueueSize: 64 * 1024,
    timeout: 30_000,
    authenticationTimeout: 15_000,
    unloadImmediately: true,

    async onAuthenticate({ documentName, requestParameters, context }) {
      const socket = socketContext(context);
      if (cleaning.has(documentName)) throw new Error("busy");
      let version: number;
      while (true) {
        await admitted(socket);
        const observed = generation;
        const permitted = await authorizeDocument(
          db,
          socket.upgrade,
          documentName,
        );
        await admitted(socket);
        if (generation !== observed) continue;
        if (!permitted) throw denied();
        if (cleaning.has(documentName)) throw new Error("busy");
        version = permitted.schemaVersion;
        socket.identity = {
          ...socket.upgrade,
          expiresAt: permitted.expiresAt,
          documentId: documentName,
          projectId: permitted.projectId,
        };
        break;
      }
      if (
        requestParameters.get("sv") !== String(documentSchemaVersion) ||
        version !== documentSchemaVersion
      )
        throw new Error("schema-mismatch");
      const docPeers = [...sockets].filter(
        (peer) => !peer.revoked && peer.identity?.documentId === documentName,
      );
      const assigned = new Set(
        [...sockets].flatMap((peer) =>
          peer.identity ? [peer.identity.documentId] : [],
        ),
      );
      if (
        docPeers.length > 20 ||
        new Set([...snapshots.keys(), ...assigned]).size > 50
      )
        throw new Error("busy");
    },

    async onLoadDocument({ document, context }) {
      if (!snapshots.has(document.name) && snapshots.size >= 50)
        throw new Error("busy");
      const row =
        "direct" in context
          ? await loadAgentDocument(
              db,
              context.direct.projectId,
              context.direct.documentId,
            )
          : await loadDocumentSnapshot(db, context.socket.identity!);
      if ("socket" in context) await admitted(socketContext(context));
      if (!row || row.schemaVersion !== documentSchemaVersion) throw denied();
      const state = row.state;
      if (state && state.byteLength > availableBytes(document.name))
        throw new Error("busy");
      document.getXmlFragment("body");
      if (state) Y.applyUpdate(document, state);
      const initial = Y.encodeStateAsUpdate(document);
      snapshots.set(document.name, {
        document,
        revision: row.revision,
        digest: snapshotDigest(document),
        bytes: initial.byteLength,
        references: extractDocument(initial).fileIds,
        retryDelay: 1000,
      });
      return document;
    },

    async connected({ connection, context, documentName }) {
      const socket = socketContext(context);
      await admitted(socket);
      clearTimeout(socket.authDeadline);
      const snapshot = snapshots.get(documentName)!;
      connection.sendStateless(
        status(
          snapshot,
          snapshot.failedSince
            ? "failed"
            : snapshot.dirtySince
              ? "saving"
              : "saved",
        ),
      );
    },

    async beforeHandleMessage({ context, update }) {
      try {
        await admitted(socketContext(context));
      } catch (error) {
        releaseFrame(socketContext(context), update.byteLength);
        throw error;
      }
    },

    async beforeSync({ context, connection, document, type, payload }) {
      const socket = socketContext(context);
      if (type === messageYjsSyncStep1) {
        await admitted(socket);
        return;
      }
      const { previous, release } = queueDocument(document.name);
      socket.release = () => {
        release();
        socket.release = undefined;
      };
      await previous;
      await admitted(socket);
      const snapshot = snapshots.get(document.name)!;
      if (
        snapshot.failedSince &&
        Date.now() - snapshot.failedSince >= 5 * 60_000
      ) {
        connection.readOnly = true;
        connection.sendStateless(status(snapshot, "read-only"));
        return;
      }
      connection.readOnly = false;
      const max =
        type === messageYjsUpdate ? documentLimits.updateBytes : snapshotMax;
      if (
        (type !== messageYjsUpdate && type !== messageYjsSyncStep2) ||
        payload.byteLength > max
      ) {
        closeSocket(socket, 4409, "document-size-limit");
        throw new Error("Document update exceeds its limit");
      }
      let checked: Uint8Array | null;
      try {
        checked = mergeCheckedSnapshot(
          Y.encodeStateAsUpdate(document),
          payload,
          availableBytes(document.name),
        );
      } catch {
        closeSocket(socket, 4400, "invalid-update");
        throw new Error("Invalid document update");
      }
      if (!checked) {
        closeSocket(socket, 4409, "document-size-limit");
        throw new Error("Document update was rejected");
      }
      snapshot.bytes = checked.byteLength;
    },

    async afterHandleMessage({ context, update }) {
      releaseFrame(socketContext(context), update.byteLength);
      socketContext(context).release?.();
    },

    async beforeHandleAwareness({ states, removedClients, context, document }) {
      if (!context) return;
      const socket = socketContext(context);
      await admitted(socket);
      if (socket.awarenessId === undefined && states.size === 1) {
        const [id] = states.keys();
        if (
          id !== undefined &&
          !document.awareness.getStates().has(id) &&
          ![...sockets].some(
            (peer) =>
              peer !== socket &&
              peer.identity?.documentId === document.name &&
              peer.awarenessId === id,
          )
        )
          socket.awarenessId = id;
      }
      for (const id of removedClients)
        if (id !== socket.awarenessId) removedClients.delete(id);
      for (const [id, state] of states) {
        if (id !== socket.awarenessId) {
          states.delete(id);
          continue;
        }
        const cursor = cursorSchema.safeParse(state.cursor);
        states.set(id, {
          user: { userId: socket.upgrade.userId },
          ...(cursor.success ? { cursor: cursor.data } : {}),
        });
      }
    },

    async onChange({ document, connection }) {
      const snapshot = snapshots.get(document.name);
      if (!snapshot || !connection) return;
      snapshot.editor = socketContext(connection.context as Context).identity!;
      snapshot.bytes = Y.encodeStateAsUpdate(document).byteLength;
      if (!snapshot.dirtySince) {
        snapshot.dirtySince = Date.now();
        document.broadcastStateless(status(snapshot, "saving"));
      }
    },

    async onStoreDocument(payload) {
      const { document } = payload;
      const snapshot = snapshots.get(document.name);
      if (!snapshot || snapshot.document !== document) return;
      const queued = queueDocument(document.name);
      await queued.previous;
      try {
        await persist(snapshot);
      } catch {
        snapshot.failedSince ??= Date.now();
        document.broadcastStateless(status(snapshot, "failed"));
        if (!stopping && !snapshot.retry) {
          snapshot.retry = setTimeout(() => {
            snapshot.retry = undefined;
            if (
              snapshot.failedSince &&
              snapshots.get(document.name) === snapshot
            )
              hocus.storeDocumentHooks(document, payload, true);
          }, snapshot.retryDelay);
          snapshot.retry.unref();
          snapshot.retryDelay = Math.min(30_000, snapshot.retryDelay * 2);
        }
        throw new Error("Could not persist document snapshot");
      } finally {
        queued.release();
      }
    },

    async afterUnloadDocument({ documentName }) {
      const snapshot = snapshots.get(documentName);
      clearTimeout(snapshot?.retry);
      snapshots.delete(documentName);
      if (snapshot?.revision) projection?.queue(documentName, true);
    },
  });

  const transport = crossws({
    serverOptions: { maxPayload: frameMax, perMessageDeflate: false },
    hooks: {
      async upgrade(request) {
        if (
          stopping ||
          pendingUpgrades >= 20 ||
          sockets.size + pendingUpgrades >= connectionMax
        )
          return new Response(null, { status: 503 });
        pendingUpgrades++;
        try {
          const identity = await readUpgradeIdentity(auth, request.headers);
          if (!identity || stopping) return new Response(null, { status: 401 });
          if (
            [...sockets].filter(
              (socket) =>
                socket.upgrade.userId === identity.userId && !socket.revoked,
            ).length >= 5
          )
            return new Response(null, { status: 429 });
          return { context: { identity } };
        } catch {
          return new Response(null, { status: 503 });
        } finally {
          pendingUpgrades--;
        }
      },
      open(peer) {
        const raw = peer.websocket as unknown as WebSocket;
        const socket: SocketState = {
          raw,
          upgrade: peer.context.identity as UpgradeIdentity,
          pendingBytes: 0,
          pendingCount: 0,
          rate: { until: Date.now() + 1000, frames: 0, bytes: 0 },
          outgoing: [],
          outgoingBytes: 0,
          revoked: false,
        };
        if (
          stopping ||
          sockets.size >= connectionMax ||
          [...sockets].filter(
            (other) =>
              other.upgrade.userId === socket.upgrade.userId && !other.revoked,
          ).length >= 5
        ) {
          closeSocket(socket, 4408, "busy");
          return;
        }
        const connection: WebSocketLike = {
          get readyState() {
            return raw.readyState;
          },
          send(bytes) {
            send(socket, bytes as Uint8Array);
          },
          close(code, reason) {
            raw.close(code, reason);
          },
        };
        const client = hocus.handleConnection(
          connection,
          peer.request as Request,
          { socket },
        );
        peers.set(peer, { socket, client });
        sockets.add(socket);
        raw.on("pong", () => client.touch());
        socket.authDeadline = setTimeout(
          () => closeSocket(socket, 4408, "authentication-timeout"),
          15_000,
        );
        socket.authDeadline.unref();
        timer ??= setInterval(() => {
          if (recheckRunning) return;
          recheckRunning = true;
          void checkConnections().finally(() => {
            recheckRunning = false;
          });
        }, timing.revocationInterval);
        timer.unref();
      },
      message(peer, message) {
        const entry = peers.get(peer);
        if (!entry || entry.socket.revoked) return;
        const { socket, client } = entry;
        try {
          const data = message.uint8Array();
          if (
            data.byteLength === 1 &&
            data[0] === MessageType.Pong &&
            socket.identity
          ) {
            client.touch();
            return;
          }
          const now = Date.now();
          if (now >= socket.rate.until)
            socket.rate = { until: now + 1000, frames: 0, bytes: 0 };
          socket.rate.frames++;
          socket.rate.bytes += data.byteLength;
          if (
            socket.rate.frames > 160 ||
            socket.rate.bytes > 2 * pendingFrameBytes
          ) {
            closeSocket(socket, 4408, "busy");
            return;
          }
          const frame = new IncomingMessage(data);
          const address = frame.readVarString();
          const [docId, sessionId, extra] = address.split("\0");
          const type = frame.readVarUint();
          if (
            !documentIdSchema.safeParse(docId).success ||
            extra !== undefined ||
            (sessionId?.length ?? 0) > 128 ||
            (socket.address === undefined &&
              (type !== MessageType.Auth || data.byteLength > 1024)) ||
            (socket.address !== undefined &&
              (socket.address !== address || type === MessageType.Auth)) ||
            ![
              MessageType.Auth,
              MessageType.Sync,
              MessageType.SyncReply,
              MessageType.Awareness,
              MessageType.QueryAwareness,
              MessageType.CLOSE,
            ].includes(type)
          )
            throw new Error("Invalid document frame");
          if (
            [
              MessageType.Awareness,
              MessageType.QueryAwareness,
              MessageType.CLOSE,
            ].includes(type) &&
            data.byteLength > 4096
          )
            throw new Error("Presence frame exceeds its limit");
          const first = socket.address === undefined;
          socket.address = address;
          if (!first) {
            const max = socket.identity ? pendingFrameBytes : 64 * 1024;
            if (
              socket.pendingCount >= 16 ||
              socket.pendingBytes + data.byteLength > max ||
              pendingUploadBytes + data.byteLength > totalDocumentBytes
            ) {
              closeSocket(socket, 4408, "busy");
              return;
            }
            socket.pendingBytes += data.byteLength;
            socket.pendingCount++;
            pendingUploadBytes += data.byteLength;
          }
          client.handleMessage(data);
        } catch {
          closeSocket(socket, 4400, "invalid-update");
        }
      },
      close(peer, { code, reason }) {
        const entry = peers.get(peer);
        if (!entry) return;
        const { socket, client } = entry;
        socket.revoked = true;
        clearOutgoing(socket);
        socket.release?.();
        clearTimeout(socket.authDeadline);
        pendingUploadBytes -= socket.pendingBytes;
        socket.pendingBytes = 0;
        socket.pendingCount = 0;
        sockets.delete(socket);
        peers.delete(peer);
        client.handleClose({ code: code ?? 1000, reason: reason ?? "" });
        if (!sockets.size) {
          clearInterval(timer);
          timer = undefined;
        }
      },
    },
  });
  const peers = new WeakMap<
    object,
    { socket: SocketState; client: ReturnType<typeof hocus.handleConnection> }
  >();

  function upgrade(request: UpgradeRequest, socket: Duplex, head: Buffer) {
    const path = request.url?.split("?")[0];
    if (path === "/api/realtime/" || path === "/api/realtime") return;
    if (path !== "/api/collab") {
      socket.destroy();
      return;
    }
    if (
      request.headers.origin !== (webOrigin ?? origin.origin) ||
      (webOrigin
        ? request.headers.host !== origin.host
        : !matchesOrigin(origin, request.headers))
    ) {
      socket.end(
        "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
      );
      return;
    }
    void transport
      .handleUpgrade(request, socket, head)
      .catch(() => socket.destroy());
  }

  return {
    async readAgentDocument(
      actor: AgentActor,
      documentId: string,
      from: number,
      limit: number,
    ) {
      return openAgentDocument(actor, documentId, async (snapshot) => ({
        revision: snapshot.revision.toString(),
        ...readDocumentBlocks(snapshot.document, from, limit),
      }));
    },
    async applyAgentEdit(
      actor: AgentActor,
      documentId: string,
      operationId: string,
      ops: AgentDocumentOps,
    ) {
      const fingerprint = createHash("sha256")
        .update(JSON.stringify(["edit", documentId, ops]))
        .digest("hex");
      return openAgentDocument(actor, documentId, async (snapshot, row) => {
        const check = {
          operationId,
          fingerprint,
          epoch: row.epoch,
          schemaVersion: documentSchemaVersion,
        };
        const reconcileLatest = async () => {
          const latest = await loadAgentDocument(
            db,
            actor.projectId,
            documentId,
          );
          if (
            !latest ||
            latest.epoch !== row.epoch ||
            latest.schemaVersion !== documentSchemaVersion
          )
            throw documentUnavailable();
          reconcile(snapshot, latest);
        };
        const prior = await saveAgentDocument(db, actor, documentId, {
          ...check,
          revision: row.revision,
        });
        if (prior.outcome === "replayed") {
          // Another process may have committed the receipt after our load.
          if (prior.revision > snapshot.revision) await reconcileLatest();
          return { revision: prior.revision.toString(), changed: false };
        }
        if (snapshot.dirtySince) await persist(snapshot);
        for (let attempt = 0; attempt < 3; attempt++) {
          const clone = new Y.Doc();
          try {
            const live = snapshot.document;
            const original = Y.encodeStateAsUpdate(live);
            Y.applyUpdate(clone, original);
            editDocumentBlocks(clone, ops);
            const update = Y.encodeStateAsUpdate(
              clone,
              Y.encodeStateVector(live),
            );
            const checked = mergeCheckedSnapshot(
              original,
              update,
              availableBytes(documentId),
            );
            if (!checked) throw new ProjectError(413, "DOCUMENT_SIZE");
            const saved = await saveAgentDocument(db, actor, documentId, {
              ...check,
              revision: snapshot.revision,
              state: checked,
            });
            if (saved.outcome === "saved") {
              Y.applyUpdate(live, update, durableOrigin);
              snapshot.revision = saved.revision;
              snapshot.bytes = checked.byteLength;
              snapshot.digest = snapshotDigest(live);
              live.broadcastStateless(status(snapshot, "saved"));
              projection?.queue(documentId, true);
              return { revision: saved.revision.toString(), changed: true };
            }
            await reconcileLatest();
            if (saved.outcome === "replayed")
              return { revision: saved.revision.toString(), changed: false };
          } finally {
            clone.destroy();
          }
        }
        throw new ProjectError(409, "DOCUMENT_STATE_CONFLICT");
      });
    },
    maxDocumentBytes: snapshotMax,
    attach(server: Server) {
      server.on("upgrade", upgrade);
    },
    revoke,
    async offlineDocument(id: string, work: () => Promise<void>) {
      if (
        cleaning.has(id) ||
        snapshots.has(id) ||
        [...sockets].some(({ identity }) => identity?.documentId === id)
      )
        return;
      cleaning.add(id);
      try {
        await work();
      } finally {
        cleaning.delete(id);
      }
    },
    closeDocument(documentId: string) {
      for (const socket of sockets)
        if (socket.identity?.documentId === documentId)
          closeSocket(socket, 4403, "document-unavailable");
    },
    async close() {
      stopping = true;
      clearInterval(timer);
      for (const snapshot of snapshots.values()) clearTimeout(snapshot.retry);
      for (const socket of sockets)
        if (!socket.identity) closeSocket(socket, 1012, "server-restart");
      try {
        await hocus.destroy();
      } finally {
        await transport.close(1012, "server-restart");
      }
    },
  };
}
