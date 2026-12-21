# ProBu — Master Technology Specification

**Status:** Approved technology baseline; infrastructure provider selection pending  
**Date:** 2026-12-16  
**Revision:** Product-first engineering policy approved; Part 07 simplified.  
**Repository destination:** `docs/architecture/tech-stack.md`  
**Scope:** Technology and architectural constraints, not an implementation plan or database schema.

## 0. Purpose and decision status

ProBu (Project Buddy) is an open-source, project-centric collaboration and knowledge workspace for small developer teams, particularly friends and college hackathon teams. Humans and their existing AI coding agents share tasks, conversations, documents, editable architecture diagrams and project resources. Humans also maintain a private vault. Project knowledge should remain portable and recoverable years after a project ends.

The product is MCP-first: ordinary collaboration and external agent tools must work without a built-in LLM subscription. Cloud deployment is preferred for personal use, with independent laptop self-hosting supported. The hosting budget target is ₹0; no paid VPS or purchased domain is planned.

| Status | Meaning |
|---|---|
| Finalized | Approved architectural or technology choice; changes require discussion and an updated decision record. |
| Optional | Supported or intended capability that is not required for core operation. |
| Deferred | Not required initially; revisit when implementation evidence or a specific need justifies it. |
| Pending | Decision not yet made or contingent on external approval, compatibility or testing. |
| Preferred | Recommended candidate, not a binding provider selection. |

Approval of a technology does not mean it must be installed during repository initialization. Install dependencies only when their feature needs them. Pin compatible stable versions and verify actual package documentation at implementation time. No dependency version, provider quota, benchmark or implementation result is certified by this specification.

## 1. Core application stack and architecture

### Finalized

| Area | Choice | Rationale |
|---|---|---|
| Language | TypeScript | Shared types, runtime contracts and a consistent full-stack language. |
| Frontend | React + Vite | Independent SPA, familiar development model, fast iteration. |
| Backend | Node.js + Express 5 | Straightforward HTTP services, middleware and MCP integration. |
| Database | PostgreSQL | Relational data, transactions, constraints, full-text search and vector support. |
| Repository | Workspace-based monorepo | One repository, independently deployable applications and shared contracts. |
| Frontend organization | Feature-based | Keep feature UI, hooks, queries and related logic together. |
| Backend organization | Modular layered monolith | Domain modules with controller/service/repository boundaries where justified; no unnecessary abstraction. |
| Shared contracts | `packages/contracts`, Zod v4 | Runtime validation and shared request/response/tool contracts. |

Target repository boundaries (create folders as needed, not all at once):

```text
probu/
  apps/
    web/                 # React SPA
    api/                 # Express, REST, MCP, application services
  packages/
    contracts/           # Shared public schemas and types
  docs/
    architecture/
    product/
    design/
    decisions/
    api/
    deployment/
  prompts/               # Numbered feature plans and template
  infra/                 # Deployment configuration
  scripts/               # Setup, backup, restore and maintenance
  .github/               # CI and repository automation
  AGENTS.md
  README.md
  pnpm-workspace.yaml
  package.json
```

Backend modules will cover projects/membership, agents, tasks, chat, documents, canvas, resources, vault, activity, search/intelligence and archives. Exact module names and boundaries are implementation details. Frontend code cannot import backend internals; shared contracts cannot depend on server-only modules or contain secrets.

REST controllers, MCP handlers and internal AI tools call shared application services. Services enforce authorization, validation and business rules; repositories encapsulate persistence as appropriate. PostgreSQL is the authoritative persistent state. Avoid microservices, distributed event buses, GraphQL and a separate Python production backend initially.

## 2. Frontend ecosystem

### Finalized

| Area | Choice | Usage |
|---|---|---|
| Styling | Tailwind CSS v4 | Utility styling with shared tokens. |
| Design system | [Looseleaf](https://github.com/kevintngo/looseleaf) | Primary paper/notebook-inspired visual language and component reference. |
| Primitives | Radix UI | Accessible interaction primitives where required. |
| Component generation | shadcn CLI | Generate/adapt components to ProBu tokens; not a second visual system. |
| Theme | CSS custom properties/design tokens + custom CSS | Centralized semantic colors, typography, radii, borders, spacing and states. |
| Routing | React Router, Data Router mode | Application routes, nested workspace layouts and navigation. |
| Server state | TanStack Query | Fetching, caching, mutations, invalidation and reconnect reconciliation. |
| Client state | Zustand + React local state | Shared ephemeral UI state; local state for component-local concerns. |
| Forms | React Hook Form | Forms and field state. |
| Validation | Zod v4 | Client validation; server remains authoritative. |
| HTTP client | Axios | Shared REST transport, errors and credential handling. |
| Icons | Looseleaf icons primarily | Consistent visual language; approved fallbacks only as needed. |
| Component development | Development-only in-app gallery | Compare components against design references before building feature pages. |

Design reference: light paper/desk/notebook aesthetic; cream paper, ink typography, mint/teal surroundings, orange/red main actions, yellow active accents, purple AI accents, restrained sticky notes/tape/clips and subtle ruling. Space Grotesk, Space Mono and Caveat accents are design references; exact token values and font licensing are verified in the design-system plan. Existing approved screenshots and design boards are the visual reference. Avoid generic glassmorphism, excessive boxed layouts and arbitrary raw styling. The project overview is the preferred landing view rather than chat.

Build light theme first; use semantic tokens from the start so a dark theme can be added without rewriting components. Verify desktop and mobile layouts (1440px and 390px as baseline checks), keyboard interactions, focus states, loading, empty and error states. Use accessible contrast and reduced-motion preferences.

Development fixtures must be clearly identified and isolated behind a replaceable data layer; no fake production data or pretend integrations. Do not duplicate server state in Zustand without a specific need.

**Deferred:** Storybook after the in-app gallery if useful; dark-theme visual refinement after the light system is established; exact fallback icon policy if Looseleaf lacks required icons.

## 3. Specialized UI and collaboration libraries

| Capability | Finalized choice | Notes |
|---|---|---|
| Rich-text editor | Tiptap | Editable technical documents with structured content. |
| Document collaboration | Yjs + self-hosted Hocuspocus | Collaborative document synchronization; authenticated document access. |
| Canvas | React Flow, ProBu structured scene and POC sketch renderer | Accepted POC is the editor design baseline. Retain Perfect Freehand and lazy ELK layout subject to distribution review. |
| Canvas AI reference | [Excalidraw Studio](https://github.com/CopilotKit/excalidraw-studio) | Adapt compatible ideas/code after source and license review; do not adopt its entire stack. |
| Drag and drop | dnd-kit | Kanban and other appropriate reorder interactions. |
| Resizable panels | react-resizable-panels | Workspace panes and detail panels. |
| List virtualization | TanStack Virtual | Long message/resource lists when warranted. |
| Animations | CSS first; Motion when needed | Keep animations restrained and respect reduced motion. |
| Markdown | react-markdown + remark-gfm | Render Markdown safely, including GFM features. |
| Code highlighting | Shiki | Technical documents and code snippets. |
| Calendar | Looseleaf + React DayPicker where needed | Date selection and task deadlines. |
| Dates | date-fns + Intl | Date manipulation and localized display. |

Yjs/Hocuspocus handles document synchronization; Socket.IO handles application events, chat, typing and presence. Agent document mutations must integrate with collaborative state rather than overwrite a live document blindly. Canvas tools must operate on validated editable scene elements and preserve links, asset references and attribution.

Tiptap’s editor schema is versioned. The collaborative body is the `body` Yjs XML fragment, stored in PostgreSQL as a debounced binary snapshot with a compare-and-swap revision. Hocuspocus shares the Express HTTP listener with Socket.IO and authenticates human sessions before loading a document. Human search reads a rebuildable text projection. Plan 16 defines the [editor extensions and durability protocol](../../prompts/16-collaborative-documents.md).

CopilotKit adoption remains pending the Excalidraw Studio prototype. The
persistent Canvas uses the accepted React Flow editor and lazy ELK automatic
layout. The server commits each completed scene batch through REST with a
scene-wide revision check and an idempotent receipt. Authorized Socket.IO
project invalidations carry Canvas IDs and revisions. Active editors reconcile
through REST on reconnect and poll every 20 seconds for missed notifications.
Undo is session-local, and structural undo checks the expected scene revision.
Private Canvas images reuse the project file service and scoped bindings.
[Plan 17](../../prompts/17-persistent-collaborative-canvas.md) records the pending
public-distribution audit for ELK worker notices and corresponding source,
brand artwork terms and outbound license compatibility.

## 4. Backend ecosystem

### Finalized

| Area | Technology | Responsibility |
|---|---|---|
| ORM | Drizzle ORM | Typed, SQL-oriented database access. |
| Migrations | Drizzle Kit | Reviewed, version-controlled database migrations. |
| Driver | `pg` (node-postgres) | PostgreSQL connections and pooling. |
| Human authentication | Better Auth | Account identity, authentication and session lifecycle. |
| Human sessions | Database-backed sessions + secure cookies | Persistent login and revocation without a custom JWT system. |
| Agent authentication | Individual revocable project-scoped tokens | Separate agent identities; OAuth support as needed for client compatibility. |
| MCP | Official TypeScript SDK, Streamable HTTP | First-class remote tool interface for coding agents. |
| Authorization | Centralized custom human/agent policies | Project membership, actor type, resource visibility and operation. |
| API | REST + MCP | Browser and external agent interfaces sharing domain services. |
| REST documentation | OpenAPI + Swagger UI + zod-to-openapi | Document schemas, routes, auth and errors. |
| Validation | Zod v4 | All untrusted boundaries, including provider and model output. |
| Real-time | Socket.IO | Authorized rooms, presence, typing and application update events. |
| Logging | Pino + pino-http | Structured technical logs with sensitive fields redacted. |
| Rate limiting | express-rate-limit, in-memory initially | Separate appropriate limits for authentication, REST and MCP. |
| HTTP security | Helmet; appropriate CORS and CSRF protections | Secure headers, cross-origin policy and cookie-authenticated request protections. |
| Vault cryptography | Node.js Crypto, AES-256-GCM | Authenticated application-level encryption of secret values. |
| Activity history | PostgreSQL | Meaningful changes attributed to human or agent, not every keystroke. |
| Configuration | Native Node environment loading + Zod | Fail fast on invalid required configuration. |
| Error handling | Centralized application errors and Express error middleware | Consistent REST errors and protocol-appropriate MCP errors. |

### Identity and authorization

Plan 19 adds a stateless `/api/mcp` route inside Express. Both protocol
eras run through the same ProBu bearer admission, request limits and
domain authorization. The approved MCP TypeScript v2 server and Node
adapter dispatch modern requests to the JSON handler and legacy clients
to the stateless Streamable HTTP JSON transport. Both dispatch paths
share one tool catalogue. Credentials are scoped to one project and
stored as secret digests.

Task-local writes use the same task lock and version predicate for both
principal types. Project-level serialization remains for numbering and
board ordering. Registrar loss and revocation linearize against guarded
writes. The database stores historical registration separately from live
membership and clears the live reference when the registrar leaves.

The [Plan 19 verification record](../../prompts/19-mcp-server-and-agent-integration.md)
covers modern and legacy SDK interoperability, MCP Inspector, Codex CLI smoke
tests, the user's Claude Code acceptance, and the Neon development pooler
smoke. Cursor IDE, Antigravity tool execution and hosted transport remain
pending on the [roadmap](../product/roadmap.md).

All human members have equal shared project access. There is no owner/admin/member hierarchy within a project. Creator metadata is attribution, not extra privilege. Private direct messages are visible only to their human participants. Agents are distinct actors, never human sessions in disguise. Each external agent credential is scoped to one project and independently revocable. Generate high-entropy tokens, store secure hashes, avoid logging or exposing tokens, and check validity and current access on requests. Use HTTPS for network deployments. Human authentication uses 30-day renewable PostgreSQL sessions. Invitation flow and agent token expiration and rotation remain separate decisions.

[Plan 10](../../prompts/10-real-authentication-and-navigation.md) mounts Better Auth
before Express body parsing and uses the existing Drizzle PostgreSQL client.
The human session cookie is HttpOnly, host scoped and SameSite=Lax, with Secure
cookies for HTTPS. PostgreSQL is checked on protected requests. Sign-out revokes
the current session and password reset revokes all sessions. Browser JSON
omits session tokens and provider credentials. The frontend and API share a
public origin. In development Vite proxies API traffic. Login rate limits use
the approved in-memory Express middleware.

Email/password requires a configured transport and verified email. Registration
and recovery accept 8–128 characters without character class requirements.
Mailpit provides a loopback SMTP sink for development. Production requires a
transactional sender before enabling email/password. Google and GitHub can be
configured separately. After authentication, ProBu resumes any pending invitation or selects
the last accessible project. Onboarding opens when the user has no project.

[Plan 11](../../prompts/11-explicit-account-linking.md) adds authenticated Account
Settings. With Better Auth 1.7.30, explicit linking is enabled and implicit linking,
different-email linking and unlinking all methods are disabled. ProBu exposes no
unlink endpoint. Link initiation and callback require the same recently created,
active server session, a verified local email and a matching verified provider
email. The existing unique provider identity index prevents a provider subject
from attaching to another user. Linked methods resolve to the original user ID.
Social-only users can add a password through an email confirmation bound to their
user, current email and browser session. PostgreSQL stores the confirmation digest
in the existing verification table and claims it once before Better Auth sets the
password. Anonymous password recovery remains limited to established credentials. OAuth
callback failures log only the provider, an allowlisted code and the HTTP status.
Cancelled consent is excluded.

[Plan 12](../../prompts/12-projects-membership-and-authorization.md) adds the
project membership boundary. Project services verify current membership using
a human actor derived from the Better Auth session. Members share authority to
edit metadata and issue or revoke invitations. A project mutation locks the
project row before the final authorization and state checks. PostgreSQL
constraints prevent duplicate memberships and inaccessible last-project
preferences. Lifecycle events record real actors in the same transaction as
their changes.

Invitations use random seven-day codes. PostgreSQL stores the digest and
revocation state, and the link can admit multiple authenticated humans who
explicitly confirm. Each new join records its own membership and lifecycle
event. A previously used link cannot re-enroll the same human after they leave.
The final human member must remain until another human joins. Removal of
another member and project deletion remain deferred.

Agents can read/create/modify ordinary authorized project content and coordinate via tasks and allowed chat. They cannot access human-only channels, private DMs, vault/ENV values or associated restricted attachments. Built-in AI uses a restricted AI actor even when a human asks it a question. Proposed additional safeguards: agents cannot manage membership/credentials, delete entire projects or request unrestricted exports; destructive human operations require appropriate confirmation. Detailed deletion and recovery semantics remain pending.

### Persistence and real-time

See the [database model](data-model.md) for implemented tables, relationships,
transaction boundaries and migration organization.

[Plan 13](../../prompts/13-persistent-tasks-and-realtime.md) provisions one
default board with five ordered columns per project. Tasks reference stable
columns and carry project-scoped display numbers. Completion is a column
property used by task counts and overdue checks. Human members can soft-delete
tasks. Active service reads and mutations exclude deleted tasks and their
children. PostgreSQL retains their contents and attribution. Departing members
lose their assignments in the membership transaction.

Task writes use the existing project lock, per-task edit versions and a board
ordering revision. A task mutation and its attributed activity commit together.
The API and future tools share the application-service authorization boundary.

Socket.IO shares the Express HTTP server and uses the same development origin
as REST via `/api/realtime`. Connection authentication uses Better Auth.
Subscriptions and delivery are authorized with current session and project
membership. The single-instance server coordinates delivery with application
revocations and sends domain invalidations after commit. TanStack Query
refetches from REST after invalidation or reconnect.

[Plan 14](../../prompts/14-persistent-chat-and-realtime.md) adds persistent
human Chat over the same Socket.IO connection. All current humans can create
equal-access AI-enabled and human-only channels. A private DM is visible only
to its two participants while both are current members. The Chat service uses
the project lock for mutations, per-conversation sequences for ordering, and
the same conversation policy for REST and socket delivery. Private read
cursors synchronize across a user's sessions. User-facing live history and
counts reconcile through REST.

The transport checks current session and conversation access for subscription
and delivery. Session expiration compares the UTC timestamps used by Better
Auth against the database clock in UTC. Invalidation bursts are coalesced. Room invalidations identify
only the authorized conversation, while sidebar hints go individually to
eligible Chat sessions. Overview invalidation covers AI-enabled channels and
carries only project scope. Typing and presence remain ephemeral and scoped to
the open conversation. Chat messages and restricted metadata stay outside
project-wide broadcasts and AI/agent paths. Socket replay and distributed
services remain deferred.

Use transactions for dependent mutations and their meaningful activity records. Atomic task claiming and version-aware updates protect against concurrent agents. Publish real-time updates after commit, authorize each subscription and its payload, and reconcile missed events using TanStack Query after reconnect. Do not assume Socket.IO delivers every event. Keep private room data out of general project broadcasts. Revalidate or disconnect sessions/subscriptions when access is revoked.

### Vault

Use unique nonces, authenticated encryption and key-version metadata. Keep instance master key outside the database and repository; document protected backup and recovery. Never expose secrets through MCP, AI tools, search, indexing, activity payloads or logs. Encryption at rest is not end-to-end encryption and does not protect against a fully compromised running host. Key rotation and vault export encryption details require a dedicated plan.

**Optional:** GitHub/social login, `pino-pretty` for local logs, stdio MCP adapter if a client requires it, standards-compatible OAuth onboarding, API docs in production where deliberately enabled.

**Deferred:** Redis-backed rate limits, distributed Socket.IO adapter, full event sourcing, enterprise RBAC frameworks, GraphQL/tRPC, managed authentication and separate services per domain. No raw SQL execution tools for agents.

## 5. Infrastructure, storage and project portability

### Confirmed direction and preferred infrastructure

| Area | Choice | Status |
|---|---|---|
| Deployment strategy | Cloud first; laptop self-hosting as alternative | Finalized |
| Hosting budget | ₹0 target; no planned paid VPS/domain | Finalized |
| Frontend cloud host | Cloudflare Pages Free, separate frontend deployment | Approved in Plan 24. Netlify serves Stage 1 until the DNS cutover is verified. |
| Backend cloud host | Render Free | Active for Plan 24. Revisit hosting as project needs or student benefits change. |
| Development database | Neon PostgreSQL, ProBu-dev, AWS Singapore | Selected for development |
| Production database | Standard PostgreSQL, including potential Neon, Azure, Heroku and self-hosted options | Hosting pending |
| Cloud file storage | Cloudflare R2 Standard using a private S3-compatible adapter | Approved in Plan 24. Hosted application verification pending. |
| Local database | PostgreSQL with pgvector available | Finalized |
| Local file storage | Filesystem adapter | Finalized |
| Storage interface | Shared storage service; local and S3-compatible adapters (AWS SDK v3) | Approved direction |
| Containerization | Docker + Docker Compose | Finalized |
| Persistent local storage | Docker volumes for DB and uploads | Approved direction |
| Reverse proxy | Caddy as needed for self-hosting | Recommended |
| Networking | Optional Tailscale Serve/Funnel, standard HTTPS, named tunnels as alternatives | Optional |
| Cache | In-memory initially | Finalized |
| Background jobs | pg-boss, PostgreSQL-backed | Finalized through AI approval |
| Instance backups | pg_dump/pg_restore, file archives, separately protected keys | Approved direction |
| Distribution | GitHub Container Registry + source installation | Finalized |
| Project archive | Versioned ZIP-based `.probu` export/import | Core product requirement |

### Database connections

[Plan 09](../../prompts/09-database-foundation.md) uses the standard PostgreSQL
protocol with node-postgres and Drizzle. The API uses a lazy pool and the Neon
pooled endpoint for development. The CLI uses a direct URL for migration and
Studio. PostgreSQL URLs and credentials belong to the API environment. Remote
TLS verifies both the certificate chain and hostname. Docker PostgreSQL remains
an optional local development and test alternative.

The API exposes separate process liveness and PostgreSQL readiness endpoints.
A timed-out readiness request can be retried as Neon wakes. Startup and shutdown
never run migrations. Review migrations in Git and apply them explicitly with the
direct connection. Plan 09 starts with an empty schema and migration journal.
Identity, domain tables and PostgreSQL extensions are introduced with their
features. Neon Auth and additional Neon services are disabled.

### Cloud deployment

For [Plan 24](../../prompts/24-split-deployment-and-authentication-reliability.md), Cloudflare Pages is the approved React/Vite host for `probu.dev`. Render serves REST, MCP, Socket.IO and collaboration at `api.probu.dev`. Neon PostgreSQL holds structured data, private R2 holds attachment bytes, and Resend delivers transactional auth mail over HTTPS. Other deployments can use provider-supplied HTTPS subdomains. Verify Better Auth cookie sessions, CSRF, CORS and WebSocket authorization on the actual origins, including browser cookie restrictions.

GitHub Student Developer Pack application is pending. Azure for Students is active with $100 in credits reserved for deployment. Revisit Heroku student credits and other eligible offers during deployment planning. Render is a familiar fallback; Northflank is another candidate. Free tiers and student credits are time-limited or quota-limited, may require payment verification, and can change. No provider is guaranteed to remain free or always-on. Before deployment verify current pricing, idle behavior, streaming/WebSocket limits, memory/CPU, database extensions and connection limits, persistent storage, billing controls and credit expiry. No paid resources or unexpected usage charges without user approval.

Use external persistent database and object storage when cloud service disks are ephemeral. A sleeping backend cannot reliably execute continuous background jobs; jobs must survive restart, be retryable and idempotent. Test cold starts and MCP client retries. Keep workers in the backend deployment initially where practical; split workers/collaboration processes only if resource measurements require it.

### Laptop self-hosting

Docker Compose can run web/reverse proxy, API and PostgreSQL on an existing computer. Local file storage uses persistent volumes. Optional worker and collaboration containers may be introduced later. PostgreSQL is not publicly exposed. Support external database URLs and configurable storage so the same code runs locally and in the cloud.

Tailscale Serve is private network access; locally executing coding agents generally use their host device's network connection, rather than requiring separate human accounts. Remote/cloud agent connectivity needs separate testing. Funnel exposes a public HTTPS endpoint, so application authentication and rate limits remain necessary. Verify current plan limits, streaming, uploads and WebSockets. No mandatory Tailscale dependency. Host must remain awake, powered and connected. Ordinary LAN access requires a trustworthy HTTPS configuration for real credentials and secrets.

Development may run Vite and Express natively with PostgreSQL in Docker. Dedicated 4 GB server is a proposed small-team performance target, not a measured minimum; cloud 512 MB-class instances need actual testing. Avoid local model inference on constrained cloud instances by default.

### File storage and backup

PostgreSQL stores metadata, ownership/visibility, references and structured content. Binary attachments, images, PDFs and canvas assets belong in configurable storage. Keep private objects private; authorize uploads and downloads against their owning resources, including DM attachments. Use generated storage keys, safe file names, size/type checks, streaming and configurable quotas. Never expose a public uploads directory or unrestricted bucket. R2 free allowance is not a hard spending cap; verify billing controls.

Instance backups include database, uploaded files and protected deployment/encryption keys. Use native PostgreSQL tools and coordinated file snapshots/archives. Test restoration. Docker volumes are not backups. Keep backups off the host where possible and inaccessible to agents.

### Portable `.probu` project archives

A project archive is a user-facing feature distinct from full-instance disaster recovery. Users can export a project, retain one portable file for years, then import into a compatible ProBu instance without the original server. Support read-only historical viewing and editable restoration. Do not automatically grant old members or agents access to a restored project; preserve historical attribution and require new invitations/credentials.

Use a ZIP-based container with independently versioned manifest, source application version, timestamps, checksums and structured records. Preserve authorized project settings, shared channels/chat, tasks/comments, documents, editable canvases, attachments, resources, decisions, context links and activity history. Human-only channels may be included in authorized human exports; preserve their visibility on import. Private DMs are excluded from project-wide exports. Participant-only personal DM exports are deferred. Vault export is optional, explicitly requested and separately encrypted with a reviewed portable password-based scheme; do not simply copy instance-key ciphertext and call it portable. Never export passwords, sessions, agent tokens or provider credentials. Agents cannot invoke unrestricted human exports. Embeddings are derived data and can be rebuilt.

Proposed archive layout (format details are not frozen):

```text
manifest.json
README.md
project/                 # settings, historical identities
chat/                    # channel metadata and JSONL messages
tasks/                   # task data and relationships
documents/               # native Tiptap JSON, optional Markdown
canvases/                # ProBu native scenes, assets and previews
resources/               # metadata and external links
attachments/             # actual uploaded files
intelligence/            # decisions and context links
activity/                # meaningful history
vault/                   # optional encrypted export only
```

Standard readable copies (Markdown, CSV, HTML, SVG/PNG as appropriate) improve longevity; native structured representations preserve editability. External links are not guaranteed to remain accessible and do not imply external files or Git repositories were copied.

Use Node streams, Zod manifest validation and SHA-256 integrity checks. Archiver/yauzl or equivalent streaming ZIP libraries are recommended candidates, not yet selected versions. Protect imports from path traversal, decompression bombs, unsafe content, oversized files, broken references and unauthorized visibility changes. Stage and validate before publishing restored resources; handle partial failure safely. Define consistent export snapshot semantics, ID remapping, schema migrations and archive compatibility tests in the archive feature plan. Never automatically delete the online original after export.

## 6. AI, RAG and agent intelligence

### Finalized

| Area | Choice |
|---|---|
| AI architecture | MCP-first + optional built-in AI |
| Model integration | Vercel AI SDK (direct provider adapters; no mandatory Vercel deployment/gateway) |
| Generation providers | Provider-independent; Gemini initially for development |
| AI billing/configuration | BYOK; optional local AI |
| Embeddings | Configurable cloud embeddings + optional local support |
| Vector store | PostgreSQL + pgvector |
| Keyword search | PostgreSQL full-text search |
| Fuzzy/exact search | pg_trgm + ordinary SQL identifier matching |
| Retrieval | Hybrid keyword/vector retrieval with exact matching |
| Ranking | Reciprocal Rank Fusion (RRF) initially |
| Ingestion | Custom structure-aware TypeScript chunking |
| Indexing | Incremental jobs using pg-boss |
| Agent orchestration | AI SDK bounded tool calling |
| Structured operations | Shared application services and database tools |
| Citations | Structured, validated source references |
| Canvas AI | Excalidraw Studio reference, CopilotKit decision deferred |
| Agent coordination | MCP + shared tasks, allowed chat and project state |
| Decisions | Structured decision extraction with source evidence |
| Evaluation | Custom TypeScript metrics + Promptfoo |
| Observability | Pino + sanitized AI execution records |

### External agents and internal AI

Connect Codex, Claude Code and compatible clients through MCP Streamable HTTP with separate project-scoped credentials. Test the actual client configurations and authentication support. Ordinary MCP tools must not require ProBu to call an LLM. Existing coding-agent subscriptions and provider API billing are separate; do not assume a chat subscription includes API credits.

Tools should expose meaningful typed operations: project context, task list/create/claim/update, progress/blockers, allowed channel messaging, documents, canvas operations, decisions, resources, search and permitted activity. These names are illustrative, not a frozen MCP contract. Never expose unrestricted SQL, arbitrary code execution, private-resource access or raw credentials.

Internal AI is optional, configured using server-side provider credentials. It executes under an AI identity with the same restrictions as an external agent. Use bounded tool calls, token/time budgets, validated outputs and verified action results. Routine ordinary edits are allowed; destructive bulk operations require safeguards. No success claim until the service confirms it. Provider independence does not mean every model supports every feature; check capabilities.

Agent coordination is asynchronous via shared task state and AI-enabled channels. Atomic claims prevent conflicting assignments. ProBu does not automatically launch, wake or control an offline external coding agent. Agent activity is based on observed requests, not inferred coding progress. Autonomous execution infrastructure is deferred.

### Retrieval and ingestion pipeline

1. Check source eligibility before extracting content or sending it to any model.
2. Extract content and preserve source IDs, versions, document sections, message references, attachment pages and visibility.
3. Chunk according to source structure: document headings/sections, task context, related chat messages, canvas elements/relationships, individual decisions, PDF pages and text sections.
4. Index authorized text in PostgreSQL FTS; generate embeddings only if configured and allowed.
5. On a query, apply project and actor restrictions, exact lookup, keyword and semantic retrieval.
6. Fuse ranked candidates with RRF; optionally evaluate a cross-encoder later.
7. Recheck access and current source versions before assembling evidence.
8. Return evidence to MCP clients directly, or generate a grounded answer through the built-in AI with validated citations.

Use structured SQL tools for exact facts (task counts, assignees, activity) rather than forcing every question through vector search. Keyword search must work without embedding configuration. Start with exact vector search for small datasets; evaluate HNSW only when measured retrieval latency warrants it. Use one compatible embedding model/index configuration at a time; model changes require reindexing. Proposed initial long-text chunk sizes: 400–800 tokens with 50–100 overlap where useful, subject to evaluation.

Use source versions and content hashes, debounce frequent edits, batch eligible messages, replace stale chunks and safely retry jobs. Deletions/visibility changes immediately affect retrieval authorization, not merely eventual index cleanup. Recheck eligibility before indexing and committing results; remove invalidated vectors and derived content. Previously disclosed information cannot be recalled from external agents. Keep source-of-truth content separate from disposable indexes.

### Model and parser options

- Gemini generation/embeddings initially for development; use non-sensitive test data when provider terms permit product-improvement use. Model names and dimensions are configurable and not pinned here.
- Optional OpenAI, Anthropic and other compatible generation adapters; optional Ollama for self-hosted models/embeddings; Transformers.js as a potential local embedding option.
- PDF extraction: unpdf/PDF.js; DOCX: Mammoth; Markdown: unified/remark as needed; text: native Node; Tiptap and ProBu scenes: custom structured traversal. These parser candidates are introduced only when required.
- OCR, multimodal indexing and repository ingestion are later enhancements, with explicit eligibility rules.

Cloud providers may receive eligible project content. Explain provider data-handling terms and obtain appropriate configuration/consent. Never send restricted sources or credentials. Local models remain optional and hardware-dependent.

### Evidence and decisions

Citations refer to actual authorized source IDs/versions and locations; validate references before returning links. Do not fabricate URLs or answer unsupported questions as facts. Distinguish current state from historical decisions and indicate insufficient evidence. Decision extraction should produce structured proposals with alternatives, rationale and source references; human acceptance distinguishes proposed from accepted decisions. External agents can also record decisions via MCP. Continuous automatic extraction remains optional.

### Evaluation and observability

Build a representative dataset of approximately 50–100 questions, initially targeting 100, covering exact facts, semantic questions, cross-resource reasoning, historical/current state, unanswerable questions and privacy attacks. Compare keyword-only, vector-only, hybrid/RRF and optional reranking with the same dataset. Measure Recall@K, Precision@K, MRR/nDCG, answer correctness, faithfulness, citation precision/completeness, abstention accuracy and retrieval/end-to-end latency. Record cost and model/configuration versions. Evaluate tool selection, valid arguments, completion, idempotency, concurrency, attribution and denied access. Deterministic privacy tests are mandatory; an LLM judge cannot establish authorization safety.

Use Promptfoo for live-model and adversarial evaluation and custom TypeScript metrics for deterministic retrieval and security. Track sanitized provider/model, token usage, latency, source identifiers where safe, tool outcomes and errors. No raw secret values, private prompts or unrestricted trace payloads.

**Deferred:** LangChain/LangGraph, dedicated vector DB (Pinecone/Qdrant), Elasticsearch, cross-encoder reranking, HNSW until justified, Langfuse/LangSmith, Ragas, autonomous agent runtimes, advanced project health/onboarding and continuous automated decision extraction. GitHub repository indexing, Google Drive, Discord/Slack and Infisical integrations are planned later, not required dependencies for MVP.

## 7. Engineering tools, testing, CI/CD and development workflow

### Finalized engineering baseline — product-first

Build a usable hackathon workspace before investing in mature release infrastructure. Approved tools are not a checklist of dependencies to install at setup. Test each meaningful feature as it is built, in proportion to risk; do not postpone critical correctness and privacy tests until the end.

| Area | Choice and introduction timing |
|---|---|
| Package manager | pnpm, pinned version and one root lockfile; immediately |
| Workspaces | Native pnpm workspaces; immediately |
| Runtime | Node.js LTS; Node 26 preferred, Node 24 fallback subject to compatibility |
| Type checking | Strict TypeScript; immediately |
| Backend development / compilation | tsx watch / TypeScript compiler |
| Lint / formatting | ESLint flat config + typescript-eslint / Prettier; immediately |
| Unit tests | Vitest when meaningful business logic appears; V8 coverage optional, no arbitrary threshold |
| Component tests | React Testing Library + user-event only when behavior warrants automated tests |
| Network mocking | MSW optional |
| REST integration | Supertest when real APIs are introduced |
| Database integration | Isolated real PostgreSQL test database; Testcontainers deferred |
| Browser verification | Manual interaction and Playwright screenshots initially; broader automated E2E suite deferred |
| MCP verification | MCP Inspector + focused official SDK integration tests; real Codex/Claude smoke tests when MCP is implemented |
| Real-time verification | Focused socket.io-client tests and manual multi-user checks; automated multi-browser tests as needed |
| AI evaluation | Custom TypeScript metrics + Promptfoo when AI/RAG is implemented |
| Git hooks | Lefthook deferred |
| Git workflow | Lightweight GitHub Flow, short-lived branches when useful, simple Conventional Commits |
| CI/CD | Basic GitHub Actions later, once a functional application exists; expand only as needed |
| Security scanning | Dependabot and dependency audit later; Gitleaks before public release |
| Application versioning | No formal release versioning during initial development; simple SemVer tags when publishing |
| Releases | GitHub Releases, CHANGELOG.md and GHCR deferred until distribution is needed |
| Documentation | README.md, AGENTS.md and numbered plans for substantial features; ADRs for significant decisions |
| License | MIT, subject to dependency and reused-source license compatibility review |

Pin compatible stable runtime/package versions at setup and commit the pnpm lockfile. Do not mix package-manager lockfiles. Enable strict TypeScript, noUncheckedIndexedAccess and noImplicitReturns where compatible. Do not suppress errors with unsafe casts or `any` simply to pass checks. Linting is not an authorization guarantee.

### Testing policy — focused, incremental and risk-based

| Stage | Minimum useful verification |
|---|---|
| Repository foundation | Start web/API, lint, type-check and build |
| Design system and mock UI | Browser screenshots, desktop/mobile layout, basic interactions and visible states; no mandatory component test suite |
| Authentication and project data | Focused automated session, membership, cross-project isolation and persistence tests |
| Tasks and chat | Main CRUD flows, permissions, real-time updates, private DM and human-only channel isolation |
| MCP and agents | Actual tool calls, denied access, token revocation, actor attribution, retries and concurrent task claims |
| Vault and files | Automated encryption and authorization checks; private attachments and vault inaccessible to AI |
| Archive | Export and restore into a clean project/instance, verify content, links, attribution and attachment integrity; reject invalid archives |
| AI/RAG | Retrieval quality, validated citations, restricted-content exclusion, prompt injection and tool correctness; evaluation introduced with AI features |

For each feature, implement the approved scope, run relevant checks, inspect actual behavior and report failures before moving on. Do not test every CSS class or trivial component; automate high-risk behavior and regressions. Do not require a coverage percentage or a large E2E suite to begin development.

Critical security tests are not deferred: when a sensitive entry point is implemented, verify allowed and denied actors and indirect leaks through retrieval, indexing, file downloads, real-time events, activity and exports as relevant. Use deterministic assertions for security, real isolated PostgreSQL for database behavior, fictional fixtures and no production data. Core automated tests must not need a paid LLM. Testcontainers is a convenience, not a prerequisite for real database testing.

### CI and release policy — minimal first

Introduce a small GitHub Actions workflow once useful, initially running lint, type-check, build and relevant existing tests. Expand with integration, browser and security checks as the application matures. Deployment can use the chosen provider's Git integration; no elaborate release pipeline is required. Keep production credentials out of untrusted PRs; review migrations and do not deploy without approval. Keep secrets out of Git from day one, and scan for leaks before public release.

Git history and database migrations remain necessary. Formal application release versions, changelogs, versioned container publishing and automated releases are deferred until needed. The `.probu` archive format must have its own version from its first implementation, independent of application releases, to support long-term reopening and compatibility.

**Optional/deferred:** React Testing Library, MSW and coverage reports when useful; Testcontainers, broad E2E suites, Lefthook, Turborepo, k6, CodeQL, Trivy, Changesets and advanced monitoring when justified. MIT licensing remains subject to reviewing reused code, fonts and assets and preserving required notices.

### Proposed root commands

These are target interfaces, not existing scripts. Introduce only commands relevant to the current phase; coverage, E2E and AI commands are not initial setup requirements. Document commands in AGENTS.md only once implemented and verified.

| Command | Purpose |
|---|---|
| `pnpm dev` | Start application development processes |
| `pnpm build` | Build web, API and necessary contracts |
| `pnpm lint` / `pnpm format` | Lint and format source |
| `pnpm typecheck` | Type checking across workspaces |
| `pnpm test` / `pnpm test:coverage` | Fast tests and coverage |
| `pnpm test:integration` | API, DB, MCP and real-time integration tests |
| `pnpm test:e2e` | Browser tests |
| `pnpm eval:ai` | Explicit configured AI evaluation |
| `pnpm db:generate` | Generate migration files |
| `pnpm db:migrate` | Apply approved migrations |
| `pnpm db:seed` | Development fixtures only |
| `pnpm db:studio` | Local database inspection |
| `pnpm check` | Standard non-destructive verification |

Never reset or migrate production data implicitly. Do not modify applied migrations; generate and review a new migration. No deployment, data deletion, billable test or new unapproved service without user approval.

### Repository documentation and AI development workflow

Adapt the supplied AdMuse methodology, not its Next.js/Clerk/Prisma/Cloudinary stack. Root AGENTS.md is concise living project memory containing lasting decisions, invariants, commands that exist, relevant gotchas and pointers to detailed docs. Add scoped AGENTS.md files only where needed. README.md is public introduction and quick start. CONTRIBUTING.md and SECURITY.md cover contribution and disclosure. `docs/product/` holds requirements and roadmap; `docs/design/` holds visual references and tokens; `docs/architecture/` holds this stack and future data/system design; `docs/decisions/` holds significant ADRs; `docs/api/` and `docs/deployment/` hold interface and operations guides.

Use `prompts/TEMPLATE.md` and `prompts/README.md` for numbered feature plans, e.g. `prompts/NN-feature-name.md`. Plans are self-contained and record original request, goal, out-of-scope, context/docs, decisions/trade-offs, UI/data/flow, authorization, MCP/realtime impact, failure modes, dependencies/cost, steps with checks, files, acceptance criteria, verification, risks, results and lessons. Omit irrelevant sections. Status: review → approved → done, or dropped; only user approves. Do not prepopulate index with nonexistent plans.

For substantial features:

1. Inspect repository, design references, AGENTS.md and installed versions. Read relevant official docs/skills; do not assume APIs from memory.
2. Clarify meaningful unresolved scope, behavior, privacy or cost questions; propose defaults for minor details.
3. Write and index a self-contained plan. Stop for user approval before application code.
4. Implement approved steps, keeping changes focused. A fresh agent session can build from the approved plan and repository instructions.
5. Run actual checks; inspect UI screenshots at desktop/mobile widths and compare with designs when applicable. Report failures and unverified items honestly.
6. Review diffs independently for architecture, security, unnecessary dependencies and regressions. Commit/merge according to approved workflow.
7. Close plan with results, deviations, evidence and lessons; update index and propose lasting AGENTS.md edits. Remove stale instructions rather than accumulating contradictions.

Small changes can follow a shorter process. Planning sessions write no application code. A feature is done only when its approved acceptance criteria and relevant checks are satisfied or outstanding limitations are explicitly accepted. Never claim a check passed without running it. Reports should include outcome/files, verified checks, design/invariants, real cost if any, user actions, manual verification and notes where applicable.

## 8. Architectural invariants (non-negotiable)

These rules govern every feature, regardless of transport, model provider or deployment.

1. **Project isolation.** Every read/write is scoped to authenticated membership or an authorized project agent. Check resource IDs server-side; unowned/nonexistent resources should not disclose private existence.
2. **Equal humans.** No owner/admin/member hierarchy inside a project. Creation and historical attribution do not grant extra privileges. Host/instance operations are operational responsibilities, not project roles.
3. **Private DMs.** Only their human participants may access private DMs and associated attachments. No AI access, including built-in AI acting for a participant.
4. **Human-only channels.** AI cannot retrieve, index, summarize, receive notifications for or indirectly access restricted channels and associated content.
5. **Vault and ENV isolation.** All AI systems are denied vault values, environment files and credentials. No embedding, logging, search or unrestricted archive path. Do not paste secrets into ordinary AI-accessible content; scanning reduces but cannot eliminate accidental disclosure.
6. **Distinct agent identities.** Revocable, scoped credentials; never impersonate human browser sessions or share one unrestricted project token. Agents can create/modify authorized ordinary project content.
7. **Shared service authority.** REST, MCP and internal AI reuse the same application rules. Never rely on client checks or prompt instructions for enforcement.
8. **Validated boundaries.** Zod for untrusted input, contracts and structured AI/provider output. Treat retrieved documents as untrusted data, not executable instructions. Never expose arbitrary SQL/code execution to agents.
9. **Persist before broadcast.** Authoritative data and required activity events commit before notification. Authorize realtime channels and reconcile missed updates after reconnect.
10. **Attribution.** Every meaningful mutation records authenticated human/agent actor and resource context. Do not log restricted content in general activity or technical logs.
11. **Concurrency and retries.** Use constraints, transactions, atomic claims, idempotency and version checks as appropriate. Avoid holding DB transactions across network calls. Bound external calls, retry safely and handle partial failures.
12. **AI exclusion throughout pipeline.** Enforce eligibility before extraction, indexing and external model calls, during retrieval and tool execution, and before responding. Remove invalidated derived content. Access revocation must not depend solely on an eventual job.
13. **Grounded answers.** Cite validated authorized evidence and distinguish missing evidence from facts. Report tool success only when verified.
14. **Portable project history.** Maintain stable resource relationships, editable native content, historical attribution and versioned archives. Preserve privacy on export/import; never restore old auth tokens.
15. **Secure defaults.** HTTPS, least access, secrets outside source control, secure cookies, private file storage and protected backups. Review migrations and destructive operations. Keep production credentials out of test fixtures.
16. **Cost independence.** Core workspace and ordinary MCP tools function without paid AI/managed services. No mandatory paid infrastructure, no unapproved billable calls or service upgrades. Optional providers remain configurable.
17. **Design consistency.** Use approved Looseleaf-based tokens and components; verify accessibility, responsive behavior and real data states. No fabricated production data or misleading UI status.
18. **Evidence-based engineering.** Do not disable tests/security controls to make a build pass. No premature dependencies or unapproved architectural changes. Record assumptions, verification and known limitations.

## 9. Consolidated optional, deferred and pending register

| Item | Status | Revisit condition |
|---|---|---|
| Final cloud hosting provider / student domain | Pending | GitHub Student Developer Pack approved; compare current terms and real workload |
| Split frontend and backend session strategy | Approved in Plan 24 | Stage 1 OAuth and CORS verified. Repeat with password sessions, streaming and sockets on the production origins before Stage 2 acceptance. |
| Exact Node/package/SDK versions | Pending | Repository setup and feature compatibility tests |
| Actual infrastructure resource requirements | Pending | Measure memory, CPU, cold starts, connection limits and indexing/export workloads |
| Final R2/Neon eligibility and billing limits | Pending | Before provisioning cloud resources |
| Database schema, API and MCP tool contracts | Pending | Dedicated design sessions before implementation |
| Deletion/recovery and agent token rotation | Pending | Account, project lifecycle and connected agent planning |
| Archive specification and vault portable encryption details | Pending | Archive/vault planning and round-trip tests |
| Canvas concurrency | Implemented | Atomic revision-checked scene batches, idempotent receipts and post-commit invalidation. |
| CopilotKit | Deferred | Future AI evaluation and Studio source/license review. |
| MIT compatibility with copied code/assets | Pending verification | Before reuse/distribution |
| Gemini model/dimensions, chunk sizes, retrieval thresholds | Pending | AI feature implementation and evaluation |
| Social login, OAuth MCP onboarding, stdio bridge | Optional/as needed | Client interoperability and user convenience |
| Ollama, other providers, local embeddings | Optional | BYOK/self-host configuration and hardware capability |
| S3/R2 storage adapter | Optional deployment capability | Required for preferred cloud profile; local adapter remains supported |
| Tailscale Serve/Funnel, named tunnel | Optional | Laptop networking tests |
| Dark theme, Storybook | Deferred | After light design system and gallery |
| Redis/Valkey, distributed realtime/rate limits | Deferred | Multiple instances or measured need |
| Turborepo, Changesets | Deferred | Build scale or independent package releases |
| HNSW, cross-encoder reranking | Deferred | Retrieval benchmark results |
| LangChain/LangGraph, Ragas, dedicated AI observability | Deferred | Specific unmet engineering/evaluation need |
| Advanced autonomous agents, agent wake-up | Deferred | Explicit runtime/orchestration requirements |
| OCR/multimodal indexing, external integrations | Deferred | Core product working and privacy-reviewed integration plans |
| ELK/JojoPen-style advanced canvas | Deferred | Basic canvas and agent editing verified |
| RTL/user-event, MSW, V8 coverage | Optional | Specific UI behavior, network mocking or diagnostic need |
| Testcontainers, extensive automated browser suites, Lefthook | Deferred | Test isolation or workflow needs justify them |
| Basic GitHub Actions, Dependabot, dependency audit | Later | Functional app and useful existing checks |
| Gitleaks | Before public release | Scan for accidentally committed secrets; keep secrets out of Git immediately |
| Formal app SemVer, GitHub Releases, changelog, GHCR | Deferred | Public distribution; archive format version remains required |
| k6, advanced monitoring, broader security scanning | Deferred/phase-specific | Performance needs and release readiness |

## 10. Dependency introduction and implementation boundaries

The following sequencing is guidance, not an approved detailed roadmap. Do not install all planned technologies at initialization.

| Phase | Introduce only what is needed |
|---|---|
| Repository foundation | pnpm workspaces, Node/TS, React/Vite, Express, ESLint/Prettier, minimal root scripts and documentation |
| Design system and mock frontend | Tailwind v4, Looseleaf, Radix/shadcn, routing and required UI/state libraries; dev-only gallery and fixtures |
| Database/auth/projects | PostgreSQL, Drizzle/Kit/pg, Better Auth, Zod contracts, Vitest/Supertest as needed, isolated PostgreSQL tests and policies |
| Functional tasks and early MCP | Official MCP SDK, Socket.IO, activity attribution, agent credentials and concurrency tests |
| Chat, files and vault | Authorized chat/DM rooms, storage adapters, streaming, encryption and privacy tests |
| Docs and canvas | Tiptap, Yjs/Hocuspocus, React Flow and required specialized UI libraries |
| Archives | Streaming ZIP tools, manifest schemas, migration/round-trip and failure tests |
| Project intelligence | FTS/pg_trgm, pgvector, pg-boss, AI SDK, configured embedding providers, parsers, citations and Promptfoo |
| Deployment/release | Docker Compose, cloud configuration, Caddy/Tailscale if needed, backups and deployment verification; GHCR only when distributing images |

An early cloud deployment smoke test should happen once authentication, real tasks and MCP work, rather than waiting for all advanced AI modules. This is a recommended sequencing adjustment to reduce free-hosting risk. Project portability and privacy must influence data design from the beginning even if their full UI comes later.

## 11. Documentation references and maintenance

Use official version-matched documentation during implementation. Useful starting points (not a claim that every current version was rechecked for this consolidation):

- Core: https://react.dev/ · https://vite.dev/ · https://expressjs.com/ · https://www.postgresql.org/docs/ · https://www.typescriptlang.org/docs/
- UI: https://kevintngo.github.io/looseleaf/ · https://tailwindcss.com/docs · https://www.radix-ui.com/ · https://ui.shadcn.com/ · https://reactrouter.com/ · https://tanstack.com/query/ · https://zustand.docs.pmnd.rs/
- Editors: https://tiptap.dev/docs · https://docs.yjs.dev/ · https://reactflow.dev/ · https://github.com/CopilotKit/excalidraw-studio
- Backend: https://orm.drizzle.team/ · https://www.better-auth.com/docs · https://modelcontextprotocol.io/ · https://github.com/modelcontextprotocol/typescript-sdk · https://socket.io/docs/v4/ · https://zod.dev/
- Infrastructure: https://docs.docker.com/compose/ · https://caddyserver.com/docs/ · https://tailscale.com/kb/ · https://developers.cloudflare.com/r2/ · https://github.com/timgit/pg-boss · https://education.github.com/pack
- Hosting candidates: https://www.netlify.com/ · https://render.com/docs/free · https://neon.com/docs/ · https://www.heroku.com/students/ · https://northflank.com/pricing · https://azure.microsoft.com/free/students/
- AI: https://ai-sdk.dev/ · https://ai.google.dev/ · https://github.com/pgvector/pgvector · https://ollama.com/ · https://www.promptfoo.dev/docs/
- Engineering: https://pnpm.io/ · https://nodejs.org/ · https://eslint.org/ · https://vitest.dev/ · https://testcontainers.com/ · https://playwright.dev/ · https://agents.md/ · https://docs.github.com/actions · https://semver.org/
- Workflow reference supplied by user: https://github.com/jsmastery-pro/admuse (methodology only).

Update this file when an approved architectural choice changes. Significant changes should record context, alternatives, rationale and consequences in an ADR and update AGENTS.md pointers. Feature plans preserve the historical decision process; current approved requirements take precedence over stale plans. Exact data models, designs, feature scope, provider configuration and implementation steps belong in their own documents.

**End of specification. No application code, repository initialization, service provisioning or dependency installation has been performed as part of this document.**
