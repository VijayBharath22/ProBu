import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (!root) {
  throw new Error("ProBu could not find its root element.");
}

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>ProBu</h1>
    </main>
  </StrictMode>,
);
