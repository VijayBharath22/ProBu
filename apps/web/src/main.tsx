import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, type RouteObject } from "react-router";
import { RouterProvider } from "react-router/dom";
import "@fontsource-variable/space-grotesk";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource-variable/caveat";
import "./styles/index.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("ProBu could not find its root element.");
}

async function appRoutes(): Promise<RouteObject[]> {
  const { captureInvitation } =
    await import("./features/projects/invite-intent");
  if (captureInvitation()) history.replaceState(history.state, "", "/join");
  const { liveRoutes } = await import("./features/auth/routes");
  if (import.meta.env.DEV) {
    const [
      { createWorkspaceRoutes },
      { loadFixtureWorkspace },
      { loadFixtureOverview },
      { loadFixtureTasks },
      { loadFixtureChat },
      { loadFixtureDocuments },
    ] = await Promise.all([
      import("./features/workspace/workspace-routes"),
      import("./features/workspace/workspace-fixtures"),
      import("./features/overview/overview-fixtures"),
      import("./features/tasks/task-fixtures"),
      import("./features/chat/chat-fixtures"),
      import("./features/documents/documents-fixtures"),
    ]);

    return [
      liveRoutes,
      {
        path: "/dev/auth",
        children: (await import("./features/auth/preview-routes"))
          .previewRoutes,
      },
      {
        path: "/dev/design-system",
        lazy: async () => ({
          Component: (await import("./features/design-gallery/gallery"))
            .default,
        }),
        HydrateFallback: () => (
          <main aria-busy="true">Loading design gallery…</main>
        ),
      },
      {
        path: "/dev/design-system/refinement",
        lazy: async () => ({
          Component: (
            await import("./features/design-gallery/refinement-gallery")
          ).default,
        }),
        HydrateFallback: () => (
          <main aria-busy="true">Loading design preview…</main>
        ),
      },
      {
        path: "/dev/canvas-poc",
        lazy: async () => ({
          Component: (await import("./features/canvas/page")).default,
        }),
        HydrateFallback: () => (
          <main aria-busy="true">Loading canvas POC…</main>
        ),
      },
      {
        path: "/dev/workspace",
        children: createWorkspaceRoutes(
          loadFixtureWorkspace,
          loadFixtureOverview,
          loadFixtureTasks,
          loadFixtureChat,
          loadFixtureDocuments,
        ),
      },
    ];
  }

  return [liveRoutes];
}

const app = createRoot(root);
void appRoutes().then((routes) => {
  const router = createBrowserRouter(routes);
  app.render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
});
