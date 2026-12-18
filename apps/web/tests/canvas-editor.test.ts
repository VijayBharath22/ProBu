import { describe, expect, it } from "vitest";
import {
  applyOps,
  emptyScene,
  deserialize,
  serialize,
  validateScene,
  type Op,
  type Scene,
} from "@probu/contracts/canvas";
import { iconById, searchIcons } from "../src/features/canvas/icons";
import { shapeDefault } from "../src/features/canvas/registry";
import {
  beginGesture,
  commit,
  connectCanvas,
  endGesture,
  getState,
  receiveCanvas,
  redo,
  resolveCanvas,
  undo,
} from "../src/features/canvas/store";

function apply(scene: Scene, ops: Op[]) {
  const updated = applyOps(scene, scene.revision, ops);
  if (!updated.ok) throw new Error(updated.message);
  return updated.scene;
}
function move(id: string, x: number): Op {
  return { op: "update", id, patch: { x } };
}
function setup() {
  let server = apply(
    emptyScene(),
    ["local", "peer"].map((id) => ({
      op: "add" as const,
      el: {
        id,
        kind: "box",
        shape: "rectangle",
        label: id,
        role: "compute",
        x: 0,
        y: 0,
        w: 100,
        h: 40,
      },
    })),
  );
  const writes: { baseRevision: number; ops: Op[] }[] = [];
  const close = connectCanvas(
    server,
    "Canvas",
    "/file",
    async (write) => {
      writes.push(write);
      if (write.baseRevision !== server.revision)
        throw Object.assign(new Error("Conflict"), { status: 409 });
      server = apply(server, write.ops);
      return { revision: server.revision };
    },
    () => receiveCanvas(server, "Canvas"),
  );
  return {
    close,
    writes,
    peer(ops: Op[]) {
      server = apply(server, ops);
      receiveCanvas(server, "Canvas");
    },
    scene: () => server,
  };
}

describe("live Canvas editor state", () => {
  it.each([
    ["mysql", "MySQL", "MySQL", "database", "data", "cylinder"],
    ["cloudflare", "Cloudflare", "Cloudflare", "cloud", "network", "rounded"],
    ["apachekafka", "Apache Kafka", "Kafka", "queue", "messaging", "rounded"],
  ])(
    "preserves picker and saved scene compatibility for %s",
    (id, label, query, genericId, role, shape) => {
      const [result] = searchIcons(query);
      expect(result).toMatchObject({
        id,
        label,
        role,
        family: "generic",
        inner: iconById[genericId]?.inner,
      });
      expect(result).not.toHaveProperty("path");

      expect(shapeDefault(result!.role, id)).toBe(shape);
      const bounds = { x: 0, y: 0, w: 100, h: 100 };
      const saved = apply(emptyScene(), [
        {
          op: "add",
          el: {
            kind: "box",
            icon: id,
            label,
            role: result!.role,
            shape: shapeDefault(result!.role, id),
            ...bounds,
          },
        },
        { op: "add", el: { kind: "icon", icon: id, ...bounds } },
      ]);
      const reloaded = deserialize(serialize(saved));
      expect(reloaded.order.map((key) => reloaded.elements[key])).toMatchObject(
        [
          { kind: "box", icon: id, label, role, shape },
          { kind: "icon", icon: id },
        ],
      );
    },
  );

  it("preserves version-one identities, table ports and relationships", () => {
    const source = apply(emptyScene(), [
      {
        op: "add",
        el: {
          id: "table",
          kind: "table",
          name: "Projects",
          role: "data",
          columns: [{ id: "pk", name: "id", type: "uuid", pk: true }],
          x: 0,
          y: 0,
          w: 160,
          h: 90,
        },
      },
      {
        op: "add",
        el: {
          id: "service",
          kind: "box",
          label: "API",
          role: "compute",
          shape: "rounded",
          x: 200,
          y: 0,
          w: 120,
          h: 70,
        },
      },
      {
        op: "add",
        el: {
          id: "fk",
          kind: "edge",
          from: { id: "service" },
          to: { id: "table", port: "pk" },
          route: "elbow",
          style: "solid",
          head: "end",
          card: { from: "N", to: "1" },
        },
      },
    ]);
    const migrated = deserialize(
      JSON.stringify({ ...source, schemaVersion: 1 }),
    );
    validateScene(migrated);
    expect(migrated).toEqual(source);
  });
  it("keeps a gesture through refetch and revision conflict until explicit reapply", async () => {
    const fixture = setup();
    try {
      beginGesture();
      commit([move("local", 10)], { history: false });
      fixture.peer([move("peer", 50)]);
      commit([move("local", 30)], { history: false });
      expect(fixture.writes).toHaveLength(0);
      endGesture();
      await Promise.resolve();
      expect(getState().durable).toBe("conflict");
      expect(getState().scene.elements.local).toMatchObject({ x: 30 });
      expect(fixture.scene().elements.local).toMatchObject({ x: 0 });
      expect(fixture.writes).toHaveLength(1);
      resolveCanvas("reapply");
      await Promise.resolve();
      expect(getState().durable).toBe("saved");
      expect(fixture.scene().elements.local).toMatchObject({ x: 30 });
      expect(fixture.scene().elements.peer).toMatchObject({ x: 50 });
    } finally {
      fixture.close();
    }
  });
  it("undoes and redoes a local change around unrelated peer edits and blocks same-element compensation", async () => {
    const fixture = setup();
    try {
      commit([move("local", 30)]);
      await Promise.resolve();
      fixture.peer([move("peer", 50)]);
      undo();
      await Promise.resolve();
      expect(fixture.scene().elements.local).toMatchObject({ x: 0 });
      expect(fixture.scene().elements.peer).toMatchObject({ x: 50 });
      redo();
      await Promise.resolve();
      expect(fixture.scene().elements.local).toMatchObject({ x: 30 });
      fixture.peer([move("local", 60)]);
      undo();
      expect(fixture.writes).toHaveLength(3);
      expect(fixture.scene().elements.local).toMatchObject({ x: 60 });
    } finally {
      fixture.close();
    }
  });
});
