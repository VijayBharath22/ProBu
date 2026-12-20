import CanvasWorkspace from "./canvas-workspace";

/**
 * Live Canvas route (/projects/:id/canvas/:canvasId?). The workspace owns the
 * tab bar, explorer and creation dialog; the active canvas editor is mounted
 * by canvas-session.tsx, one at a time.
 */
export default function LiveCanvas({
  projectId,
  viewerId,
}: {
  projectId: string;
  viewerId: string;
}) {
  return <CanvasWorkspace projectId={projectId} viewerId={viewerId} />;
}
