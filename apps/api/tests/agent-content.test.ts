import { randomUUID } from "node:crypto";
import * as canvas from "@probu/contracts/canvas";
import { expect, it } from "vitest";
import * as Y from "yjs";
import { compileAgentGraph } from "../src/canvas/agent-graph.js";
import {
  editDocumentBlocks,
  initialDocument,
  readDocumentBlocks,
} from "../src/documents/agent-blocks.js";

it("round trips shared Markdown blocks and preserves unknown native content", () => {
  const document = new Y.Doc();
  const restored = new Y.Doc();
  try {
    const source = [
      "# Project notes",
      "Paragraph with **bold** and `code`.",
      "> A quotation",
      "~~~ts\nconst count = 1\n~~~",
      "- [x] A completed item",
      "| Name | Type |\n| --- | --- |\n| count | number |",
    ].join("\n\n");
    Y.applyUpdate(document, initialDocument(source));
    const original = readDocumentBlocks(document, 0, 10).blocks;
    expect(original.map(({ type, supported }) => [type, supported])).toEqual([
      ["heading", true],
      ["paragraph", true],
      ["blockquote", true],
      ["codeBlock", true],
      ["taskList", true],
      ["table", true],
    ]);
    Y.applyUpdate(
      restored,
      initialDocument(original.map(({ markdown }) => markdown).join("\n\n")),
    );
    expect(
      readDocumentBlocks(restored, 0, 10).blocks.map(
        ({ markdown }) => markdown,
      ),
    ).toEqual(original.map(({ markdown }) => markdown));

    const body = document.getXmlFragment("body");
    const custom = new Y.XmlElement("futureWidget");
    custom.setAttribute("value", "preserve this data");
    body.insert(1, [custom]);
    const saved = custom.toString();
    editDocumentBlocks(document, [{ op: "append", markdown: "Agent note" }]);
    expect(body.get(1)).toBe(custom);
    expect(custom.toString()).toBe(saved);
    expect(readDocumentBlocks(document, 1, 1).blocks[0]).toMatchObject({
      supported: false,
      markdown: "[unsupported block]",
    });
  } finally {
    restored.destroy();
    document.destroy();
  }
});

it("uses stable document identities for duplicate blocks and refuses attachment edits", () => {
  const document = new Y.Doc();
  try {
    Y.applyUpdate(document, initialDocument("Same text\n\nSame text"));
    const original = readDocumentBlocks(document, 0, 10).blocks;
    expect(original[0]!.hash).toBe(original[1]!.hash);
    expect(original[0]!.ref).not.toBe(original[1]!.ref);
    const fragment = document.getXmlFragment("body");
    const moved = new Y.XmlElement("paragraph");
    const content = new Y.XmlText();
    content.insert(0, "Human inserted above");
    moved.insert(0, [content]);
    fragment.insert(0, [moved]);
    const target = { ref: original[1]!.ref, hash: original[1]!.hash };
    editDocumentBlocks(document, [
      {
        op: "replace_blocks",
        targets: [target],
        markdown: "Agent changed second duplicate",
      },
    ]);
    expect(
      readDocumentBlocks(document, 0, 10).blocks.map(
        ({ markdown }) => markdown,
      ),
    ).toEqual([
      "Human inserted above",
      "Same text",
      "Agent changed second duplicate",
    ]);
    expect(() =>
      editDocumentBlocks(document, [
        { op: "delete_blocks", targets: [target] },
      ]),
    ).toThrow("STALE_BLOCK");

    const image = new Y.XmlElement("image");
    const fileId = randomUUID();
    image.setAttribute("fileId", fileId);
    fragment.insert(fragment.length, [image]);
    const placeholder = readDocumentBlocks(document, 0, 10).blocks.at(-1)!;
    expect(placeholder).toMatchObject({
      supported: false,
      markdown: "[unsupported block]",
    });
    expect(JSON.stringify(placeholder)).not.toContain(fileId);
    expect(() =>
      editDocumentBlocks(document, [
        {
          op: "delete_blocks",
          targets: [{ ref: placeholder.ref, hash: placeholder.hash }],
        },
      ]),
    ).toThrow("STALE_BLOCK");
  } finally {
    document.destroy();
  }
});

it("lays out a large affected graph deterministically and keeps manually arranged nodes intact by default", async () => {
  const base = canvas.emptyScene();
  const operationId = randomUUID();
  const operations = await compileAgentGraph(
    base,
    operationId,
    [
      { op: "add_node", node: { id: "manual", kind: "box", x: 1001, y: 300 } },
      ...Array.from({ length: 65 }, (_, index) => ({
        op: "add_node" as const,
        node: { id: "node" + index, kind: "box" as const },
      })),
      ...Array.from({ length: 64 }, (_, index) => ({
        op: "add_edge" as const,
        edge: { from: "node" + index, to: "node" + (index + 1) },
      })),
    ],
    "new",
  );
  const scene = canvas.checkedBatch(
    base,
    canvas.batch.parse({ operationId, baseRevision: 0, ops: operations }),
  ).scene;
  expect(scene.elements.manual).toMatchObject({ x: 1001, y: 300 });
  const second = randomUUID();
  const firstLayout = await compileAgentGraph(scene, second, [], "all");
  expect(firstLayout).toEqual(
    await compileAgentGraph(scene, second, [], "all"),
  );
  const hidden: canvas.ImageEl = {
    id: "hidden-image",
    kind: "image",
    version: 1,
    fileId: randomUUID(),
    x: 9000,
    y: 2000,
    w: 800,
    h: 600,
  };
  const withImage = {
    ...scene,
    order: [...scene.order, hidden.id],
    elements: { ...scene.elements, [hidden.id]: hidden },
  };
  expect(await compileAgentGraph(withImage, second, [], "all")).toEqual(
    firstLayout,
  );
  const next = canvas.checkedBatch(
    scene,
    canvas.batch.parse({
      operationId: second,
      baseRevision: scene.revision,
      ops: firstLayout,
    }),
  ).scene;
  expect(next.elements.manual).not.toMatchObject({ x: 1001, y: 300 });
});

it("drops only a leading plain H1 that repeats the new document's title", () => {
  const blocks = (source: string, title: string) => {
    const document = new Y.Doc();
    try {
      Y.applyUpdate(document, initialDocument(source, title));
      return readDocumentBlocks(document, 0, 20).blocks.map(
        ({ type, markdown }) => [type, markdown],
      );
    } finally {
      document.destroy();
    }
  };
  expect(blocks("# Sync notes\n\nBody text", "  sync   NOTES ")).toEqual([
    ["paragraph", "Body text"],
  ]);
  expect(blocks("Sync notes\n===\n\nBody", "Sync notes")).toEqual([
    ["paragraph", "Body"],
  ]);
  // Different heading, deeper heading, formatted heading and later repeats stay.
  expect(blocks("# Other\n\nBody", "Sync notes")[0]).toEqual([
    "heading",
    "# Other",
  ]);
  expect(blocks("## Sync notes\n\nBody", "Sync notes")[0]![0]).toBe("heading");
  expect(blocks("# **Sync notes**\n\nBody", "Sync notes")[0]![0]).toBe(
    "heading",
  );
  expect(
    blocks("Intro\n\n# Sync notes", "Sync notes").map(([type]) => type),
  ).toEqual(["paragraph", "heading"]);
  // Direct calls without a title (existing callers) keep the content intact.
  expect(blocks("# Sync notes", "")[0]![0]).toBe("heading");
});
