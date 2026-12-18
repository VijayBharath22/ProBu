import { useState } from "react";
import { Paper } from "@/components/ui/paper";
import {
  DocumentPresence,
  DocumentSlashMenu,
  DocumentToolbar,
  DocumentTreeRow,
  DocumentVisibilityLabel,
  PersistenceStatus,
  type ToolbarAction,
} from "./document-components";

export function DocumentsGallery() {
  const [format, setFormat] = useState<ToolbarAction>("link");
  const [open, setOpen] = useState(true);

  return (
    <section id="documents" aria-labelledby="gallery-documents-title">
      <Paper as="section" tilt={false} className="gallery-sheet">
        <h2 id="gallery-documents-title" className="gallery-label">
          Documents
        </h2>
        <div className="documents-gallery-controls">
          <PersistenceStatus state="Saved" />
          <PersistenceStatus state="Saving…" />
          <PersistenceStatus state="Offline" />
          <DocumentVisibilityLabel visibility="human_only" />
          <DocumentPresence
            people={[
              { id: "eli", name: "Eli Patel", initials: "EP", tone: "violet" },
              { id: "ria", name: "Ria Kumar", initials: "RK", tone: "yellow" },
            ]}
          />
        </div>
        <div className="gallery-grid">
          <Paper
            as="nav"
            rules="ruled"
            tilt={false}
            className="gallery-sheet"
            aria-label="Document folder components"
          >
            <DocumentTreeRow
              kind="folder"
              expanded={open}
              onClick={() => setOpen(!open)}
            >
              Engineering
            </DocumentTreeRow>
            {open && (
              <DocumentTreeRow kind="document" depth={1} active>
                API Documentation
              </DocumentTreeRow>
            )}
          </Paper>
          <div>
            <DocumentToolbar
              onAction={setFormat}
              isActive={(action) => action === format}
            />
            <DocumentSlashMenu onAction={setFormat} />
          </div>
        </div>
        <div className="documents-rich-text">
          <h2>Authentication</h2>
          <p>
            Refresh tokens rotate on every use
            <span className="documents-caret">
              <span>Ria</span>
            </span>
            .
          </p>
          <blockquote>
            Clients exchange a short-lived code for a token.
          </blockquote>
          <pre className="documents-code">
            <span className="documents-code-label">HTTP</span>
            <code>POST /v1/auth/token</code>
          </pre>
          <ul data-type="taskList">
            <li data-checked="true">
              <input
                type="checkbox"
                checked
                readOnly
                aria-label="Document token exchange"
              />
              <p>Document token exchange</p>
            </li>
            <li data-checked="false">
              <input type="checkbox" aria-label="Document refresh rotation" />
              <p>Document refresh rotation</p>
            </li>
          </ul>
          <table>
            <thead>
              <tr>
                <th>Method</th>
                <th>Path</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>GET</td>
                <td>
                  <code>/v1/projects/:id</code>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Paper>
    </section>
  );
}
