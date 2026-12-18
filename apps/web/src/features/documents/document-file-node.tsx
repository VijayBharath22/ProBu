import { createContext, useContext } from "react";
import { Node } from "@tiptap/core";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { documentIdSchema } from "@probu/contracts";
import { Icon } from "@/components/ui/icon";
import { documentFileUrl, type DocumentAttachment } from "./documents-api";

export const DocumentFilesContext = createContext<{
  projectId: string;
  documentId: string;
  attachments: DocumentAttachment[];
} | null>(null);

function DocumentFileNode({ node, selected }: NodeViewProps) {
  const context = useContext(DocumentFilesContext);
  const id = documentIdSchema.safeParse(node.attrs.fileId);
  const attachment =
    id.success && context?.attachments.find((file) => file.id === id.data);
  if (!context || !attachment)
    return (
      <NodeViewWrapper
        className="documents-file-node"
        data-selected={selected}
        contentEditable={false}
      >
        <Icon name="paperclip" /> Attachment unavailable
      </NodeViewWrapper>
    );
  const { projectId, documentId } = context;
  const download = documentFileUrl(
    projectId,
    documentId,
    attachment.id,
    "download",
  );
  return (
    <NodeViewWrapper
      as="figure"
      className="documents-file-node"
      data-selected={selected}
      contentEditable={false}
    >
      {node.type.name === "image" && attachment.preview && (
        <img
          loading="lazy"
          alt={attachment.filename}
          src={documentFileUrl(projectId, documentId, attachment.id, "preview")}
        />
      )}
      <figcaption>
        <Icon name="paperclip" />{" "}
        <a href={download} download={attachment.filename}>
          {attachment.filename}
        </a>
      </figcaption>
    </NodeViewWrapper>
  );
}

function fileNode(name: "image" | "documentAttachment") {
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
    addNodeView() {
      return ReactNodeViewRenderer(DocumentFileNode);
    },
  });
}
export const DocumentImage = fileNode("image");
export const DocumentAttachmentNode = fileNode("documentAttachment");
