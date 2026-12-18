import { view } from "./actions";
import { newId, type Op } from "./scene";
import { applyExternal, getState, setState, toast } from "./store";

/**
 * MOCK of the agreed collaboration model, entirely in the browser:
 *  - a human takes a temporary editing lease (45 s expiry, 10 s heartbeat);
 *  - an agent reads the scene (capturing its revision) and later applies an atomic batch;
 *  - the batch is rejected with CANVAS_BUSY while a human lease is active, and with
 *    REVISION_CONFLICT when the scene changed after the agent read it.
 * There is no server, no persistence and no permission model here. It only exercises the same
 * `applyOps` path an MCP tool would call.
 */
const LEASE_MS = 45_000;
const HEARTBEAT_MS = 10_000;

let heartbeat: ReturnType<typeof setInterval> | undefined;
let agentRevision: number | null = null;

export function takeLease() {
  releaseLease(false);
  setState({ lease: { holder: "You", expiresAt: Date.now() + LEASE_MS } });
  heartbeat = setInterval(() => {
    const l = getState().lease;
    if (l) setState({ lease: { ...l, expiresAt: Date.now() + LEASE_MS } });
  }, HEARTBEAT_MS);
  toast("Edit lease taken · 45 s expiry, 10 s heartbeat");
}

export function releaseLease(announce = true) {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = undefined;
  if (getState().lease) setState({ lease: null });
  if (announce) toast("Lease released");
}

export function agentRead() {
  agentRevision = getState().scene.revision;
  toast(`Agent read the scene at revision ${agentRevision}`);
}

export function runAgentBatch() {
  const s = getState();
  if (s.lease && s.lease.expiresAt > Date.now()) {
    toast(
      "CANVAS_BUSY: a human holds the edit lease. Batch rejected, nothing applied.",
    );
    return;
  }
  const base = agentRevision ?? s.scene.revision;
  const c = view.center();
  const a = newId("agent");
  const b = newId("agent");
  const d = newId("agent");
  const ops: Op[] = [
    {
      op: "add",
      el: {
        id: a,
        kind: "box",
        shape: "rounded",
        role: "compute",
        label: "Agent service",
        icon: "server",
        x: c.x - 200,
        y: c.y - 120,
        w: 192,
        h: 64,
      },
    },
    {
      op: "add",
      el: {
        id: b,
        kind: "box",
        shape: "cylinder",
        role: "data",
        label: "Index",
        icon: "database",
        x: c.x + 60,
        y: c.y - 130,
        w: 140,
        h: 86,
      },
    },
    {
      op: "add",
      el: {
        id: d,
        kind: "box",
        shape: "rounded",
        role: "messaging",
        label: "Events",
        icon: "queue",
        x: c.x + 60,
        y: c.y - 10,
        w: 140,
        h: 64,
      },
    },
    {
      op: "add",
      el: {
        kind: "edge",
        from: { id: a },
        to: { id: b },
        route: "elbow",
        style: "solid",
        head: "end",
        label: "write",
      },
    },
    {
      op: "add",
      el: {
        kind: "edge",
        from: { id: a },
        to: { id: d },
        route: "elbow",
        style: "dashed",
        head: "end",
        label: "emit",
      },
    },
  ];
  const r = applyExternal(base, ops);
  if (!r.ok) {
    toast(`${r.code}: ${r.message}`);
    return;
  }
  agentRevision = null;
  toast(`Agent batch applied · revision ${r.scene.revision}`);
}
