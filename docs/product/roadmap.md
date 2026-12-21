# ProBu — Living Roadmap

**Destination:** `docs/product/roadmap.md`  
**Updated:** 2026-12-21\
**Status:** Advisory priorities, not an implementation instruction or fixed schedule.  
**Companion documents:** [Product requirements](requirements.md) · [Technology specification](../architecture/tech-stack.md) · [Agent instructions](../../AGENTS.md)

## How to use this roadmap

This is a shared guide for the developer and coding agents to understand what is done, what is worth building next and what depends on other work. The user's current prompt defines the task. Do not implement a roadmap item just because it is listed here. The approved requirements, technology decisions and privacy invariants still apply; raise conflicts before changing them.

- **Now:** immediate priorities, not necessarily in progress or authorized to implement.
- **Next:** the shortest useful path toward a working collaboration slice.
- **Later:** retained product scope and improvements, not a promise of dates or a strict sequence.
- **Completed:** verified work; distinguish documentation, mock UI and functional features.

Move items between sections when priorities or prerequisites materially change. Split or combine work as useful; update milestone status only with evidence. Record significant sequencing changes and their reason in the short change log below; do not rewrite the roadmap for every small fix. Changes to approved scope, stack or security rules need user approval and corresponding specification updates. For substantial features, use the plan template when appropriate; for small changes, implement and verify directly. AdMuse is inspiration only.

## Now — Everyday Chat usability

Built-in AI, hybrid RAG and Project Intelligence remain temporarily deferred while everyday usability takes priority. Their approved scope and privacy prerequisites remain in Later. Existing MCP collaboration remains part of the working core.

### Recent frontend and Chat work

Refine the live Looseleaf workspace around the accepted previews, with real data
and the existing collaboration and MCP foundation. [Plan 20](../../prompts/20-frontend-refinement-and-portfolio-readiness.md)
covers the shared shell, Authentication and Overview, Chat and Tasks, immersive
Canvas, and Documents. Implementation is approved in slices. Gallery review and desktop and mobile
evidence precede each live integration. The approved shared shell is integrated.
The approved sign-in design is integrated at `/sign-in`. [Plan 21](../../prompts/21-notebook-overview.md) records the approved notebook Overview, using a single-screen desktop spread and a continuous mobile page. [Plan 22](../../prompts/22-live-project-visual-rollout.md) verifies the approved project visuals together on signed-in desktop and mobile routes.

[Plan 23](../../prompts/23-live-chat-threads.md) adds persistent, one-level threads to signed-in Chat. The migration and collaboration flows passed isolated verification. Migration `0009` is applied to Neon development and the [Plan 24 hosted target](../../prompts/24-split-deployment-and-authentication-reliability.md#stage-1-hosted-release). Other existing instances need it before running the updated app.

## Next — Make the first useful collaboration slice

| Work | Dependencies / important constraints | Completion evidence |
|---|---|---|
| Realtime and activity follow-up | Extend Plan 13’s project subscriptions and activity patterns as future modules gain persistence. | Each module verifies scoped updates, revocation, reconnect and attribution. |
| Remaining MCP client compatibility | Cursor IDE, the full Cursor CLI workflow against ProBu, and Antigravity discovery and tool execution remain pending. Keep Claude Code and Codex client-specific restart and revocation on the matrix. | Exercise actual tool calls, readback, restart recovery and revocation in each pending client. Record versions and results in [Plan 19](../../prompts/19-mcp-server-and-agent-integration.md). |
| Hosted MCP compatibility | Tailscale Funnel header pass-through and latency, Render cold-start behavior against client timeouts, and the planned disposable Neon branch pooler matrix remain pending. Use isolated environments and synthetic data. | Record real client transport and restart evidence on the target hosts and claim/guard behavior on the isolated pooler. The Neon development pooler smoke passed. |

Once this slice is secure, use ProBu to manage its own development. External coding agents need no separate ProBu generation/embedding provider to use ordinary MCP tools. Closed agent sessions do not automatically wake up. Deploy a secure slice early if useful; do not wait for every AI feature.

For new MVP features, keep document sync on Yjs/Hocuspocus and keep canvas persistence scoped to the scene. Share authorized domain operations across REST, MCP and built-in AI. Keep frequent edits, agent progress and background processing from extending the existing project-wide write lock or triggering full project refetches. Keep provider and storage calls outside database transactions. Revisit current paths earlier if a new feature shows sustained lock waits, conflicts or delayed peer updates under its expected workload.

## Later — Complete the core and intelligence

### Hackathon-ready core (MVP)

| Work | Dependencies / important constraints | Completion evidence |
|---|---|---|
| Resource links and cloud storage | Chat attachments on private local storage are done (Plan 15). Remaining: resource links, scoped search, and an S3 adapter/AWS SDK v3 or R2 when needed. | Resource links and search over files, with no AI access to attachments or derived data from private DMs or human-only channels. |
| Collaborative documents | [Plan 16](../../prompts/16-collaborative-documents.md) covers human editing, private attachments and durable Yjs state. Future MCP operations must edit the live collaborative state and honor document visibility. | Implementation and local/Neon restore verification are complete and recorded. External Funnel and extended reliability verification remain deployment milestones, not implementation acceptance. |
| Search, decisions, links and overview | Existing resources; PostgreSQL FTS, pg_trgm, exact identifiers, separate human and AI-eligible search, evidence-linked decisions and cross-resource links. Complete actual overview/activity. | Relevant keyword results without AI keys; links and summaries respect both endpoints' permissions; restricted metadata excluded. |
| Portable project archives | Stable source IDs and native formats across modules; versioned ZIP `.probu` manifest, JSON/JSONL, checksums, originals, editable docs/scenes, read-only archive and editable restore. Streaming ZIP library chosen during planning. | Clean-instance round trip, integrity/links/attribution preserved, corrupt/oversized/traversal archives rejected. Project-wide export excludes private DMs and credentials; vault omitted by default, separately encrypted inclusion only if approved. Preserve human-only restrictions; rebuild indexes; historical agents cannot authenticate. |

### Project Intelligence (approved, optional for core usage)

| Work | Dependencies / important constraints | Completion evidence |
|---|---|---|
| Built-in AI and AI canvas | Existing domain tools and canvas; Vercel AI SDK, configurable BYOK providers, Gemini initially for non-sensitive dev data, optional Ollama. Consent/budgets, bounded validated tool calls, AI actor identity, Studio reference; CopilotKit evaluation deferred. | Core works without AI; authorized actions and editable diagrams verified; invalid outputs and unauthorized actions rejected. |
| Hybrid RAG and citations | Eligible project content, PostgreSQL FTS/pg_trgm/pgvector, exact identifiers and RRF; structure-aware TS ingestion, pg-boss, configurable embeddings, optional local Ollama/Transformers.js; unpdf/PDF.js, Mammoth, unified/remark where useful. Version/hash checks, incremental jobs, immediate access revocation, one model per index and reindex on change. | Keyword fallback, structured queries for exact state, semantic results and validated citations; edit/delete/restrict reindex tests and deterministic privacy checks. MCP can return evidence directly; no secret/ENV ingestion. |
| Decision extraction, onboarding and evaluation | Existing decisions and retrieval; schema-validated proposals with sources and approval; evidence-linked onboarding; custom TS metrics + Promptfoo, sanitized execution records. | Actual keyword/vector/hybrid comparison, Recall@K/MRR/nDCG, citation correctness/completeness, abstention, latency and tool accuracy; initially small fictional dataset, expand as useful toward 50–100 questions. No invented benchmarks; live model tests separate from ordinary checks. |

### Deployment and recovery (can move earlier)

- Production runs on Cloudflare Pages Free, Render Free, Neon, private R2 and Resend, with Name.com as registrar. Keep the Netlify rollback deployment available through DNS convergence. A full isolated restore of the hosted database and media remains to be demonstrated. [Plan 24 production release](../../prompts/24-split-deployment-and-authentication-reliability.md#production-release)
- Support local Docker Compose, persistent storage and optional Caddy/Tailscale Serve/Funnel. Public tunnels still require authentication. Verify cookies across actual origins (same-origin proxy or backend-served frontend if needed), CORS/CSRF, WebSocket/Hocuspocus/MCP, timeouts, job recovery and RAM before remote real use.
- Back up database, files and separately protected encryption keys/config; demonstrate isolated restore. Archives are not instance backups. Add simple GitHub Actions when useful; keep deployment credentials away from untrusted PRs.
- Before publication: secret scanning, dependency/license review, README/setup/security/recovery guidance; MIT subject to compatibility. Optional simple release tags and GitHub Releases; GHCR only for distributing images. No elaborate release automation.

### Future / deferred (not dropped)

Canvas follow-ups include SQL and DBML import/export, schema-to-diagram conversion and richer structured relationships, connector editing and reconnection, more node templates and architecture icons, better database and wireframe components, presentation mode, large-selection performance, Hand panning over elements and temporary Space panning, and further visual and mobile refinements.


- **Performance follow-up after the functional MVP.** Compare the same Chat send and task move over loopback and remote access. Time database checkout, SQL, lock wait, mutation acknowledgement and peer refresh separately. On the laptop in the December 2026 audit, warm loopback HTTP was about 1–6 ms, warm pooled Neon queries took 56–74 ms, and read-only transactions with 9, 14 and 24 sequential commands took 0.54–0.59 s, 0.94–1.12 s and 1.54–1.63 s respectively. Funnel was off during the probes. Use the next remote test to verify the WebSocket upgrade and measure the relay path separately. Prioritize batched task reordering, shorter transactions, batched realtime authorization, narrower refetches and better mutation reconciliation. Review pool size and API/database locality with deployment measurements. Preserve revocation, operation IDs, version checks and post-commit delivery.

- Task dependencies and richer progress tracking beyond the task checklist remain deferred. Exclusive agent claims are part of the first MCP integration.

- **Multiple task boards and customizable columns.** Later, allow project members to manage and navigate boards such as Frontend, Backend and AI, choose each board's columns and completion semantics, and move tasks between boards while preserving project scope, stable task links and attribution. Plan 13 shows one default board with five fixed columns. Board and column management and cross-board moves belong to a later plan. [Plan 13](../../prompts/13-persistent-tasks-and-realtime.md)

GitHub integration and selective repository indexing; Google Drive, Discord/Slack and Infisical integrations after data-flow review; richer onboarding and project health; continuous decision extraction; cross-encoder reranking after measurement; OCR/multimodal indexing; autonomous agent wake-up/runtime; advanced canvas layout and multiplayer cursors; dark theme after light design; remaining mobile and visual preview refinements after real use; participant-only personal DM export. Native mobile apps, enterprise roles and billing remain outside initial scope. See requirements and technology specification for the full status of optional/deferred capabilities.

## Completed

- [x] Responsive Chat gestures, realtime alerts, cross-project unread badges, notification preferences and PWA support are live on the existing deployment. The operator accepted deferring physical phone native notification checks. [Plan 25](../../prompts/25-notifications-chat-ux-and-pwa-integration.md)

- [x] Stage 2 hosted authentication, private R2 and persistent Vault, with the Cloudflare Pages cutover at `https://probu.dev`. Verified desktop and mobile access, collaboration, external MCP and the production DNS and TLS configuration. [Plan 24](../../prompts/24-split-deployment-and-authentication-reliability.md)

- [x] Minimal working repository. The pinned toolchain passed a clean frozen install, lint, formatting, typecheck and build. Both apps started and the health endpoint worked in development and from compiled output. [Initialization plan and verification](../../prompts/01-initialize-workspace.md)
- [x] Seven technology discussions and revised product-first technology specification.
- [x] Product requirements specification.
- [x] Initial AGENTS.md, planning template and plan index prepared.
- [x] Flexible roadmap prepared.

- [x] Light design tokens, reusable primitives, and the development gallery. [Implementation and screenshot verification](../../prompts/02-initial-design-system.md)
- [x] Responsive workspace shell and project navigation with development fixtures. [Implementation and screenshot verification](../../prompts/03-workspace-shell-and-navigation.md)

- [x] Representative [Overview](../../prompts/04-project-overview.md), [Tasks and Task Details](../../prompts/05-tasks-and-task-details.md) and [Chat](../../prompts/06-chat.md) previews with fixture data and recorded browser checks. The initial Chat visuals were accepted.
- [x] [Authentication and onboarding previews](../../prompts/07-authentication-and-onboarding.md) with fixture data and recorded browser checks.
- [x] Final [Chat preview refinement](../../prompts/08-chat-refinement.md) before the data foundation. Browser verification covers conversation details and shared content, quoted replies, threads, reactions, technical content and responsive interaction.

- [x] [PostgreSQL database foundation](../../prompts/09-database-foundation.md). Verified live Neon TLS and readiness, isolated migration tooling, graceful shutdown and credential exclusion.

- [x] [Human authentication and connected navigation](../../prompts/10-real-authentication-and-navigation.md). Verified database sessions, revocation, local email verification and recovery, protected onboarding and the Neon authentication migration. Manual Google OAuth and the account-linking restriction were verified. Production email delivery remains pending.

- [x] [Explicit account linking](../../prompts/11-explicit-account-linking.md). The account holder confirmed live Google and GitHub authentication and explicit linking. Isolated tests covered session binding, identity collisions and password setup.

- [x] [Projects, membership and project authorization](../../prompts/12-projects-membership-and-authorization.md). Verified project creation, reusable invitations, equal member permissions, switching, leave rules and cross-project isolation with real sessions. Applied the reviewed migration to Neon development after disposable PostgreSQL verification.

- [x] [Persistent Tasks and project realtime](../../prompts/13-persistent-tasks-and-realtime.md). Verified and manually accepted the default Kanban board, task persistence, project-authorized collaboration and single-instance realtime. Applied the reviewed migration to Neon development.

- [x] [Persistent Chat and conversation realtime](../../prompts/14-persistent-chat-and-realtime.md). Verified human channels and private DMs, message history and author actions, unread tracking, shared previews and conversation realtime. Applied the additive migration to Neon development. Manual acceptance is pending.
- [x] [File storage and Chat attachments](../../prompts/15-file-storage-and-attachments.md). Verified private filesystem storage, quota-bounded uploads with validation and previews, scoped downloads with immediate revocation, cleanup, and a paired database/filesystem restore. Applied the additive migration to Neon development. The user verified the flow remotely over Funnel and accepted the plan. Deferred: the mobile draft-chip "Ready" label.
- [x] [Persistent collaborative documents](../../prompts/16-collaborative-documents.md). Verified local disposable-PostgreSQL API suites, 1440 px/390 px browser flows, live collaboration and Neon restore drills. Migration `0005` was applied to Neon development and the implementation was accepted. External Tailscale Funnel, final deployment acceptance and extended reliability checks remain pending.

- [x] [Persistent collaborative Canvas](../../prompts/17-persistent-collaborative-canvas.md). Accepted native scenes, private images and revision-checked collaboration. Verified the existing Neon migration `0006`, a current paired restore, two-member editing and reload recovery. Future MCP editing must use the same authorized operations. Hand panning, large-selection performance and public-distribution licensing remain follow-ups.

- [x] [Encrypted Project Vault](../../prompts/18-encrypted-project-vault.md). Accepted Vault preview and implemented encrypted environments, human-only reveal/copy and history, dotenv import/export and recent authentication. Verified disposable PostgreSQL migration and protected restore, plus live desktop and mobile flows. Migration `0007` applied and verified on Neon development on 2026-12-19, with paired backup, restore drill and secret-hygiene scans. Accepted by the user on 2026-12-19. Live Google and GitHub reauthentication against the real providers and hosted deployment remain pending.

- [x] [MCP server and external agent integration](../../prompts/19-mcp-server-and-agent-integration.md). Delivered 22 tools, project-scoped revocable credentials, the agent connection UI and actor attribution. The user accepted Plan 19 on 2026-12-20 after testing Claude Code project context, task creation and claims, document and Canvas creation and editing, shared Chat, and preservation of existing content. Migration `0008` and the Neon development pooler smoke passed. The pending client and hosted compatibility checks are listed under Next.

Keep optional ideas in [Improvements](improvements.md).

## Key milestones

| Milestone | Exit condition | Status |
|---|---|---|
| Part 1 · Visual foundation | Dev shell, light tokens/gallery, representative fixture previews and Chat refinement verified. | Complete. Further mobile and visual refinements deferred. |
| PostgreSQL database foundation | Verified Neon readiness and TLS, local migration workflow and shutdown. | Complete |
| First usable slice | Real users/projects/tasks, live attributed updates and an external MCP agent; verified access controls. | Complete. The user accepted Plan 19 after manual Claude Code testing. Local Codex, SDK and Inspector verification and the Neon development pooler smoke passed. Client and hosted compatibility follow-ups remain under Next. |
| Hackathon-ready MVP | All core modules in requirements work without a ProBu AI provider, including archive round trip and actual backup restore. | In progress. Human Chat, Chat attachments and collaborative Documents are implemented and verified locally. Funnel deployment verification and remaining modules are pending. |
| Project Intelligence | Optional AI, editable canvas actions, cited retrieval and documented evaluation with strict privacy. | Not started |
| Distribution | Independent installation and recovery documented; public release only when ready. | Not started |

Milestone order is flexible where prerequisites allow. No dates or mandatory phase numbers. MVP scope remains governed by requirements, not checklist length.

## Minimum verification policy

| When | Required evidence | Not required by default |
|---|---|---|
| Every meaningful change | Relevant lint/typecheck/build, behavior inspected, failures reported | Full suite for a minor copy change |
| UI-only work | Browser screenshots and interaction checks | Unit tests for every component/CSS class |
| Real data/API | Focused Vitest/Supertest with isolated real PostgreSQL | Testcontainers or arbitrary coverage thresholds |
| Auth, privacy, vault, agents | Automated positive and negative authorization, encryption/transaction checks | Waiting until final release to test security |
| Realtime | Two-client behavior, reconnect and denial checks | Exhaustive automated browser matrix |
| Archive | Real export/import round trip, corruption and exclusion checks | Application release versioning system |
| AI | Actual evidence, deterministic privacy checks, focused evaluation | Running billable AI evals on every commit |

Playwright can be used for screenshots/browser verification without creating an automated E2E suite. React Testing Library, MSW, coverage reports and Testcontainers are optional/deferred. Lefthook, extensive CI, k6, CodeQL, Trivy, Storybook, Turborepo, Redis and advanced observability remain deferred until a real need. Keep Git history and reviewed database migrations from their first use; never reset production data to make tests pass.

## Significant roadmap changes

- 2026-12-21 — Released Plan 25 on the existing Cloudflare Pages, Render and Neon stack. The operator approved production rollout and deferred physical phone verification.

- 2026-12-21 — After the Plan 24 deployment, prioritized everyday Chat usability through [Plan 25](../../prompts/25-notifications-chat-ux-and-pwa-integration.md). RAG and advanced AI remain deferred. The user approved Stage A first and Stage B to follow, with a separate production release gate.

- 2026-12-20 — Prioritized the live Looseleaf refinement and portfolio readiness after MCP acceptance. Temporarily postponed built-in AI, RAG and Project Intelligence to bring the existing workspace closer to its accepted previews. [Plan 20](../../prompts/20-frontend-refinement-and-portfolio-readiness.md) is approved for staged implementation.


- 2026-12-18 — Manual acceptance of the Canvas POC establishes the editor baseline and moves persistent Canvas into Next. The earlier Canvas mockup is historical.
- 2026-12-18 — Completed Chat attachments on private filesystem storage. The remaining work (renamed "Resource links and cloud storage") covers resource links, scoped search over files and an optional cloud adapter. See [Plan 15](../../prompts/15-file-storage-and-attachments.md).
- 2026-12-19 — Kept functional MVP work ahead of performance tuning. Read-only timing probes showed that sequential Neon calls can account for much of the reported delay. Deferred tuning and recorded concurrency considerations for new modules.

- 2026-12-18 — Completed the human messaging portion of the Chat and resources milestone on top of the verified Tasks realtime transport. Dedicated file storage and resources remain on the roadmap. See [Plan 14](../../prompts/14-persistent-chat-and-realtime.md).

- 2026-12-18 — Implemented and verified the persistent Tasks and single-instance realtime portion of the first collaboration slice. Applied the reviewed migration to Neon development. The user manually verified and accepted [Plan 13](../../prompts/13-persistent-tasks-and-realtime.md).

- 2026-12-18 — Recorded multiple task boards and customizable columns as future work at the user’s request. Plan 13 retains the single-board MVP.

- 2026-12-18 — Completed [Plan 12](../../prompts/12-projects-membership-and-authorization.md). The verified project membership boundary is now in place for functional tasks.

- 2026-12-17 — Completed [Plan 10](../../prompts/10-real-authentication-and-navigation.md). The next slice can build project creation and membership on real human identities.

- 2026-12-17 — Closed Part 1 and began Part 2 with [Plan 09](../../prompts/09-database-foundation.md). Selected Neon ProBu-dev in AWS Singapore for development, reserved Azure credits for deployment and separated database infrastructure from authentication.

- 2026-12-17 — Completed the approved Chat preview refinement before the Neon database foundation to resolve messaging and content presentation friction before backend work.
- 2026-12-16 — Replaced fixed numbered phases and prewritten prompts with Now/Next/Later/Completed priorities at the user's request. Retained product scope, prerequisites, security gates and milestone outcomes. Actual prompts are written against current code and user intent.
- 2026-12-17 — With the representative previews in place, moved data and authentication into Now. Real collaboration will give the team evidence for future UX decisions.
