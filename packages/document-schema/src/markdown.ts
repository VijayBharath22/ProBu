import type { Schema } from "@tiptap/pm/model";
import { getSchema } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { documentExtensions, documentFileNode } from "./index.js";

const extensions = [
  ...documentExtensions(),
  documentFileNode("image"),
  documentFileNode("documentAttachment"),
];
export const schema: Schema = getSchema(extensions);
export const markdown = new MarkdownManager({
  extensions,
  markedOptions: { gfm: true },
});
