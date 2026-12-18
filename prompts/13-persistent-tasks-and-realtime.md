# 13 · Persistent Tasks and project realtime

Status: done

**Schema amendment:** Approved. The MVP provisions a default board and five columns per project.

**Request**

> Build the ProBu persistent Tasks module and foundational real-time synchronization.
>
> Read AGENTS.md, the approved technology specification, product requirements, living roadmap, completed implementation plans and existing source code.
>
> Study the existing Tasks development preview, Kanban board, task detail interface, drag-and-drop implementation and the actual design references under docs/design/.
>
> Preserve the existing design and interactions wherever possible. The goal is to connect the current Tasks interface to real backend functionality rather than rebuild or redesign it.
>
> **Task management**
>
> - Implement persistent task creation, viewing, editing and deletion with confirmation.
> - Support the existing task statuses, priorities, descriptions, due dates and board interactions.
> - Support assigning tasks to actual current project members.
> - Implement project-specific labels, task comments, search and existing filtering capabilities.
> - Persist drag-and-drop status changes and ordering across browser refreshes, sessions and collaborators.
> - Preserve stable task identifiers and direct task detail links.
> - Handle loading, empty, submitting and error states.
> - Update relevant task counts and previews on the real project Overview page.
>
> **Database and backend**
>
> Design the relational PostgreSQL schema using Drizzle according to the existing product requirements.
>
> Consider tables for tasks, task assignees, labels, task-label relationships and comments. Add only the tables genuinely necessary for this feature.
>
> Reuse the project authorization foundation established in Plan 12. Scope every task, comment, label, assignment and mutation to its project.
>
> Validate that assignees are current project members. Define what happens to task assignments when a member leaves a project without losing historical attribution.
>
> Use appropriate transactions, constraints and concurrency handling for task mutations and board ordering.
>
> Handle simultaneous task edits and drag-and-drop operations without silently corrupting task state or ordering.
>
> Record meaningful mutations with timestamps and the responsible human actor. Preserve a service architecture that future MCP agents can reuse without duplicating task business logic.
>
> Do not implement AI agent authentication or MCP yet.
>
> Generate and review an additive migration. Verify it using disposable PostgreSQL before applying it to Neon development. Preserve existing authentication, project and membership records.
>
> **Real-time synchronization**
>
> Introduce Socket.IO on the Express backend and socket.io-client on the frontend according to our approved technology stack.
>
> Establish a small, reusable project-scoped real-time foundation that future Chat, documents and MCP-driven updates can reuse.
>
> Authenticate connections using the existing Better Auth human session.
>
> Authorize access to each project subscription on the server. Do not trust client-supplied user or project identities.
>
> Ensure removed memberships, voluntary leaves and revoked sessions cannot continue receiving protected project events.
>
> Broadcast task mutation notifications only after successful database commits.
>
> Use TanStack Query for authoritative server state, cache invalidation, appropriate optimistic updates and rollback when mutations fail.
>
> Handle disconnects and reconnects by reconciling with current server data. PostgreSQL remains the source of truth.
>
> Keep the initial implementation suitable for one backend instance. Do not introduce Redis, distributed messaging, event sourcing or additional infrastructure.
>
> **Frontend integration**
>
> Replace temporary task fixture state with the real task API in authenticated workspaces.
>
> Reuse the existing Looseleaf components, feature-based organization, workspace shell, design tokens and dnd-kit interactions.
>
> Keep drag-and-drop responsive and avoid unnecessary full-page loading or visible flickering.
>
> Preserve existing development-only previews. Never mix fictional task data with real projects.
>
> Do not globally redesign typography, colors, animations or the workspace shell.
>
> **Scope restrictions**
>
> Do not implement persistent Chat, file uploads, documents, canvas, vault, AI, MCP, notifications, archive processing or unrelated modules.
>
> Do not introduce custom workflow builders, advanced automations or excessive project management complexity.
>
> Only introduce dependencies necessary for this feature.
>
> **Workflow**
>
> Prepare a concise implementation plan using prompts/TEMPLATE.md and index it.
>
> Include the proposed database schema, API endpoints, task ordering strategy, permission rules, activity attribution and real-time event lifecycle.
>
> Ask me about meaningful unresolved product decisions, especially if the existing requirements and interface do not establish task statuses, assignment behavior or deletion semantics.
>
> Stop for my approval before implementation.
>
> After approval, implement incrementally.
>
> Verify task creation, editing, deletion, assignment, comments, filters, drag-and-drop persistence and direct links.
>
> Use two authenticated browser contexts to verify that one collaborator's task changes become visible to another without refreshing.
>
> Verify project isolation, unauthorized requests, concurrent task mutations, membership loss, optimistic rollback and reconnection recovery.
>
> Keep testing practical and focused on important functionality and security boundaries. Reuse the existing testing tools without introducing unnecessary testing infrastructure.
>
> Run the existing development checks, update the implementation plan, plans index, architecture documentation and living roadmap, and report using our established reporting format.
>
> Do not push to GitHub until I have manually verified the feature.

## Goal and scope

Deliver the human Tasks and project synchronization portion of **Next · First useful collaboration slice**. Two current members can use the same persisted board and task details, with current summaries on Overview. This plan covers TASK-01–04 and TASK-06–07 for human collaboration. Agent claims, dependencies and arbitrary context-link management remain follow-up work. Keep AI, MCP, Chat persistence, uploads, other modules, workflow builders and deployment outside this slice.

## Context and decisions

- The [task requirements](../docs/product/requirements.md#44-tasks-core) propose three initial statuses and leave additional statuses to this plan. The accepted [Plan 05](05-tasks-and-task-details.md), [board](../docs/design/tasks.webp) and [detail](../docs/design/task_detail.webp) already show five. Adopt Backlog, To do, In progress, In review and Done for live tasks, with the existing Low, Medium, High and Urgent priorities and independent blocked flag and reason.
- Keep the preview's single optional human assignee. Members can assign themselves or any current teammate. Assignment is ordinary editing. An assignee who leaves is cleared atomically, and rejoining does not restore the assignment. Task, comment and activity authors keep attribution after leaving.
- **Approved deletion policy.** Any current human member can confirm soft deletion. Preserve task content, comments, stable identifiers and historical attribution. Exclude deleted tasks from active board reads, search, counts, direct access and ordinary future AI/MCP paths. Trash, restore and permanent deletion are deferred.
- [Plans 09–12](README.md) establish Drizzle migrations and PostgreSQL, Better Auth, and the membership boundary. Plan 12 already serializes writes and voluntary leave on the project row. Removing another member remains deferred. The delivery authorization check must still reject a membership that disappears by any path.
- Inspected the current task source, board, detail, form, project page routes, membership service and session boundary alongside the design references. Local pins verified: Better Auth 1.7.30, Express 5.3.0, Drizzle ORM 0.45.4, React Router 8.5.4, dnd-kit Core 6.3.1 and TanStack Query 5.108.0. Consulted [Better Auth sessions](https://better-auth.com/docs/concepts/session-management), [Express 5 API](https://expressjs.com/en/5x/api.html), [Drizzle transactions](https://orm.drizzle.team/docs/transactions), [PostgreSQL 18 locking](https://www.postgresql.org/docs/18/explicit-locking.html) and [TanStack Query v5 optimistic updates](https://tanstack.com/query/v5/docs/framework/react/guides/optimistic-updates).

## Design

### Data, permissions and attribution

- `tasks` stores a stable UUID for routing, an immutable per-project display number searchable as a task key, title, description, priority, date-only due date, blocker fields, integer position, edit version, actor IDs and timestamps. Store `deleted_at` and `deleted_by` together on soft deletion. Apply the active-task predicate in the service before reading or mutating a task or its child resources. Allocate monotonic display numbers under the project lock.
- `task_assignees` has one row at most per task. Composite foreign keys scope it to the task and to `project_memberships(project_id, user_id)`. Cascade orphaned assignment rows on membership removal. In the leave transaction, bump versions of affected tasks and record their assignment changes before deleting the membership. All supported future membership removal flows must use the same cleanup rules.
- `task_labels` holds stable project-local label IDs and a unique normalized name per project. `task_label_links` enforces same-project references and unique task/label pairs. Let members reuse or create normalized labels while editing tasks. Removing a label from one task only detaches it there. Standalone label administration is deferred.
- `task_comments` stores plain text, stable ID, project and task, author and timestamp. Support posting and reading comments. Keep the existing add/check subtask interaction with a bounded, Zod-validated checklist on the task row. Checklist items have stable local IDs and completion state. Task dependencies and standalone subtask assignment are outside this slice.
- `task_activity` stores project, stable task reference, action, actor, time and minimal typed details for meaningful changes. Include create, field changes, assignment, labels, status/order, checklist, comment posting and deletion. Keep denormalized comment text and arbitrary request bodies out of activity. Human authors reference the account independently of membership. Store a unique actor/project operation ID and request fingerprint for retryable task mutations. A repeat with the same validated intent returns a receipt without another write or event. A conflicting reuse returns 409. Activity is written in the mutation transaction.
- Index project/column/order and project/task histories. Enforce bounds and same-project references in PostgreSQL where practical. Validate Zod requests and responses, including dates, operation identifiers and a bounded checklist. Scope every read and write to the current human and the URL project. Check membership before returning resource-specific errors. Use indistinguishable 404s for missing, foreign and inaccessible task resources and 401 for unauthenticated callers. Authorized stale edits receive a 409. Author identity always comes from the authenticated request.

### Boards and columns

- `task_boards` has a stable UUID, project ID, display name, default designation and board revision. A partial unique index allows at most one default per project. The migration and project-create transaction ensure each project has a default. The project owns its display-number counter and each board owns its ordering revision.
- `task_columns` has a stable UUID, project and board IDs, immutable board-local key, display label, integer column order and an explicit completion flag. Enforce unique key and order per board. Seed Backlog, To do, In progress, In review and Done in that order, with only Done marked complete. Overdue, open and done calculations use the flag, independent of a column label or its order.
- Each task stores `project_id`, `board_id` and `column_id`. Composite foreign keys from column to board and task to column enforce a consistent project and board at the database boundary. Use active-only uniqueness for positions within each column. Task UUIDs, project-local display keys and detail URLs remain stable when a task moves. Record source and destination column IDs in move activity. [PostgreSQL 18 constraints](https://www.postgresql.org/docs/18/ddl-constraints.html)
- Backfill the default board and five columns for existing projects in the additive migration. Create both in the project service's existing creation transaction for new projects. Project creation retries reuse the existing board. Centralize the default keys and rules in code and verify the checked-in migration against them so upgrades and clean installs converge.
- Keep MVP REST project-scoped. The service resolves the authorized default board and its five keys. The live UI can continue to display and filter by the existing statuses, mapped to the stored columns. Future tools can use stable board and column IDs and the same project-scoped services. Board navigation and management, column editing, workflow builders and cross-board moves stay deferred.
- A PostgreSQL enum is simpler for a globally fixed workflow. Per-board choices, labels and ordering would still need relational records later, plus a backfill of task status references. Two small tables now add a join, scoped constraints and default provisioning. They make those choices ordinary data and keep completion semantics explicit from the first live task. Keep priority constrained to the four approved values. [PostgreSQL 18 enum types](https://www.postgresql.org/docs/18/datatype-enum.html)

### REST and concurrency

All paths below are relative to `/api/projects/:projectId`. Reuse the Plan 12 session and write-origin checks and place authorization and business rules in a transport-independent tasks service.

| Method and path | Purpose |
| --- | --- |
| GET `/tasks` | Ordered board summaries, display keys, comment counts, label catalog and board revision |
| POST `/tasks` | Create using a stable operation ID and append to the selected column |
| GET `/tasks/:taskId` | Task details with attributed comments and activity |
| PATCH `/tasks/:taskId` | Edit fields, labels, assignment, checklist or set status with expected task version |
| DELETE `/tasks/:taskId` | Confirm in the UI, then submit a version-checked deletion |
| PATCH `/tasks/:taskId/position` | Move within the default board by destination column and adjacent task anchor with expected task version and board revision |
| POST `/tasks/:taskId/comments` | Append an attributed comment with a stable operation ID |
| GET `/tasks/summary` | Real Overview counts and a bounded linked preview |

Use existing `GET /members` for assignee options and the current session for “My tasks.” Keep board search by title and task key and combine it with All/My/Blocked and status, priority and assignee filters over authorized summaries. Load full comment and activity text only on detail.

Take Plan 12's project lock before mutation checks and recheck membership while holding it. Use integer positions and renumber only touched columns under the lock. Keep unique active positions per column and use a collision-free two-phase position rewrite if needed. A move names an authorized anchor and a before/after side, or explicitly appends. The server resolves it against the full destination column, so filtering never drops or reshuffles hidden cards. New tasks and status changes outside drag append. Create, move, status change and deletion advance board revision. Increment the edited task's version for semantic changes, including a move or assignment cleanup. Incidental position renumbering does not change other tasks' edit versions. Independent comment appends can succeed concurrently. Read board revision and board rows from one snapshot. On conflict preserve the form draft, show the current result and let the collaborator retry deliberately. Reuse the same operation ID after an ambiguous transport failure.

### Realtime and frontend

- Attach Socket.IO to the Express HTTP server. Proxy its path, including upgrades, through the same Vite origin as REST. Check the configured origin for browser connections on both polling and WebSocket. Authenticate from the Better Auth cookie at connection, with refresh and session cookie cache bypassed. Bind the validated session ID and human ID to the socket. Validate project UUIDs and authorize a subscription afresh before acknowledging it. Keep one active project subscription per workspace client.
- Services publish domain invalidations after successful commits, including changes from a member leaving. Use room membership to identify candidate sockets and check current PostgreSQL membership and session ID, user and expiry before sending. Fail closed, evict unauthorized subscriptions and disconnect expired or revoked sessions. Add a bounded recheck for quiet connections. Coordinate subscription/send with in-process membership and session revocation paths so an authorization result obtained before a concurrent revoke cannot be used afterward. Cover sign-out, session revocation and password-reset revocation. These checks are required for polling and WebSocket. Use no packet replay. [Socket.IO v4 middleware](https://socket.io/docs/v4/middlewares/) · [Origin handling](https://socket.io/docs/v4/handling-cors/) · [Delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
- Send an invalidation with project scope and affected domain only, without task content, actor data or counts. Routes and mutations continue to work over REST if delivery fails. Subscribe again and invalidate after reconnect acknowledgement to cover the gap between initial fetch and subscription. Invalidate board, detail and Overview through scoped query keys. On explicit access loss, cancel requests, discard affected cached data and revalidate the workspace gate. Disconnect and clear scope on sign-out or project change. Retry connectivity without a full-page reload.
- Reuse the current task layout, forms, note cards, drag overlay and pointer/touch/keyboard affordances. Wire both live routes so direct links reload and share correctly. Keep preview sources and local preview mutations gated to development. Use TanStack Query for live state and apply a scoped optimistic drag overlay while one reorder per project is pending. On failure remove that overlay, preserve unrelated state and refetch. Background refresh must not overwrite an edit draft or blank the board. Use the existing explicit status control and enable keyboard ordering. Show empty, access-loss, retry, submitting and conflict states in the existing Looseleaf components. Keep preview-only linked resources and chat excerpts out of live task data.

## Dependencies and cost

Add matching, pinned Socket.IO v4 server and client packages, using the workspace's dependency policy and verifying the release before pinning. Reuse existing React Query, dnd-kit Core, Vitest, Supertest and browser tooling. The existing Neon development database receives only the reviewed migration after isolated verification. Planned external spend is ₹0.

## Implementation steps

- [x] 1. Add shared contracts and the Drizzle schema in `packages/contracts` and `apps/api/src/db/schema`. Generate and review an additive migration. Verify clean install, Plan 12 upgrade, row preservation, provisioning for existing and new projects, replay and regeneration on disposable PostgreSQL.
- [x] 2. Add task services and REST routes under `apps/api/src/tasks`. Reuse project authorization and integrate member departure. Verify CRUD, labels, comments, actor attribution, idempotency, rollback and concurrency with real sessions and isolated PostgreSQL.
- [x] 3. Add the project realtime transport, HTTP server integration and Vite proxy. Verify two authorized clients, wrong origins, failed commits, subscription races, voluntary leave, removed memberships and revoked sessions.
- [x] 4. Connect live Tasks/detail and Overview. Preserve previews, query scope and board interactions. Verify refresh and cross-session order, stale conflict and rollback in a browser.
- [x] 5. Run final checks and two-context browser verification. Apply the reviewed migration to Neon development only after the disposable checks and verify metadata and preservation of existing records there. Update architecture, roadmap and plan records. Keep manual acceptance separate from implementation verification and wait for it before any GitHub push.

## Acceptance and verification

- Two authenticated browser contexts in the same project must converge without refresh for create, edit, status, order, assignment, labels, comments and deletion. Disconnect one, make changes, reconnect and verify Tasks, direct links and Overview catch up. Verify durable order within and between columns after refresh and a new session, including filtered boards, invalid drops, keyboard and touch.
- With isolated accounts and PostgreSQL, exercise anonymous and foreign project access, cross-project labels and task IDs, assignment to a nonmember, departure racing assignment, rejoin, comment attribution after leave, and live socket denial after leave, membership loss, session expiry and revocation. Test denial during a concurrent publish and after reconnect. Confirm writes and activity roll back together and failed writes send no success notification.
- Verify exactly one default board per project and five ordered columns after migration and project creation, including retry. Verify completion is derived from the column flag and foreign project or board column references are rejected. Verify soft-deleted rows and their comments remain in PostgreSQL and stay absent from every active read and ordinary mutation.
- Race edits, moves, deletion and repeated submissions. Verify stale clients cannot silently overwrite newer edits or apply a move against obsolete ordering. Check preserved drafts and optimistic rollback without reverting unrelated committed changes.
- At 1440px and 390px compare the live board and detail with the design references and preview. Verify loading, empty, filter, error and submitting states, focus, keyboard interaction, reduced motion and layout. Reuse running development processes when suitable and stop temporary processes.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`, `pnpm test:auth`, `pnpm test:projects` and focused task/realtime integration cases using existing tools. Record actual outcomes and any baseline failures. Keep disposable test accounts off Neon and confirm the production build excludes fixtures.

## Risks and open questions

The approved MVP scope is recorded above. The board and column schema amendment is approved. The single-instance revocation behavior must be demonstrated for actual Better Auth and membership changes. If the supported revocation paths cannot be fenced with the existing APIs, surface the gap before treating realtime as verified. Application messages already handed to a live transport cannot be recalled.

## Result (close-out)

Implementation and verification complete. The user manually verified and
accepted Plan 13 on 2026-12-18 and authorized the GitHub push.

- Added project-scoped Tasks contracts, Drizzle tables, an HTTP task service and
  a shared Socket.IO transport. Connected the existing live board, list and
  detail, and added live task totals and links to the project Overview.
- **Pass** Migration `0002_condemned_starjammers.sql` was reviewed and applied on
  a clean PostgreSQL 18.7 database and on a Plan 12 database with preexisting
  account, project and membership rows. Upgrade preserved those rows and seeded
  the ordered columns with Done as the only complete column. Replay was clean
  and generation showed no schema drift. New-project provisioning and
  creation retries passed in the integration suite.
- **Pass** Applied the migration to Neon development after disposable
  verification. Verified migration metadata and one default board with five
  ordered columns in each of the two existing projects. Authentication,
  project and membership counts and identity checksums matched before and
  after. No test accounts were created on Neon.
- **Pass** Two task integration cases, five project cases and 16 auth cases on
  disposable PostgreSQL. The task cases cover scoped REST access, idempotent
  writes, cross-board foreign-key rejection, concurrent edits and moves,
  assignment versus departure, completion counts, attributed comments, and
  retention with soft deletion. Socket checks covered authorized WebSocket and
  polling delivery, denied origins and outsiders, failed writes, voluntary
  leave, removed membership, expiry, sign-out, revocation of other sessions,
  password-reset revocation and rejected reconnect with a revoked cookie.
- **Pass** Two authenticated Chromium contexts at 1440px and 390px. Verified
  task creation, assignment, label display, editing, comments, checklist,
  combined filters and task-key search. Verified pointer, keyboard and
  emulated touch ordering, persistence, optimistic rollback, stale draft
  recovery, reconnect refetch, Overview counts, direct links and confirmation
  before deletion. Compared screenshots with the Looseleaf references and
  removed preview-only copy and the empty linked-resources panel from live
  details. Verified task fixtures are absent from the production JavaScript.
- **Pass** Lint, typecheck, build, changed-file formatting and diff whitespace.
  **Fail** Repository-wide formatting reports 88 unchanged files. Vite emits
  a chunk-size warning while completing the production build.
- Physical touch hardware and a deployed reverse proxy were outside these
  checks. Realtime subscriber coordination is single-instance. External spend
  was ₹0.

## What we learned

Default provisioning needs both the additive migration and the project-create
transaction. Board ordering and task field revisions serve different purposes.
A current subscription check protects quiet sockets, while delivery-time
authorization and coordination with revocation protect in-flight invalidations.
