import { createHash } from "node:crypto";
import { markdown, schema } from "@probu/document-schema/markdown";
import {
  prosemirrorJSONToYXmlFragment,
  yXmlFragmentToProseMirrorRootNode,
} from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { z } from "zod";
import { agentText } from "../agents/text.js";
import { ProjectError } from "../http/project-error.js";

const reference = z.strictObject({
  ref: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .max(100),
  hash: z.string().regex(/^[a-f0-9]{32}$/),
});
const text = z.string().max(40_000);
export const agentDocumentOps = z
  .array(
    z.discriminatedUnion("op", [
      z.strictObject({ op: z.literal("append"), markdown: text }),
      z.strictObject({
        op: z.literal("insert_after"),
        after: reference,
        markdown: text,
      }),
      z.strictObject({
        op: z.literal("replace_blocks"),
        targets: z.array(reference).min(1).max(30),
        markdown: text,
      }),
      z.strictObject({
        op: z.literal("delete_blocks"),
        targets: z.array(reference).min(1).max(30),
      }),
    ]),
  )
  .min(1)
  .max(30)
  .refine(
    (ops) =>
      ops.reduce(
        (size, op) => size + ("markdown" in op ? op.markdown.length : 0),
        0,
      ) <= 64_000,
  );
export type AgentDocumentOps = z.infer<typeof agentDocumentOps>;
const body = (doc: Y.Doc) => doc.getXmlFragment("body");
const hash = (block: Y.XmlElement | Y.XmlText | Y.XmlHook) =>
  createHash("sha256").update(block.toString()).digest("hex").slice(0, 32);
const ref = (fragment: Y.XmlFragment, index: number) =>
  Buffer.from(
    Y.encodeRelativePosition(
      Y.createRelativePositionFromTypeIndex(fragment, index),
    ),
  ).toString("base64url");
const invalid = () => new ProjectError(400, "INVALID_DOCUMENT_MARKDOWN");
const stale = () => new ProjectError(409, "STALE_BLOCK");

function unsupported(block: Y.XmlElement | Y.XmlText | Y.XmlHook) {
  const pending = [block];
  while (pending.length) {
    const node = pending.pop()!;
    if (node instanceof Y.XmlText) continue;
    if (
      !(node instanceof Y.XmlElement) ||
      !Object.hasOwn(schema.nodes, node.nodeName) ||
      ["image", "documentAttachment"].includes(node.nodeName)
    )
      return true;
    pending.push(...node.toArray());
  }
  return false;
}

function render(block: Y.XmlElement | Y.XmlText | Y.XmlHook) {
  if (!(block instanceof Y.XmlElement) || unsupported(block))
    return {
      markdown: "[unsupported block]",
      type: "unsupported",
      supported: false,
    };
  const scratch = new Y.Doc();
  try {
    const fragment = body(scratch);
    fragment.insert(0, [block.clone()]);
    const parsed = yXmlFragmentToProseMirrorRootNode(fragment, schema);
    parsed.check();
    return {
      markdown: agentText(markdown.serialize(parsed.toJSON()).trim()),
      type: parsed.firstChild!.type.name,
      supported: true,
    };
  } catch {
    return {
      markdown: "[unsupported block]",
      type: "unsupported",
      supported: false,
    };
  } finally {
    scratch.destroy();
  }
}

function insertBlocks(target: Y.XmlFragment, index: number, source: string) {
  const scratch = new Y.Doc();
  try {
    const json = markdown.parse(source);
    const parsed = schema.nodeFromJSON({
      type: "doc",
      content: json.content?.length ? json.content : [{ type: "paragraph" }],
    });
    parsed.check();
    const fragment = body(scratch);
    prosemirrorJSONToYXmlFragment(schema, parsed.toJSON(), fragment);
    const nodes = fragment.toArray();
    const elements = nodes.filter(
      (node): node is Y.XmlElement => node instanceof Y.XmlElement,
    );
    if (nodes.length !== elements.length || elements.some(unsupported))
      throw invalid();
    yXmlFragmentToProseMirrorRootNode(fragment, schema).check();
    target.insert(
      index,
      elements.map((node) => node.clone()),
    );
  } catch {
    throw invalid();
  } finally {
    scratch.destroy();
  }
}

const normalizeTitle = (value: string) =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Drops a leading plain H1 that only repeats the document title, because the
 * title is already shown by the editor. Any other content is left untouched.
 */
export function withoutDuplicateTitle(source: string, title: string) {
  const wanted = normalizeTitle(title);
  if (!wanted) return source;
  const atx = /^[ \t]{0,3}#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*(?:\r?\n|$)/.exec(
    source.replace(/^(?:[ \t]*\r?\n)+/, ""),
  );
  const setext =
    /^[ \t]{0,3}(.+?)[ \t]*\r?\n[ \t]{0,3}=+[ \t]*(?:\r?\n|$)/.exec(
      source.replace(/^(?:[ \t]*\r?\n)+/, ""),
    );
  const match = atx ?? setext;
  if (!match || normalizeTitle(match[1]!) !== wanted) return source;
  if (/[*_`[\]<>\\]/.test(match[1]!)) return source;
  return source
    .replace(/^(?:[ \t]*\r?\n)+/, "")
    .slice(match[0].length)
    .replace(/^(?:[ \t]*\r?\n)+/, "");
}

export function initialDocument(source: string, title = "") {
  const doc = new Y.Doc();
  try {
    source = withoutDuplicateTitle(source, title);
    if (source.trim()) insertBlocks(body(doc), 0, source);
    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}

export function readDocumentBlocks(doc: Y.Doc, from: number, limit: number) {
  const fragment = body(doc);
  const blocks = [];
  let budget = 22_000;
  for (
    let index = from;
    index < Math.min(from + limit, fragment.length);
    index++
  ) {
    const node = fragment.get(index);
    const block = {
      ...render(node),
      ref: ref(fragment, index),
      hash: hash(node),
    };
    const clipped = block.markdown.length > 12_000;
    const item = {
      ...block,
      markdown: block.markdown.slice(0, 12_000),
      ...(clipped && { truncated: true }),
    };
    budget -= JSON.stringify(item).length;
    if (budget < 0 && blocks.length) break;
    blocks.push(item);
  }
  return {
    total: fragment.length,
    blocks,
    next: from + blocks.length < fragment.length ? from + blocks.length : null,
  };
}

function resolve(
  doc: Y.Doc,
  fragment: Y.XmlFragment,
  target: z.infer<typeof reference>,
) {
  try {
    const relative = Y.decodeRelativePosition(
      Buffer.from(target.ref, "base64url"),
    );
    const position = Y.createAbsolutePositionFromRelativePosition(
      relative,
      doc,
    );
    if (
      position?.type !== fragment ||
      position.index >= fragment.length ||
      ref(fragment, position.index) !== target.ref ||
      hash(fragment.get(position.index)) !== target.hash
    )
      throw stale();
    return position.index;
  } catch {
    throw stale();
  }
}

export function editDocumentBlocks(doc: Y.Doc, ops: AgentDocumentOps) {
  const fragment = body(doc);
  for (const op of ops) {
    if (op.op === "append") {
      insertBlocks(fragment, fragment.length, op.markdown);
    } else if (op.op === "insert_after") {
      insertBlocks(fragment, resolve(doc, fragment, op.after) + 1, op.markdown);
    } else {
      const indexes = op.targets.map((target) =>
        resolve(doc, fragment, target),
      );
      const from = indexes[0]!;
      if (
        indexes.some(
          (index, offset) =>
            index !== from + offset || !render(fragment.get(index)).supported,
        )
      )
        throw stale();
      fragment.delete(from, indexes.length);
      if (op.op === "replace_blocks") insertBlocks(fragment, from, op.markdown);
    }
  }
  if (!fragment.length) insertBlocks(fragment, 0, "");
}
