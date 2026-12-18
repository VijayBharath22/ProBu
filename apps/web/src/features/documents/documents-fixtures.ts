import type { DocumentsPreviewSource, DocumentRow } from "./documents-source";

const apiContent = `
<h2>Authentication</h2>
<p>ProBu uses OAuth 2.0 with short-lived access tokens. Clients exchange a code for a token, then send it as a bearer header. <a href="https://oauth.net/2/">Refresh tokens rotate on every use</a> and expire after 7 days.</p>
<pre><code class="language-http"># exchange the authorization code
POST /v1/auth/token
{ "grant_type": "authorization_code", "code": "&lt;code&gt;" }</code></pre>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><p>Document the token exchange</p></li>
  <li data-type="taskItem" data-checked="false"><p>Document refresh rotation</p></li>
</ul>
<h2>Endpoints</h2>
<table>
  <tbody>
    <tr><th><p>Method</p></th><th><p>Path</p></th><th><p>Description</p></th><th><p>Auth</p></th></tr>
    <tr><td><p><code>GET</code></p></td><td><p><code>/v1/telemetry/stream</code></p></td><td><p>Live readings over WebSocket</p></td><td><p>Required</p></td></tr>
    <tr><td><p><code>POST</code></p></td><td><p><code>/v1/alerts/rules</code></p></td><td><p>Create an anomaly rule</p></td><td><p>Required</p></td></tr>
    <tr><td><p><code>GET</code></p></td><td><p><code>/v1/projects/:id</code></p></td><td><p>Project metadata</p></td><td><p>Required</p></td></tr>
  </tbody>
</table>`;

function doc(
  id: string,
  title: string,
  folderId: string | null,
  content: string,
  editedAgo?: string,
): DocumentRow {
  return {
    id,
    title,
    folderId,
    visibility: "ai_enabled",
    content,
    editedBy: "Eli",
    editedAgo,
  };
}

export const loadFixtureDocuments: DocumentsPreviewSource = (projectSlug) =>
  projectSlug === "hackstellar"
    ? {
        folders: [
          { id: "engineering", name: "Engineering", parentId: null },
          { id: "product", name: "Product", parentId: null },
          { id: "team", name: "Team", parentId: null },
          { id: "hackathon", name: "Hackathon", parentId: null },
        ],
        documents: [
          doc(
            "api-documentation",
            "API Documentation",
            "engineering",
            apiContent,
            "2h",
          ),
          doc(
            "system-architecture",
            "System Architecture",
            "engineering",
            "<h2>Services</h2><p>The API owns project authorization and connects all three clients to the shared project.</p>",
          ),
          doc(
            "database-design",
            "Database Design",
            "engineering",
            "<h2>Persistence</h2><p>PostgreSQL stores authoritative project data, including snapshots of collaborative documents.</p>",
            "7h",
          ),
          doc(
            "deployment-guide",
            "Deployment Guide",
            "engineering",
            "<h2>Local development</h2><p>Use the workspace scripts to start the API and web client.</p>",
          ),
          doc(
            "project-requirements",
            "Project Requirements",
            "product",
            "<p>Capture and visualize mission telemetry during the demo.</p>",
          ),
          doc(
            "demo-script",
            "Demo Script",
            null,
            "<p>Start with the live telemetry dashboard, then create an alert rule.</p>",
            "1d",
          ),
          doc(
            "conventions",
            "Conventions",
            "hackathon",
            "<p>Use the project chat for decisions and link the outcome in Documents.</p>",
          ),
        ],
        collaborators: [
          { id: "eli", name: "Eli Patel", initials: "EP", tone: "violet" },
          { id: "ria", name: "Ria Kumar", initials: "RK", tone: "yellow" },
        ],
      }
    : { folders: [], documents: [], collaborators: [] };
