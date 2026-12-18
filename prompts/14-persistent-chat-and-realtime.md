# 14 · Persistent Chat and conversation realtime

Status: done

**Request** (verbatim)

Build the ProBu persistent Chat module with secure conversation-level authorization and real-time messaging.

Read AGENTS.md, the approved technology specification, product requirements, living roadmap, data-model.md, completed implementation plans and existing source code.

Study the current refined Chat development preview and the references under docs/design/. Preserve the existing paper-inspired design and interaction refinements. The objective is to connect the existing interface to persistent backend functionality, not redesign Chat.

**Conversation management**

Implement persistent project-scoped AI-enabled channels, human-only channels and private human DMs.

- Support creating and navigating channels.
- Support starting private conversations with current project teammates.
- Prevent duplicate direct conversations between the same two participants within a project.
- Preserve distinct conversation type indicators.
- Implement conversation information, creation details, relevant members and shared links.
- Define sensible default channels for newly created and existing projects.

All current human project members retain equal access to ordinary shared channels. Private DMs must remain accessible only to their participants, subject to current project membership.

Do not introduce administrator or channel-owner hierarchies.

**Messages and interactions**

- Implement persistent sending, editing and deletion of messages.
- Allow humans to edit or delete their own messages, with appropriate confirmation and attribution.
- Preserve the existing inline quoted-reply interaction rather than introducing mandatory side-panel threads.
- Support persistent emoji reactions using our existing refined interaction.
- Support Markdown, code blocks and the existing rich message presentation.
- Preserve stable message identifiers, timestamps and direct message links.
- Implement unread counts, read tracking, search and pagination of message history.
- Handle long messages, rapid submissions, scroll position and connection interruptions.
- Prevent duplicate messages when clients retry submissions.
- Ensure deleted or inaccessible messages cannot leak through quoted previews, links or search results.

Preserve ordinary shared message context for future project intelligence where appropriate, without implementing AI or indexing now.

**Channel information and attachments**

Connect the existing conversation information interface to real conversation metadata, participants and shared links.

Preserve the existing attachment and media interface where available, but keep real uploads and file storage explicitly unavailable until the dedicated storage implementation.

Do not simulate successful uploads or display fictional attachments in real conversations.

**Privacy and authorization**

Reuse the existing authenticated human identity and project membership boundaries.

Introduce reusable conversation-level authorization policies for every read, write, search, reaction, unread count, direct link and real-time subscription.

Human-only conversations and private DMs must be completely excluded from future AI retrieval and agent access, including their content, metadata, participant information, snippets and related links.

Private DMs must not leak through project Overview, shared activity, logs, notifications or project-wide Socket.IO events.

Preserve the architectural separation between human identities and future AI agent identities. Design shared message services so authorized agents can use them later without bypassing conversation policies.

Do not implement AI agents, MCP, embeddings or RAG yet.

**Database and backend**

Design the relational PostgreSQL model using Drizzle and our existing modular backend architecture.

Include appropriate conversation, participant, message, reaction and read-state relationships. Use only necessary tables and constraints.

Use shared Zod contracts, consistent REST endpoints, centralized error handling and established authorization services.

Handle concurrent messages, edits, reactions and read-state updates without corrupting conversation state.

Record meaningful activity with attribution without exposing restricted conversation data.

Generate and review an additive migration. Verify it against disposable PostgreSQL before applying it to Neon development.

Preserve all existing authentication, project, membership and task records.

**Real-time communication**

Reuse the Socket.IO server and client foundation established in Plan 13.

Extend it with conversation-scoped messaging subscriptions and authorization. Do not broadcast private conversation content or identifiers to unauthorized project members.

Provide real-time updates for messages, edits, deletion, reactions and conversation read states.

Implement temporary typing indicators and basic online presence without storing constant updates in PostgreSQL.

Revalidate permissions on subscriptions, reconnection, membership loss and session revocation.

Deliver successful mutation events only after database commits.

Use TanStack Query, existing Axios infrastructure and authoritative server reconciliation. Preserve responsive interaction and optimistic updates where appropriate.

Keep infrastructure suitable for a single backend instance. Do not introduce Redis or additional distributed services.

**Frontend integration**

Connect the existing Chat interface to real data.

Preserve the refined channel navigation, human and AI identity styling, quoted replies, emoji reactions, code rendering, message composer and channel information layout.

Reuse existing responsive behavior, components and semantic design tokens.

Provide meaningful loading, empty, error, unread and disconnected states.

Connect the real project Overview to authorized shared conversation previews where appropriate. Never include private DMs or human-only content in shared project activity.

Preserve existing development-only Chat previews without mixing fixture messages into real conversations.

**Scope restrictions**

Do not implement real file uploads, voice calls, video calls, push notifications, GitHub integration, AI agents, MCP, RAG, documents, canvas or vault functionality.

Avoid unnecessary dependencies, advanced messaging features and unrelated UI redesigns.

**Workflow**

Prepare a concise implementation plan using prompts/TEMPLATE.md and index it.

Include the proposed schema, privacy matrix, REST endpoints, conversation lifecycle, message deletion semantics, read-state approach and conversation-scoped real-time event design.

Ask me about meaningful unresolved product decisions before implementation.

Stop for my approval.

After approval, implement incrementally and verify the actual workflows using separate authenticated browser contexts.

Prioritize verifying private DM isolation, human-only privacy boundaries, real-time delivery, message history pagination, unread counts, reactions, quoted replies, authorization loss and reconnect recovery.

Reuse the existing testing infrastructure and keep verification focused on important behavior and security.

Run our development checks, update the plan, plans index, data-model.md, relevant architecture documentation and living roadmap.

Report using our established reporting format. Do not push to GitHub until my manual acceptance.

## Goal and scope

Deliver the human messaging portion of the roadmap's Chat and resources milestone using the existing Looseleaf Chat interface and the Plan 13 transport. Current teammates can create channels, start private one-to-one DMs, send and manage messages, and find or follow them after reload or reconnect. This covers the human portion of CHAT-01–03 and CHAT-05–07. Store ordinary channel messages in a form suitable for future authorized retrieval.

Keep the preview's secondary threads, pins, notification preferences and sample artifacts in the development preview. Live Chat uses inline quoted replies and real links. Uploads, media storage, calls, push, GitHub integration, AI agents, MCP, embeddings, RAG, documents, canvas and vault are outside this plan.

## Context and decisions

- Baseline reviewed: [requirements](../docs/product/requirements.md#45-chat-and-communication-core), [tech stack](../docs/architecture/tech-stack.md), [data model](../docs/architecture/data-model.md), [roadmap](../docs/product/roadmap.md), and completed plans, particularly [Chat preview](06-chat.md), [Chat refinement](08-chat-refinement.md), [project membership](12-projects-membership-and-authorization.md) and [task persistence and realtime](13-persistent-tasks-and-realtime.md). Compared the running 1440 px preview, its [original design](../docs/design/chat.webp), and the [refined desktop](../docs/design/verification/chat-refinement-desktop.png) and [mobile info](../docs/design/verification/chat-refinement-info-mobile.png) captures.
- Integration points include `app.ts`, the project membership service and its lock, the task service's transaction and routing patterns, `realtime/projects.ts`, the shared workspace socket hook, the live project routes and Overview, and the existing Chat presentation, preview store and fixture source.
- Existing stack includes Node 26 and pnpm 12.29.0, Express 5.3.0, Better Auth 1.7.30, Drizzle ORM 0.45.4 / Kit 0.31.11, Zod 4.6.7, Socket.IO 4.8.3 and TanStack Query 5.108.0. Reuse the Markdown, GFM, emoji picker and Shiki integrations. Reviewed [Drizzle transactions](https://orm.drizzle.team/docs/transactions), [Drizzle constraints](https://orm.drizzle.team/docs/indexes-constraints), [PostgreSQL 18 locking](https://www.postgresql.org/docs/18/explicit-locking.html), [Socket.IO v4 rooms](https://socket.io/docs/v4/rooms/), [delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/) and [TanStack Query v5 infinite queries](https://tanstack.com/query/v5/docs/framework/react/guides/infinite-queries/). Check installed APIs when implementing.
- Approved policy: seed AI-enabled `#general` and human-only `#team-private`. Fix channel visibility at creation and defer conversion, rename, channel deletion and participant administration. Use one private read cursor per user and conversation, with cross-tab sync and no participant-facing read receipts. The other proposed policies are listed under Risks and open questions.

## Design

### Conversation lifecycle and privacy

- Provision the two default channels atomically during project creation and backfill them for existing projects in an additive migration. Give each a stable UUID and seed key with project-scoped uniqueness. Show `#general` at the bare Chat route. Mark seeded creation as a project default in conversation information. All current humans can create channels with an explicitly selected visibility and browse either kind. Normalize and constrain channel names, with unique names across both channel kinds within a project. Creator attribution carries no privileges.
- Start a DM by selecting a different current teammate from the project roster. Canonicalize the participant pair, authorize both under the project lock, and create or return the existing DM. The pair stays fixed. Proposed departure policy hides the DM from both participants while either is outside the project. An eligible rejoin restores the same DM and history. A new project membership starts unread tracking from its join time. Shared history remains readable to current members, including new joiners.
- Resolve every operation from its authenticated actor and project, then enforce conversation policy before projecting data, aggregating counts, or changing state. An inaccessible resource, wrong project ID and unknown UUID have equivalent unavailable responses. Use the existing authentication and project error conventions. Services keep human identity distinct from any future verified agent actor and share an explicit eligibility check for ordinary channels. The only live actor is an authenticated human. Any unsupported actor fails closed.

| Actor or surface | AI-enabled channel | Human-only channel | Private DM |
| --- | --- | --- | --- |
| Current human member | List, read, write, search and subscribe | Same equal human access | Same operations only for a participant while both are current members |
| Outsider, former member or invalid session | Denied | Denied | Denied |
| Future project-scoped agent or built-in AI | Eligible only after independent actor and project authorization | Denied before selecting content or metadata | Denied before selecting content or metadata |
| Shared Overview and project activity | Allowlisted previews and attributed events | Excluded | Excluded |

Apply the same scope to conversation information, participant identities, links, snippets, quote targets, reactions, read cursors, events and presence. Restricted metadata never goes into shared activity, logs, diagnostics, alerts or project-wide broadcasts. Response projections select only needed public profile fields. Return Chat data as private and uncached over HTTP. Keep request bodies, search terms and conversation identifiers out of operational errors and logs. Never resolve a quote, message link or reaction through a global lookup.

### PostgreSQL and consistency

| Relation | Proposed fields and constraints |
| --- | --- |
| `chat_conversations` | UUID, project, kind, channel name and normalized key, optional seed key, creation time, creator for human-created rows, last message sequence. Shared channels have no participant columns. A DM stores two distinct canonical human user IDs and no channel name. A partial unique project/pair index represents its two fixed participants without a separate join table. Shared-channel participants come from current project membership. Keep historical user references independent of membership. |
| `chat_messages` | Stable UUID, conversation, per-conversation sequence, human author, Markdown body, same-conversation quote FK, client submission UUID, version, creation/edit/deletion timestamps and deletion actor. Unique conversation/sequence and conversation/author/submission UUID. Add composite keys for same-conversation references, and check live versus deleted body state and paired deletion fields. |
| `chat_reactions` | Conversation/message FK, reacting user, emoji, update time. One row per message and actor for the preview's add/change/remove behavior. Keep reactions attributable and scope actor display to conversation policy. |
| `chat_read_states` | Project, conversation, user and highest read sequence. Unique conversation/user pair. Composite FKs tie the cursor to a message sequence in that project and conversation and tie the user to current membership, with cascade on departure. Absence means unread starts at the current membership's join time. |
| `chat_shared_activity` | Attributed channel creation and message edit/deletion for AI-enabled channels only, with scoped foreign keys, timestamp and allowlisted event kind. Send attribution lives on the message. Activity rows carry no bodies, prior versions, snippets or URLs. Restricted conversation creation, send, latest edit and deletion attribution stays on the scoped source rows. |

- Reuse the project lock order for writes and check current membership again inside the transaction. The send transaction advances the conversation sequence and inserts the message together, so cursor order matches commit order in that conversation. Use bounded keyset pages (default 40, maximum 100), bound query and body sizes, and use one authorized snapshot for compound reads. Apply B-tree indexes for conversation history, visible authored rows and scoped lookups. Start with bounded PostgreSQL keyword search on live authorized messages using parameterized matching. Review query plans with representative disposable data before adding indexes. Search no separate copied corpus.
- The client creates a submission UUID once per send and reuses it after an ambiguous failure. The first committed request owns that key. Repeating it returns the same minimal receipt even after edit or deletion. A changed draft receives a new key only on a deliberate new send. Check authorization before recognizing duplicates. Never bump sequence, create an activity entry or publish a new event for a replay.
- Only an author may edit or delete their own message. Edit and confirmed delete use expected versions. Stale versions show a conflict and preserve pending edits. Use explicit reaction set/remove operations. Serialize them with edits and deletion using the same lock order. Send one reaction change at a time per message and reconcile on uncertainty before issuing a newer change. Read updates validate the observed sequence and advance with a monotonic upsert. Any activity for a mutation commits in the same transaction. Publish only after commit.
- Proposed deletion keeps a minimal timeline tombstone with ID, order, attribution and timestamps, immediately clears body, quote origin and reactions, and retains no application-accessible body revisions. Quotes referencing it show a generic unavailable label without excerpt, author or jump link. Direct links to it return unavailable. Search, shared links, previews and unread counts exclude it. Resolve live quotes at read time from their source in the same conversation, including when the source is outside the loaded page. Edits to a source refresh the quote. Verify isolation for a quote made just before a deletion. A body copied manually into a distinct message stays that author's content.

### API and interaction

All paths below are relative to `/api/projects/:projectId/chat`. Use shared Zod contracts, the existing Axios client and central error handling. Apply existing same-origin mutation guards plus scoped rate and input bounds. Use explicit request and response projections. Bound messages to 16,000 characters and reject blank bodies. Keep search terms in the request body.

| Method and route | Behavior |
| --- | --- |
| GET `/conversations` | Authorized summaries, unread counts and default. Reuse the project's member list for the DM picker. |
| POST `/channels`, POST `/direct` | Create a channel or start/reuse a DM. |
| GET `/conversations/:id` | Kind, creation details and relevant members. |
| GET `/conversations/:id/messages` | Latest or older/newer cursor page, or a window around an authorized message ID for jumps and direct links. |
| GET `/conversations/:id/shared-links` | Bounded cursor over live source messages with validated HTTP(S) links and source IDs. No URL fetches, previews from third parties or attachment inference. |
| POST `/search` | Paginated project Chat search over eligible live messages. An optional conversation filter must also pass policy. Return bounded snippets and stable message links. |
| POST `/conversations/:id/messages` | Send body and optional same-conversation quote with submission UUID. |
| PATCH, DELETE `/conversations/:id/messages/:messageId` | Author-only edit or confirmed deletion with expected version. |
| PUT, DELETE `/conversations/:id/messages/:messageId/reaction` | Set or remove own Unicode reaction. |
| PUT `/conversations/:id/read-state` | Advance own read cursor to an observed sequence. |
| GET `/overview` | Small set of recent live AI-enabled message previews with channel labels and stable links. Project policy and a shared-only query run before content selection. Strip Markdown markup where needed and omit quote and nested link previews. |

Count nondeleted messages from other authors after the caller's read cursor and membership baseline. Opening an older deep link, background tab, or scrolled-up history does not mark unseen messages as read. Advance when the visible active timeline shows the latest messages. Opening the latest timeline may mark earlier history through that visible boundary as read. Show stable timestamps, message IDs and links such as `/projects/:projectId/chat/:id/messages/:messageId`. Preserve scroll anchor on prepend and incoming events. Keep a new-message affordance when away from the bottom. Retain drafts by conversation within the live session, allow rapid independent sends, and show pending/retry state per send. Retain drafts through routine reconciliation. Drop unauthorized scoped caches, drafts and pending sends on confirmed loss and account changes.

Reuse the refined navigation groups, typography, paper treatments, avatars, editor, message formatting, Shiki rendering, emoji picker, quote bar and Details/Shared content panel with the existing responsive behavior. Keep a visible disabled upload affordance and real empty media states. Derive links from authorized current bodies. Treat Markdown and URLs as untrusted. Use the existing safe rendering mode with raw HTML and remote embeds disabled. ProBu message links pass through the normal authorized destination. Omit embedded ProBu Chat URLs from derived link lists and Overview excerpts, and leave cross-conversation unfurling out of scope. Live sources use TanStack Query with per-user/project/conversation keys. Keep the preview's development-only fixture entry separate.

### Socket.IO

- Extend the existing same-origin `/api/realtime` connection and revocation fence. A validated `chat:subscribe` replaces the active conversation and acknowledges only after checking the current session, membership and conversation policy. On switch, unsubscribe and ignore stale acknowledgements. Use per-conversation rooms internally. Recheck authorization for each delivery, and evict on membership loss, session expiry/revocation, disconnect or project switch. Reuse bounded quiet-connection rechecks. Race tests cover in-flight checks and application revocation. No packet replay.
- Send post-commit `chat:changed` invalidations for sends, edits, deletions and reactions to the authorized conversation room. Send read-state invalidation only to the owning human's eligible sessions. To refresh sidebar counts or discover a newly created conversation without joining every room, send a generic `chat:list-changed` hint to eligible Chat sockets individually after checking access to the affected conversation. No conversation identifiers, preview content or private activity reach the project room. Overview uses a project-wide invalidation only for AI-enabled source changes and no message or channel identifiers in that event.
- Typing and participant presence are conversation-scoped, session-authorized and rate-bound. Show who is connected in the current conversation, deduplicate tabs, and clear on room switch, timeout, loss or disconnect. Keep this state in memory for one backend instance. Never include message text in a typing event. Recheck senders as well as recipients and expire typing when heartbeats stop.
- On reconnect, resubscribe, reconcile conversation list, read state, loaded history, details, search and Overview through REST. Cancel stale in-flight responses on scope change and remove data after an access-loss signal or authoritative denial. Reconcile optimistic data by ID and version. Use bounded refetch fallback for a failed subscription or socket connection. Keep bodies, quotes and reaction details in REST rather than duplicating them in mutation events.

## Dependencies and cost

Reuse the installed dependencies and the existing Vitest/Supertest/disposable PostgreSQL setup. No Redis, new dependency, billable API or service. This plan proposes an additive Neon development migration after disposable verification. Test accounts and test fixtures stay off Neon.

## Implementation steps

- [x] 1. Add Chat contracts and schema in `packages/contracts` and `apps/api/src/db/schema`. Apply project provisioning in the existing project creation transaction. Generate and review migration SQL, journal and snapshot. Test clean and Plan 13 upgrade on disposable PostgreSQL with representative preexisting rows. Check backfill, preserved records, replay and migration drift.
- [x] 2. Add scoped services, policy and REST routes in `apps/api/src/chat`; wire them into `app.ts`. Add focused Chat integration tests for scope, retries, creation and message concurrency, read tracking, search, pagination and deletion semantics.
- [x] 3. Extend the Plan 13 realtime transport and web socket hook. Verify acknowledgements, scoped invalidations, cross-tab read state, presence, typing, loss/revocation and reconnect with separate users over polling and WebSocket.
- [x] 4. Wire live routes and data into `features/chat` and Overview. Preserve preview-only functionality. Walk the live workflows in distinct authenticated browser contexts and compare desktop/mobile captures with the current preview.
- [x] 5. Run the regression and development checks. Update the data model, realtime architecture notes and living roadmap from verified results. After disposable checks pass, apply and verify the additive migration on the approved Neon development target and check existing application records. Record evidence and deviations in this plan and the index. Hold the GitHub push until manual acceptance.

## Acceptance and verification

- Use Alice and Bob as teammates, Cara as a third member and an outsider from another project. Exercise both shared channel kinds, duplicate DM starts in both directions, rapid and retried sends, concurrent edits/deletion/reactions/read updates, rollback, quote deletion, direct links to unloaded and deleted messages, hostile text/URLs, search and pagination under concurrent appends. Verify outsider and wrong-project denials and that Cara receives no DM metadata, list hint, presence or unread count for Alice/Bob's DM. Exercise the policy with nonhuman actors and check Overview, activity, socket payloads and logs for restricted data.
- Exercise current membership loss, rejoin, quiet expiry, sign-out, revocation and password-reset revocation. Verify failed and duplicate writes produce no success events, and reconnect restores missed changes from REST. Confirm unread counts and private cross-tab synchronization, including scrolled history and background tabs. Verify missed edits/deletion and reaction changes are reconciled.
- Use distinct authenticated Chromium contexts at 1440 px and 390 px for the navigation, send/edit/confirm delete, quote and jump, reactions, long content, search/history, links and information panel, offline/reconnect and authorization loss. Check keyboard and focus, contrast, reduced motion, no overflow, no fixture artifacts or fake uploads, and loading/empty/error/disconnected states. Confirm the production build gates off preview data.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, changed-file formatting, `git diff --check`, the focused Chat suite and relevant existing `pnpm test:auth`, `pnpm test:projects`, and `pnpm test:tasks` against disposable PostgreSQL. Compare any repository-wide formatting failures with the baseline. Track and stop only temporary processes started for verification.

## Risks and open questions

The user approved Plan 14, including both seed channels, equal member creation and fixed visibility. Visibility conversion, renaming, deletion and participant administration are deferred.

A DM is hidden from both participants while either is outside the project. A valid rejoin restores the same conversation and history. Message deletion clears the body and leaves an attributed tombstone. There is no application restoration, body revision history or public read receipt. Private read state persists across tabs and sessions. The unread baseline is the current membership join time. One emoji reaction per user per message is approved.

Coalesce socket invalidations during bursts, preserve the inline quote and current design, and confirm the actual development database before applying the verified migration. GitHub push awaits manual acceptance.

## Result (close-out)

Implemented the five Chat relations and project provisioning, scoped REST and Socket.IO policies, live Chat and Overview, and focused Chat regression tests. The development preview remains available with its local fixtures. Manual acceptance is pending and GitHub was not updated.

- **Pass** Reviewed SQL migration `0003_jazzy_aaron_stack.sql` and its Drizzle metadata. Disposable PostgreSQL accepted a clean install and a Plan 13 upgrade. Verified both backfilled channels, existing auth/project/member/task fingerprints, idempotent replay and no schema drift.
- **Pass** Confirmed the documented ProBu-dev target in Singapore with matching pooled/direct endpoint identity and the three existing migration hashes before applying. Both connections reported all four expected hashes afterward. Verified seeded channels for every existing project and matching fingerprints for existing auth, project, membership and task rows. No test data was written to Neon.
- **Pass** 25 Vitest/Supertest tests across Chat, Tasks, Projects and Auth on disposable PostgreSQL. Chat covers equal human channel access, distinct project and DM scope, concurrent duplicate DM starts and message retries, version conflicts, reaction replacement, monotonic unread state, deleted body and quote redaction, deletion search/link exclusion, channel-name uniqueness and rejoin.
- **Pass** Focused Socket.IO polling and WebSocket probes exercised denied subscriptions, scoped post-commit and coalesced events, typing and presence, private cross-session read state, missed-event reconciliation, membership loss, sign-out, revocation of other sessions, password-reset revocation and quiet session expiry.
- **Pass** Separate authenticated Chromium contexts at 1440 px and 390 px exercised channel creation, real links, quoted replies, author edit/delete, reactions, private DM delivery and third-member isolation, Overview filtering, offline recovery, departure and rejoin. Additional browser checks covered pagination and scroll anchors, search and older direct links, cross-tab unread counts, keyboard focus, reduced-motion viewport checks, mobile loading error recovery, a 16,000-character Markdown message with rendered code, and the preserved development preview. Production assets contained no Chat fixture markers.
- **Pass** Lint, typecheck, production build, changed-file formatting and diff whitespace checks. Repository-wide formatting still reports the same 88 pre-existing warnings. Vite still reports an oversized workspace route bundle. Live Chat loads as its own route chunk.
- Chat uses its own IP and authenticated-human request budgets so Chat reconciliation cannot exhaust the existing project-operation allowance for teammates sharing a connection. Temporary browser contexts, the prior preview server on 5197, the verification web/API servers on 55174 and 55314, and disposable PostgreSQL on 55494 were stopped. Verified those listeners were gone. Costs were ₹0. The approved exclusions, including uploads, public receipts and channel administration, still apply.

## What we learned

The non-UTC disposable database exposed a distinction between PostgreSQL's session clock and Better Auth's UTC timestamp storage. The shared realtime check now compares both in UTC. Multi-context runs also showed that coalescing alone can consume a shared IP allowance during active navigation, so Chat and existing project operations have separate rate budgets.
