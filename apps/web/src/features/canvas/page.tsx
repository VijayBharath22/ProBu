import { ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@fontsource/kalam/latin-400.css";
import "./canvas-poc.css";
import Editor from "./editor";

/** Development-only route: /dev/canvas-poc. Not part of the production route table. */
export default function CanvasPocPage() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}
