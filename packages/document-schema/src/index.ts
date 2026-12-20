import { Node } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { documentIdSchema } from "@probu/contracts";

export function documentFileNode(name: "image" | "documentAttachment") {
  return Node.create({
    name,
    group: "block",
    atom: true,
    selectable: true,
    draggable: true,
    addAttributes() {
      return {
        fileId: {
          default: null,
          parseHTML: (element) =>
            documentIdSchema.safeParse(element.getAttribute("data-file-id"))
              .data ?? null,
        },
      };
    },
    parseHTML() {
      return [{ tag: `figure[data-document-node="${name}"][data-file-id]` }];
    },
    renderHTML({ node }) {
      const parsed = documentIdSchema.safeParse(node.attrs.fileId);
      return [
        "figure",
        {
          "data-file-id": parsed.success ? parsed.data : "",
          "data-document-node": name,
        },
      ];
    },
  });
}

export function documentExtensions() {
  return [
    StarterKit.configure({
      undoRedo: false,
      link: {
        openOnClick: false,
        isAllowedUri: (url, ctx) =>
          /^(https?:|mailto:)/i.test(url) && ctx.defaultValidate(url),
      },
    }),
    TableKit.configure({ table: { renderWrapper: true } }),
    TaskList,
    TaskItem.configure({ nested: true }),
  ];
}
