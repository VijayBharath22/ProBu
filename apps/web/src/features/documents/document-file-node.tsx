import { createContext, useContext } from "react";
import { documentFileNode } from "@probu/document-schema";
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

export const DocumentImage = documentFileNode("image").extend({
  addNodeView: () => ReactNodeViewRenderer(DocumentFileNode),
});
export const DocumentAttachmentNode = documentFileNode(
  "documentAttachment",
).extend({
  addNodeView: () => ReactNodeViewRenderer(DocumentFileNode),
});
