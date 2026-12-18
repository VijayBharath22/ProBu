# 12 · Projects, membership and project authorization

Status: done

**Request**

Build the ProBu project management, membership and project-level authorization foundation.

Read AGENTS.md, docs/product/requirements.md, docs/product/roadmap.md, docs/architecture/tech-stack.md, completed implementation plans and the existing authentication, database, onboarding and workspace implementations.

The application now has working Better Auth authentication and PostgreSQL connectivity through Drizzle. Replace the fictional project foundation with real authenticated project management while preserving the existing visual identity.

**Project management**

- Implement real project creation using the existing onboarding interface.
- Support project name, description, icon and color where appropriate.
- Persist projects in PostgreSQL.
- Create the initial human membership atomically with project creation.
- Redirect users into the real project workspace after creation.
- Implement project listing, project information updates and switching.
- Allow users to create and join additional projects from within the application.
- Persist the last accessed project across sessions.

**Membership and invitations**

- Implement secure, shareable project invitation links or codes.
- Support creating, copying, accepting, expiring and revoking invitations.
- Preserve invitation intent through authentication when a signed-out user opens an invitation link.
- Prevent duplicate memberships, including concurrent joins.
- Implement a real Members page using authenticated user information.
- Allow members to leave projects.
- Define safe behavior when the final human member attempts to leave a project.

Respect ProBu's equal-human-membership principle. Do not introduce owner, administrator or member role hierarchies. Creation and invitation attribution must not imply elevated permissions.

**Authorization**

Establish a reusable server-side project membership authorization boundary for future modules.

Every project-scoped API operation must validate the authenticated session, input and applicable project membership. A nonmember must not be able to access project information by modifying URLs or request identifiers.

Preserve the architectural separation between human and future AI agent identities. Do not implement agent authentication or MCP yet.

**Database and backend**

Design the necessary PostgreSQL tables, relationships, foreign keys, uniqueness constraints and indexes using Drizzle.

Use our approved modular layered backend architecture, REST API conventions, shared Zod contracts, centralized error handling and existing authentication infrastructure.

Generate a reviewed migration. Test it against disposable PostgreSQL before applying it to the Neon development database. Preserve all existing authentication data.

Use transactions where required, particularly for project creation and invitation acceptance.

**Frontend integration**

Introduce TanStack Query and Axios according to our approved stack where needed.

Connect the existing onboarding UI, workspace shell, project switcher, Members page and relevant project settings to real backend data.

Keep the current Looseleaf design system, semantic CSS tokens and paper-inspired visual identity. Do not redesign existing pages unnecessarily.

Implement meaningful loading, empty, error and submitting states.

Opening the application should route:

- Unauthenticated users to sign-in.
- Authenticated users without projects to onboarding.
- Authenticated users with projects to their last accessible project or a sensible default.
- Users attempting to access unauthorized or nonexistent projects to a safe recovery view.

Keep the fictional workspace previews available through their existing development-only routes. Do not display fictional tasks, chats, members or project activity inside real projects. Use honest empty or unavailable states for modules that are not yet connected.

Leave archive import visibly unavailable until the export/import feature is implemented.

**Scope restrictions**

Do not implement persistent tasks, chat, documents, canvas, vault, Socket.IO, AI, MCP, file storage or archive processing in this task.

Defer irreversible project deletion unless explicitly approved in the plan.

Avoid unnecessary dependencies, abstractions and engineering overhead.

**Workflow**

Prepare a concise implementation plan using prompts/TEMPLATE.md and index it.

Include the proposed database schema, API endpoints, permission rules, invitation lifecycle and navigation flow. Ask me about any meaningful unresolved product decisions, especially invitation expiry, invitation reuse and final-member behavior.

Stop for my approval before implementation.

After approval, implement the feature incrementally and verify the real workflow using two separate authenticated accounts.

Verify project creation, invitation acceptance, duplicate joins, project switching, membership isolation, refresh persistence, unauthorized API requests and responsive layout.

Keep testing focused on important behavior and security boundaries. Do not introduce additional testing infrastructure unnecessarily.

Run our existing development checks, update the implementation plan, index and relevant architecture documentation, and report using our established reporting format.

## Goal and scope

Deliver the projects and membership foundation for the roadmap’s first usable collaboration slice. Signed-in humans can create, join, switch, edit project details and leave. Project services establish a reusable membership boundary. Persistent tasks, chat, documents, canvas, vault, storage, archives, realtime, AI and MCP stay deferred. Project deletion, removing other members and account deletion require separate policies. Keep all existing development preview routes.

## Context and decisions

- Follow [product requirements](../docs/product/requirements.md#42-projects-and-membership-core), [roadmap](../docs/product/roadmap.md), [technology specification](../docs/architecture/tech-stack.md) and the existing [onboarding references](../docs/design/onboarding/). Plans 01–08 established the workspace and previews. [Plan 09](09-database-foundation.md), [Plan 10](10-real-authentication-and-navigation.md) and [Plan 11](11-explicit-account-linking.md) established PostgreSQL, Better Auth navigation and account settings.
- `apps/api/src/app.ts` owns session handling, API cache policy and the terminal error handler. The database schema is exported from `apps/api/src/db/schema/index.ts`. The React Router auth boundary lives in `apps/web/src/features/auth/routes.tsx`. The workspace path helper currently targets the development preview. Reuse the layout, sidebar, tokens and onboarding controls with live route and data adapters.
- Existing pins include Better Auth 1.7.30, Drizzle ORM 0.45.4, Drizzle Kit 0.31.11, Express 5.3.0, pg 8.23.1, Zod 4.6.7, React 19.3.1 and React Router 8.5.4. Verify installed APIs and matching documentation during implementation. The planning references cover [Better Auth sessions](https://better-auth.com/docs/concepts/session-management), [Drizzle transactions](https://orm.drizzle.team/docs/transactions), [Drizzle Kit generation](https://orm.drizzle.team/docs/drizzle-kit-generate) and [PostgreSQL 18 row locking](https://www.postgresql.org/docs/18/explicit-locking.html).
- Approved invitation policy. A link expires after **7 days** and can admit multiple signed-in humans who explicitly confirm. Any current member may issue or revoke a link. Links remain active if their creator leaves, subject to expiry and revocation.
- Approved leave policy. Block the final human member from leaving and explain that another human must join first. Leaving takes effect immediately and requires a fresh invitation to rejoin. Creator attribution confers the same permissions as every other human membership.

## Design

### Data and transactions

| Table | Proposed columns and constraints |
| --- | --- |
| `projects` | UUID primary key, name, description, allowlisted icon and color keys, creation/update timestamps, creator and last editor referencing the Better Auth user ID, integer metadata version and a unique pair of creator ID and client creation key for safe retries. Names need only be unique by project ID. |
| `project_memberships` | Composite primary key on project ID and human user ID, join timestamp and optional invitation ID. Index human user ID and project ID for listing. Use restrictive user foreign keys so an unsupported account deletion cannot silently bypass the leave rule. Scope the optional invitation reference to the same project. |
| `project_invitations` | UUID primary key, project ID, unique SHA-256 digest, creator and creation time, expiry, optional revoking human and timestamp. Index project ID and creation time, enforce paired revocation actor/time fields and expiry after creation. Index the project ID and invitation ID pair for the scoped membership reference. |
| `human_project_preferences` | One row per human. A composite foreign key from project ID and user ID to the active membership makes a stale preference impossible. Cascading removal of the preference row on leave allows deterministic fallback. |
| `project_lifecycle_events` | UUID primary key, project ID, real human actor ID, allowlisted event type and timestamp, optional same-project invitation ID and an index on project ID and time. Capture creation, metadata changes, invitation creation/revocation, join and leave in their mutation transactions. The activity feed remains deferred. |

Use bounded shared Zod contracts for project IDs, names (1–80 trimmed characters), descriptions (up to 500 characters), approved icon/color keys, inputs and public responses. Defensively constrain core lengths, versions and state consistency in SQL. Project creation inserts the project, creator membership, preference and lifecycle record in one transaction. A repeated creation key with the same payload returns the existing authorized project. Define the retry comparison using immutable creation input or its normalized fingerprint so a later rename does not break deduplication. Reuse with different input returns a conflict.

Serialize mutations of an existing project on its project row in a short transaction, then recheck membership or invitation eligibility before writing. Use the same lock order for join, leave, invite issuance/revocation, metadata and preference writes. Check the expected metadata version before applying edits. Invitation acceptance checks expiry and revocation under the project lock, inserts at most one membership per human, updates the preference and commits one lifecycle event per new join. The link remains reusable. Concurrent leaves preserve one member. A competing accept and revoke follow the committed order. Read queries scope projections directly by membership in the same statement. No network calls run inside these transactions.

### REST and authorization

| Endpoint | Access and behavior |
| --- | --- |
| `GET /api/projects` | Authenticated human. Return only their projects and an accessible last project ID, if set. |
| `POST /api/projects` | Authenticated human. Create from allowlisted metadata and a creation key. Return the project after commit. |
| `GET /api/projects/:projectId` | Current human member. Return project details and metadata version. |
| `PATCH /api/projects/:projectId` | Current human member. Update metadata with the expected version. |
| `PUT /api/projects/:projectId/last-accessed` | Current human member. Persist this project as their preference. Navigation confirmed on a warm cache still requires the server check. |
| `GET /api/projects/:projectId/members` | Current human member. Return current members’ stable IDs, display names, safe avatar URLs and join dates. Keep email and provider metadata private. |
| `DELETE /api/projects/:projectId/members/me` | Current human member. Leave after confirmation. Return a conflict if final member. |
| `GET /api/projects/:projectId/invitations` | Current human member. Return invitation IDs, status, timestamps and display attribution. |
| `POST /api/projects/:projectId/invitations` | Current human member. Issue a link and return its code once. |
| `DELETE /api/projects/:projectId/invitations/:invitationId` | Current human member. Revoke a link, idempotently if already revoked. Scope the invitation ID to the project. |
| `POST /api/project-invitations/accept` | Authenticated human with a valid code, the explicit entry point for a nonmember. Resolve by digest and return the project only after authorizing existing or newly created membership. |

Resolve a database-backed Better Auth session for each request and derive a human actor from its verified user ID. Reuse the session lookup at the HTTP boundary, and enforce membership inside the project application services. Keep the actor explicitly human so future agent identities get a separate authorization path. Add a focused project router with bounded JSON parsing, same-origin mutation checks, inherited no-store responses and centralized application errors. Require JSON for body-bearing mutations and use the configured public origin for browser write checks. Return 401 for missing or invalid sessions, 503 when session or database checks fail, and the same 404 for nonmembership and missing project identifiers. Scope nested lookups by project ID and avoid private metadata in error messages. Invitation failures for unknown, expired or revoked codes return one generic response. Add separate issuance and redemption rate limits using the existing middleware.

### Invitation lifecycle and navigation

- Generate 32 random bytes and encode as URL-safe text. Share a same-origin `/join#token=…` link and support pasting that link or its bare code. Store only the digest server-side. Show the copyable link in the issuance view with a manual copy fallback. Reopen an issuance by creating a new link. Omit codes, links and digests from list responses, logs, telemetry, activity and query caches.
- Capture the validated fragment before redirecting to sign-in and immediately replace the browser URL. Hold pending intent in that browser tab’s session storage so reload and OAuth round trips can resume. Preserve the existing allowlisted auth callbacks. After signup and email verification, resume sign-in in the original tab, with the link available to reopen if the tab was closed. Render a signed-in join confirmation so an opened link never joins automatically. Clear intent on success, cancellation, explicit sign-out or terminal token failure. Retain intent for retryable errors. Provide a paste-code recovery path if browser storage is unavailable.
- An existing member who submits an active link succeeds without adding a membership or join event. Different humans can join with the same active link. A departed human needs a different active invitation if they previously joined using this one. Use historical join events to enforce that rule. Evaluate expiry against database time after acquiring the project lock.
- On initial load, guests go to sign-in. Signed-in humans with pending invite intent go to confirmation. Otherwise select an accessible saved project, fall back to the oldest membership using the project ID as a tie-breaker, or show onboarding when there are no projects. Route a successful create or join to its live Overview. From the switcher provide a separate create/join entry to the onboarding controls. Preserve the existing OAuth callback to `/onboarding` and dispatch from there. Deep links check project membership before rendering the shell. Unknown and inaccessible projects share one recovery view with a link to the user’s available projects or onboarding.
- Use the existing Looseleaf paper surfaces, project switcher, mobile drawer and tokens. Show real metadata on Overview, live names and invitation controls on Members, and shared metadata editing and confirmed leave on Settings. Link the workspace profile entry to existing Account Settings. Give deferred destinations clear unavailable states and keep archive import visibly disabled. Replace live onboarding copy that promises modules already exist. Preserve that copy and behavior where relevant to the previews.
- Use an app-local TanStack Query client for live project state and a same-origin Axios REST instance. Key queries by human and project, gate the shell on current authorization, cancel and evict affected state on scope loss or account change, never reuse another project’s placeholder data, and refetch on focus/reconnect. Coordinate preference writes per tab so rapid switching settles on the final selection. Show loading, empty, failure, retry and submitting states and handle 401/404 without leaving protected content visible.

## Dependencies and cost

The web workspace pins `@tanstack/react-query@5.108.0` and `axios@1.22.0` with the existing root lockfile and package release policy. Reuse Vitest, Supertest, the existing PostgreSQL and migration workflow, and available Chromium tooling. No new service or paid spend is planned. [TanStack Query keys](https://tanstack.com/query/v5/docs/framework/react/guides/query-keys) · [Axios instances](https://axios-http.com/docs/instance)

## Implementation steps

- [x] 1. Resolve the product policies, mark the plan and index approved, then add shared contracts and Drizzle schema. Generate and review the additive migration. Compare a clean database and an auth-only database upgraded with seeded accounts. Repeat migration and check for schema drift.
- [x] 2. Add the human session boundary and project services/router under `apps/api/src/`. Verify all REST reads and writes through real sessions, including membership, concurrency, revocation, version conflicts and transactional rollback against disposable PostgreSQL.
- [x] 3. Add the live Axios and TanStack Query integration, route resolver, onboarding create/join and workspace switcher. Verify session restoration, same-tab invite intent through authentication, project switching, recovery and fixture isolation.
- [x] 4. Wire Overview, Members and Settings and verify responsive workflows with two separate authenticated browser contexts on isolated data. Fix meaningful visual and keyboard access issues.
- [x] 5. After disposable verification, apply the reviewed migration to the configured Neon development database through the direct connection and confirm the migration and auth preservation with read-only checks. Run final checks, clean up temporary services, and update the plan, index, architecture documentation and relevant roadmap evidence.

## Acceptance and verification

- When two humans sign in independently, the first can create and share a project and the second can accept, view the roster, edit shared metadata and issue or revoke an invitation with the same authority. Before joining and after leaving, the second cannot list, open or mutate that project.
- Exercise unauthenticated requests, revoked sessions, wrong project and invitation IDs, same-origin checks, invalid payloads, unknown/expired/revoked codes, same-account duplicate joins, concurrent acceptance by different accounts using the same link, acceptance racing revocation, simultaneous leaves, stale metadata version, failed creation rollback and invitation secrecy. Use focused Vitest and Supertest cases against isolated PostgreSQL and the existing auth-test patterns. Keep test accounts off Neon.
- Exercise create, copy, signed-out link opening, authentication, confirmation, refresh, sign-out/sign-in restoration, switching, additional create/join, leave recovery and browser Back/Forward. Use separate Chromium contexts and capture desktop at 1440 px and mobile at 390 px. Check focus, keyboard navigation, reduced motion, empty/loading/error states and stale data cleanup. Check development previews and confirm production excludes fixture modules.
- Run the focused project suite, `pnpm test:auth`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm format:check` and `git diff --check`. Identify pre-existing formatting failures if present. Verify liveness, readiness, migration replay and Neon preservation. Stop only temporary processes started for this task and verify their ports are free.

## Risks and open questions

The approved policies above resolve the product questions. A browser tab closed during sign-in requires reopening the invitation link. Deployment and deletion remain outside this plan.

## Result (close-out)

Implemented on 2026-12-18. The user manually verified and accepted Plan 12 on 2026-12-18.

- Added the five-table Drizzle migration, shared contracts, live REST services and project membership authorization. Connected onboarding, Overview, Members, Settings, project switching and last-project restoration. Reusable invitations record each join in the membership and lifecycle tables. Development previews still run under `/dev`.
- **Pass** Migration `0001_white_james_howlett.sql` was reviewed before application. It passed a clean install and an upgrade from the auth-only migration on disposable PostgreSQL 18.7. The preexisting verified fixture survived, migration replay was clean, and regeneration found no schema drift.
- **Pass** The Neon development migration was applied after disposable SQL and API checks. The pooled and direct endpoints returned the same applied migration hash and all five project tables. Counts and fingerprints of authentication row identities matched the preflight for users, accounts, sessions and verifications. No test accounts or projects were created in Neon.
- **Pass** Five project Vitest/Supertest cases and 16 auth regression cases passed against disposable PostgreSQL. Covered anonymous and revoked sessions, nonmember and cross-project denial, creation retry and rollback, invitation digest storage and response privacy, expiry, reuse, join deduplication, concurrent join/revoke and leave operations, rate limiting, and stale metadata versions.
- **Pass** Two separate Chromium contexts with real email/password sessions and Mailpit exercised the live workflow at 1440 px and 390 px. Verified signed-out invitation restoration through registration and sign-in, explicit confirmation, copy, repeated join, editing, switching, refresh, browser Back/Forward, sign-in restoration, unauthorized recovery, leave, final-member protection and revocation. Checked keyboard confirmation, reduced motion, overflow, and API loading/error/retry. Reviewed screenshots and corrected the narrow-screen Settings scroll behavior. The production build routed guests to sign-in, rejected all three development preview entries and excluded workspace fixture markers. The new invitation handoff was verified with email/password. A fresh external OAuth consent round trip was outside this check.
- **Pass** Lint, typecheck, build, changed-file formatting, `git diff --check`, liveness and readiness. Root `pnpm format:check` still reports the same 88 preexisting files as a clean HEAD copy. Vite reports a route chunk larger than 500 kB.
- Stopped the temporary API, Vite, browser proxy, PostgreSQL and Mailpit processes and verified their ports were free. Chromium contexts were closed. External spend was zero.
- Follow-up added a visible Log out button to the live workspace header. Chromium at 1440 px and 390 px verified keyboard activation, retry after a failed request, session revocation and protected-route redirects.

## What we learned

A shared project-row lock kept invitation revocation, concurrent joins and final-member enforcement within the same ordering. The active membership foreign key allowed preference cleanup to happen automatically when someone left. Browser checks caught a narrow-screen nested scroll issue that the API suite could not see.
