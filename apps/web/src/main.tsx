import { lazy, StrictMode, Suspense } from "react";
import "@fontsource-variable/space-grotesk";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource-variable/caveat";
import "./styles/index.css";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (!root) {
  throw new Error("ProBu could not find its root element.");
}

const Gallery =
  import.meta.env.DEV &&
  window.location.pathname.replace(/\/$/, "") === "/dev/design-system"
    ? lazy(() => import("./features/design-gallery/gallery"))
    : null;

createRoot(root).render(
  <StrictMode>
    {Gallery ? (
      <Suspense
        fallback={<main aria-busy="true">Loading design gallery…</main>}
      >
        <Gallery />
      </Suspense>
    ) : (
      <main>
        <h1>ProBu</h1>
      </main>
    )}
  </StrictMode>,
);
