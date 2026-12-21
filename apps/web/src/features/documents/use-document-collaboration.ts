import { apiUrl } from "@/lib/api";
import { useEffect, useState } from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import {
  documentCollaborationStatusSchema,
  documentSchemaVersion,
} from "@probu/contracts";
import * as Y from "yjs";
import type { DocumentStatus } from "./document-components";

type Session = { document: Y.Doc; provider: HocuspocusProvider };
const schemaMessage = "Reload to keep editing this document.";

function parseStatus(payload: string) {
  try {
    return documentCollaborationStatusSchema.safeParse(JSON.parse(payload));
  } catch {
    return undefined;
  }
}

export function useDocumentCollaboration(
  documentId: string,
  schemaVersion: number,
) {
  const [session, setSession] = useState<Session>();
  const [status, setStatus] = useState<DocumentStatus>("Connecting");
  const [ready, setReady] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [people, setPeople] = useState<string[]>([]);
  const [restricted, setRestricted] = useState(false);

  useEffect(() => {
    if (schemaVersion !== documentSchemaVersion) return;
    let alive = true;
    let firstSync = false;
    let synced = false;
    let connected = false;
    let ended = false;
    let readOnly = false;
    let failed = false;
    let change = 0;
    let verification = 0;
    let revision = -1n;
    let digest: string | undefined;
    let unsynced = 0;
    let dirty = false;
    const replica = new Y.Doc();
    const url = new URL(apiUrl("/api/collab"), location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("sv", String(schemaVersion));

    function verify() {
      const attempt = ++verification;
      if (!alive || ended) return;
      if (readOnly) {
        setStatus("Read-only");
        return;
      }
      if (!connected || !synced) {
        setStatus(firstSync ? "Offline" : "Connecting");
        return;
      }
      if (failed) {
        setStatus("Couldn't save");
        return;
      }
      if (!digest || unsynced) {
        setStatus("Saving…");
        return;
      }
      setStatus("Saving…");
      const committed = digest;
      const observed = change;
      const local = new Uint8Array(Y.encodeSnapshot(Y.snapshot(replica)));
      if (!crypto.subtle) {
        setStatus("Couldn't save");
        return;
      }
      void crypto.subtle
        .digest("SHA-256", local)
        .then((result) => {
          if (
            !alive ||
            ended ||
            attempt !== verification ||
            observed !== change ||
            committed !== digest
          )
            return;
          const actual = [...new Uint8Array(result)]
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
          if (actual === committed) {
            dirty = false;
            setStatus("Saved");
          }
        })
        .catch(() => {
          if (alive && attempt === verification) setStatus("Couldn't save");
        });
    }

    function finish(message: string, unavailable = false) {
      if (!alive || ended) return;
      ended = true;
      setNotice(message);
      setReadOnly(true);
      setStatus("Read-only");
      setRestricted(unavailable);
      provider.configuration.websocketProvider.disconnect();
    }

    const provider = new HocuspocusProvider({
      name: documentId,
      url: url.href,
      document: replica,
      initialDelay: 350,
      delay: 400,
      minDelay: 350,
      maxDelay: 6000,
      jitter: true,
      messageReconnectTimeout: 45_000,
      onStatus: ({ status: socketStatus }) => {
        if (!alive || ended) return;
        connected = socketStatus === "connected";
        if (!connected) {
          digest = undefined;
          revision = -1n;
          synced = false;
        }
        verify();
      },
      onSynced: ({ state }) => {
        synced = state;
        if (state && alive && !ended) {
          firstSync = true;
          setReady(true);
        }
        verify();
      },
      onUnsyncedChanges: ({ number }) => {
        unsynced = number;
        verify();
      },
      onAwarenessChange: ({ states }) => {
        if (!alive || ended) return;
        setPeople([
          ...new Set(
            states.flatMap((value) => {
              const user = value.user as { userId?: unknown } | undefined;
              return typeof user?.userId === "string" ? [user.userId] : [];
            }),
          ),
        ]);
      },
      onMaxAttemptsFailed: () =>
        finish("The connection could not start. Reload to reconnect."),
      onAuthenticationFailed: ({ reason }) => {
        if (reason === "schema-mismatch") finish(schemaMessage);
        else if (reason === "busy")
          finish("Documents is busy. Reload to reconnect.");
        else finish("This document is unavailable.", true);
      },
      onClose: ({ event }) => {
        if (event.code === 4403 || event.reason === "document-unavailable")
          finish("This document is unavailable.", true);
        else if (
          [4409, 1009].includes(event.code) ||
          event.reason === "document-size-limit"
        )
          finish(
            "The document reached its size limit. Unsaved changes are still in this tab.",
          );
        else if (event.code === 4400 || event.reason === "invalid-update")
          finish(
            "The server could not accept this edit. Unsaved changes are still in this tab.",
          );
      },
      onStateless: ({ payload }) => {
        const parsed = parseStatus(payload);
        if (!parsed?.success || !alive || ended) return;
        const message = parsed.data;
        if (message.type === "document-unavailable") {
          finish("This document is unavailable.", true);
          return;
        }
        const nextRevision = BigInt(message.revision);
        if (nextRevision < revision) return;
        revision = nextRevision;
        if (message.state === "saved") {
          digest = message.digest;
          failed = false;
          const recovering = readOnly;
          readOnly = false;
          setReadOnly(false);
          if (recovering && unsynced) provider.forceSync();
          setNotice(undefined);
        } else {
          digest = undefined;
          failed = message.state === "failed";
          if (message.state === "read-only") {
            readOnly = true;
            setReadOnly(true);
            setNotice(
              "Saving is unavailable. Editing will resume when storage recovers.",
            );
          }
        }
        verify();
      },
    });

    const onChange = (_update: Uint8Array, origin: unknown) => {
      change++;
      if (origin !== provider) dirty = true;
      verify();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (dirty || unsynced > 0) event.preventDefault();
    };
    replica.on("update", onChange);
    window.addEventListener("beforeunload", unload);
    setSession({ document: replica, provider });
    return () => {
      alive = false;
      window.removeEventListener("beforeunload", unload);
      replica.off("update", onChange);
      provider.destroy();
      replica.destroy();
    };
  }, [documentId, schemaVersion]);

  return {
    session,
    status:
      schemaVersion !== documentSchemaVersion ? ("Read-only" as const) : status,
    ready,
    readOnly: readOnly || schemaVersion !== documentSchemaVersion,
    notice: schemaVersion !== documentSchemaVersion ? schemaMessage : notice,
    people,
    restricted,
  };
}
