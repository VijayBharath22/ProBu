# ProBu database model

PostgreSQL is the source of truth for human identity and persistent project data.
This document describes the application tables in the Drizzle schema and migrations,
and the service rules that PostgreSQL constraints alone cannot enforce.

The Neon ProBu development database on PostgreSQL 18.7 was verified on
2026-12-18 with migration `0006` already recorded as applied. Its `public`
schema contains 36 application tables in total.

| Module | Tables |
| --- | ---: |
| Better Auth | 4 |
| Projects and memberships | 5 |
| Tasks | 8 |
| Chat | 5 |
| File storage | 3 |
| Documents | 6 |
| Canvas | 5 |

The Documents tables have 73 validated PostgreSQL catalog constraints, including
non-null constraints, and 15 indexes. Canvas has 48 validated catalog
constraints, including non-null constraints, and nine valid indexes. This
inventory excludes `drizzle.__drizzle_migrations`.

## Implemented tables

The diagrams show foreign key relationships. Column lists in the tables below
focus on identifiers, scope and behavior.

### Human identity

See the [Better Auth schema](../../apps/api/src/db/schema/auth.ts) and
[auth service](../../apps/api/src/auth/service.ts).

| Table | Responsibility and key relationships |
| --- | --- |
| `user` | Human identity and profile. Text primary key, unique email and email verification state. Project and task attribution reference this identity even after someone leaves a project. |
| `session` | Better Auth browser sessions. Text primary key, unique token and a required `user_id`. Indexed by user and expiry. The foreign key cascades on user deletion. |
| `account` | Sign in methods, including password hashes and OAuth credentials. Text primary key, indexed `user_id` and unique `(provider_id, account_id)`. The foreign key cascades on user deletion. |
| `verification` | Expiring Better Auth verification and recovery state. Text primary key with indexes on `identifier` and `expires_at`. It has no foreign key to `user`. |

```mermaid
erDiagram
    user ||..o{ session : authenticates
    user ||..o{ account : has
    verification
```

Better Auth uses the Drizzle adapter with transactions and stores renewable
sessions in PostgreSQL with its cookie cache disabled. Password resets revoke
existing sessions. OAuth tokens are encrypted by Better Auth. Auth tokens,
password hashes and verification values are private operational data.

### Projects and membership

See the [project schema](../../apps/api/src/db/schema/projects.ts) and
[project service](../../apps/api/src/projects/service.ts).

| Table | Responsibility and key relationships |
| --- | --- |
| `projects` | UUID primary key, name and appearance, creator and updater user IDs, timestamps and settings `version`. Unique `(created_by, creation_key)` and a creation fingerprint support retries. `next_task_number` allocates the next project task number. |
| `project_memberships` | Current human access. Composite primary key `(project_id, user_id)` and reverse index `(user_id, project_id)`. An optional invitation reference must belong to the same project. |
| `project_invitations` | Reusable invitations. UUID primary key, project, unique code digest, issuing user, expiry and optional revocation actor and timestamp. Indexed by project and creation time. Checks enforce expiry after creation and paired revocation fields. The service returns the raw code only at issuance. |
| `human_project_preferences` | Each user's last accessed project. `user_id` is the primary key. The composite foreign key to membership ensures the preference names a current project and cascades when that membership is removed. |
| `project_lifecycle_events` | Attributed project creation, edits, invitation issuance and revocation, joins and leaves. UUID primary key, project, actor, event type, timestamp and optional invitation from the same project. Indexes serve project history and invitation history by actor. |

```mermaid
erDiagram
    user ||..o{ projects : attributes
    user ||--o{ project_memberships : joins
    projects ||--o{ project_memberships : has
    projects ||..o{ project_invitations : owns
    user ||..o{ project_invitations : attributes
    project_invitations |o..o{ project_memberships : admits
    project_memberships ||..o| human_project_preferences : permits
    projects ||..o{ project_lifecycle_events : records
    user ||..o{ project_lifecycle_events : acts
    project_invitations |o..o{ project_lifecycle_events : contextualizes
```

- Project creation commits the project, initial membership, default task board
  and columns, preference and lifecycle event together. A retry must match both
  the creation key and fingerprint. Project updates check the settings version.
- Existing project writes lock the project row and recheck membership under
  that lock. Invitation acceptance also locks the project before checking expiry,
  revocation and prior use. An active invitation can admit multiple humans, with
  at most one join per account using that invitation.
- Members have equal authority. Attribution grants no role. Voluntary departure
  is transactional and the final member must stay. The application retains
  invitation and lifecycle history. Removing another member and deleting a
  project or human account are outside the current application flows.

### Connected agents

Migration `0008_agent_integration` adds the principal discriminator,
agent identity, credentials, audit and task claim state. A shadow
`user` provides stable attribution for existing user foreign keys.
Its immutable `principal_kind = 'agent'` is enforced in PostgreSQL.
Database triggers reject shadow users in `session`, `account` and
`project_memberships`. Better Auth independently checks principal kind
before issuing a human session. Human membership remains the source
for assignment and DM selectors.

- `agents` scopes one shadow identity to a project. Immutable
  `registered_by` refers to the historical human. The nullable
  `registrar_membership_user_id` has a project-scoped FK to the live
  membership and must match the historical registrar while present.
  Only revoked agents can have a null live reference.
- `agent_credentials` belong to a project-scoped agent. They persist
  the public identifier, SHA-256 secret hash, expiration, revocation
  and last-use metadata. The bearer secret is returned at issuance.
- `agent_events` keep scoped, attributed lifecycle and claim-clear
  history. Member departure locks the membership, revokes its agents
  and credentials, clears their claims, records events and nulls the
  live references before deleting the membership in the same
  transaction. Rejoining does not restore agents or credentials.
- For mutations the lock order is project when needed, membership,
  agent, credential, operation receipt, then domain rows. Agent caps
  take the stronger agent lock up front. The project order lock uses
  `FOR NO KEY UPDATE` so FK key checks can proceed. Membership departure
  and credential administration use the same order as writes.
- Task-local edits lock the active task row and condition the update
  on the expected version. Project serialization governs task-number
  allocation, board ordering and assignment changes. Claims use a
  separate 30-minute expiry and a monotonically increasing fencing
  epoch on acquisition. They do not change task version or board
  revision. All committed changes publish existing scoped invalidations.

Neon ProBu development applied `0008` on 2026-12-20 after an isolated
restore of the paired database and 17-file private-storage backup. The
nine-entry ledger matched the committed migrations. The live schema
matched a clean replay through `0008`, including the six user triggers.
All pre-existing rows across 43 tables and all 17 private files matched
after the controlled smoke. The pooled runtime verified that shadow
agents cannot acquire human auth or membership records, and revocation
clears claims and denies subsequent MCP access. The
[Plan 19 migration record](../../prompts/19-mcp-server-and-agent-integration.md#neon-development-migration--2026-12-20)
records the backup, replay and application verification.

### Tasks

See the [task schema](../../apps/api/src/db/schema/tasks.ts),
[task service](../../apps/api/src/tasks/service.ts) and
[board provisioning](../../apps/api/src/tasks/provision.ts).

| Table | Responsibility and key relationships |
| --- | --- |
| `task_boards` | UUID primary key, project, name, `is_default` and positive ordering `revision`. A partial unique index permits one default board per project. |
| `task_columns` | UUID primary key, project and board, key, label, position and `complete`. Composite foreign key to the scoped board. Key and position are independently unique per board. |
| `tasks` | Stable UUID for links and a unique project task number for display. The composite `(project_id, board_id, column_id)` foreign key fixes task scope. Holds content, priority, date only due date, blocker state, JSONB checklist, position, edit version and user attribution. `deleted_at` and `deleted_by` must be present together. A partial unique index enforces position per column for active rows. |
| `task_assignees` | Optional assignment. `task_id` is the primary key, so each task has at most one assignee. Composite foreign keys scope it to the task and a current membership in the same project. The membership foreign key cascades on departure. Indexed by project and assignee. |
| `task_labels` | UUID primary key and project scoped label names, unique by `(project_id, normalized)`. The service normalizes names for reuse. |
| `task_label_links` | Task to label links. Primary key `(task_id, label_id)` prevents duplicate links. Composite foreign keys constrain both references to the same project. |
| `task_comments` | Comment body, UUID, scoped task, author user ID and timestamp. Indexed by project, task and timestamp. |
| `task_activity` | Task mutation history with UUID, scoped task, actor, timestamp, action and optional structured details. Indexed by project, task and timestamp. An optional operation ID and request fingerprint must be present together. The operation ID is unique within the project and actor. |

```mermaid
erDiagram
    projects ||..o{ task_boards : owns
    task_boards ||..o{ task_columns : contains
    task_columns ||..o{ tasks : holds
    user ||..o{ tasks : attributes
    tasks ||--o| task_assignees : has
    project_memberships ||..o{ task_assignees : permits
    projects ||..o{ task_labels : owns
    tasks ||--o{ task_label_links : carries
    task_labels ||--o{ task_label_links : classifies
    tasks ||..o{ task_comments : has
    user ||..o{ task_comments : writes
    tasks ||..o{ task_activity : records
    user ||..o{ task_activity : acts
```

- The migration provisions the default board for existing projects. The project
  service provisions it for new ones. The application uses Backlog, To do,
  In progress, In review and Done. Only Done is seeded with `complete` enabled.
  Counts use that flag. The blocker flag is independent of column and priority.
  The service validates checklist items with Zod and stores them on the task.
- Task reads check membership and use one repeatable read snapshot. Writes take
  the project lock and check membership again before changing data. Edits and
  deletion check the task version. Reordering also checks the board revision,
  resolves the anchor in the destination column and updates positions in the
  same transaction. Creation, deletion and moves advance the board revision. Comment appends can proceed without an expected task version.
- Task mutations and their activity commit together. Repeating an operation
  with the same fingerprint returns the previous receipt. A different
  fingerprint for the same operation ID conflicts. Realtime invalidations are
  sent after commit and require current session and membership at delivery.
- Any current member can soft delete a task after UI confirmation. The service
  clears its live assignment and excludes it from the board, search, counts and
  direct access. The task ID, content, label links, comments and activity remain.
  On member departure, the service updates any assigned active task and records
  the unassignment before deleting membership. Historical author and actor
  references remain. Restoration and permanent task deletion are deferred.

### Chat

See the [Chat schema](../../apps/api/src/db/schema/chat.ts), [service](../../apps/api/src/chat/service.ts), and [conversation policy](../../apps/api/src/chat/policy.ts).

| Table | Responsibility and key relationships |
| --- | --- |
| `chat_conversations` | Stable UUID and project. Shared channel names and seed keys are unique per project. An immutable kind distinguishes AI-enabled channels, human-only channels, and DMs. Two ordered user references and a partial unique index represent each fixed project DM pair. A sequence counter orders committed messages. Human-created conversations record their creator. |
| `chat_messages` | Stable UUID, conversation sequence, author, Markdown body, `attachment_count`, `attachment_fingerprint`, edit version and creation/edit/deletion attribution. Scope keys bind the quote source and optional `thread_root_id` to the same project and conversation. Migration `0009` adds the nullable root, rejects self-reference and indexes thread history by scope and sequence. A submission UUID is unique per conversation and author. Live messages allow a blank body only when `attachment_count > 0`. Deletion requires a null body, null quote origin and `attachment_count = 0`, while retaining the thread root reference. |
| `chat_reactions` | One Unicode reaction per message and human actor. A composite foreign key scopes the reaction to its message, conversation and project. Deletion clears the reactions in the message transaction. |
| `chat_read_states` | One monotonically increasing cursor per conversation and human. Composite foreign keys bind it to a message sequence and a current project membership. Departure clears the cursor. Unread counts exclude own and deleted messages and start at the current membership's join time. |
| `chat_shared_activity` | Body-free, attributed AI-enabled channel creation and message edit/deletion events. A composite foreign key and check constraint limit rows to AI-enabled channels. Sends are attributed on their message rows. Restricted attribution stays with the conversation, message or reaction. |

- The project creation transaction provisions AI-enabled `#general` and human-only `#team-private`. Migration `0003` provisions the same defaults for existing projects. All current human members have equal shared-channel access. Both DM participants must be current members. Leaving hides the DM from both without discarding the pair or history. A valid rejoin restores access.
- Chat writes take the project lock and recheck membership before acting. Sending advances the conversation sequence and inserts the message atomically. A replay returns the original receipt without another change or event. Edit and delete verify the author's expected version. The read cursor only advances, and an observed sequence refers to a row in that conversation. The service reads compound results in a repeatable-read snapshot.
- History uses sequence cursor pagination, including a bounded window around a live direct-link target. Chat keyword search reads authorized live bodies directly. Deletion keeps a minimal attributed timeline tombstone, clears the body and reactions, and removes the source from direct-link lookups, quote excerpts, search, unread counts, shared links and Overview. The application retains no body revisions or restoration mechanism.
- The signed-in browser uses a top-level history view with bounded reply counts and reads a selected thread by root ID. Existing history clients can still read the chronological stream. Under the existing project write lock the Chat service verifies that the root is a live top-level message in that conversation. Replies use the conversation sequence and inherit its access policy and read cursor. A deleted root stays visible as a tombstone in existing threads, and the service rejects new replies to it.
- Chat and realtime use the same conversation policy. Restricted conversations, identifiers and derived metadata are excluded from AI/agent eligibility, project-wide events, shared activity and Overview.

### File storage and attachments

See the [files schema](../../apps/api/src/db/schema/files.ts), [file service](../../apps/api/src/files/service.ts), [Chat bindings](../../apps/api/src/files/chat-bindings.ts) and [local storage adapter](../../apps/api/src/files/storage.ts).

| Table | Responsibility and key relationships |
| --- | --- |
| `stored_files` | Stable UUID, project, uploader, client `upload_id`, normalized filename, verified media type, byte size, `charged_bytes` (including reserved preview headroom), SHA-256 checksum, opaque `original_key` and `preview_key`, `preview_bytes`, lifecycle `state` (`reserved`, `uploading`, `ready`, `attached`, `purging`, `purged`), expiry and bounded purge retry fields. Enforces unique `(project_id, id)`, unique `(project_id, uploader_id, upload_id)` and unique storage keys. |
| `chat_file_bindings` | One binding per file, scoped by composite foreign keys to `(project_id, file_id)`, `(project_id, conversation_id)` and, once attached, `(project_id, conversation_id, message_id)` with a unique `(message_id, position)` index. |
| `file_usage` | Per `(project_id, uploader_id)` quota ledger tracking `bytes` (including pending cleanup and reserved preview space) and open `drafts`, with non-negative check constraints. |

- Actual file bytes and generated WebP previews live outside PostgreSQL in the private `FILE_STORAGE_ROOT` directory (`0700`, outside the repository and web root). Database write transactions never perform file I/O or preview processing.
- Reservations, uploads and downloads verify current human session, project membership and conversation access. Drafts are uploader-scoped; live attachments require live message and conversation visibility.
- Removing an attachment or deleting a message marks the file `purging` in PostgreSQL before physical deletion runs outside the transaction, and quota is released only after physical deletion is confirmed and the row transitions to `purged` (clearing filename, media type, checksum and keys).

## Authorization and future AI boundaries

The server derives the actor from Better Auth and scopes domain operations to
current project membership. Composite keys prevent inconsistent project and
board references. Service authorization determines who may read or write those
rows. Realtime uses PostgreSQL session and membership checks and sends
invalidations for refetch through the authorized API.

### Documents

| Table | Role |
| --- | --- |
| `document_folders` | Project-scoped folder tree. A composite parent reference prevents cross-project nesting, and the database rejects a direct self-parent. |
| `documents` | Title, folder, visibility, visibility epoch and optimistic version. Document deletion clears the folder reference while preserving a tombstone. Retention is 30 days before title and body purge. |
| `document_states` | One project-scoped authoritative Yjs body row per document, created in the same transaction. A nullable `bytea` holds the snapshot, with an 8 MiB database guard. Schema version describes its editor format, and the revision is a compare-and-swap token. |
| `document_search_content` | Rebuildable body text and source revision. The generated PostgreSQL `simple` text search vector has a GIN index. It stores no eligibility snapshot. |
| `document_file_bindings` | Scoped links between private `stored_files` and one document, with persisted reference state and an unreferenced timestamp. |
| `document_activity` | Human-attributed, body-free and title-free activity. Optional operation IDs and fingerprints provide idempotent mutation receipts. |

Document metadata writes hold a shared lock on the actor's membership and use
optimistic versions. A project-scoped transaction advisory lock serializes tree
structure changes, including the empty-folder check and the detachment of a
soft-deleted document. A scoped operation lock protects idempotent receipt
creation. These operations leave the project row available to unrelated modules.

Visibility defaults to `ai_enabled`. Human project members can access every live
project document. Future AI readers must separately authorize their actor, check
the live document's eligibility and match its visibility epoch before using
derived data. Changing visibility or deleting a document advances the epoch.

Plan 16 close-out verification covers migration `0005` on disposable PostgreSQL,
application to Neon development, and paired database/private-storage restore
drills. External Funnel and extended deployment reliability checks are tracked
as pending deployment-verification work rather than as local implementation
gaps.

Agent document edits reuse `document_activity` operation fingerprints and
unique receipt keys. The edit receipt stores the committed Yjs revision
as a decimal string. The collaboration queue reconciles authoritative
state with live Yjs before replay, and snapshot CAS, visibility epoch,
agent/credential authorization and receipt are checked in the durable
transaction. The agent search view considers only current-revision
projections of eligible documents. File atoms are excluded from
projected text.

### Canvas

Migration `0006_military_penance.sql` adds five tables. The native structured
scene is authoritative. React Flow state, active tools and pending gestures
remain in the editor.

| Table | Role |
| --- | --- |
| `canvases` | Project, title, visibility and visibility epoch, metadata version, creator/updater and timestamps. A scoped index supports title and ID pagination. Deletion creates a tombstone and schedules content purge after 30 days. |
| `canvas_states` | One row per project and canvas. Bounded JSONB stores the element map and order. Separate columns store scene format and revision. |
| `canvas_mutations` | Unique project, actor and operation ID. A canonical request hash and compact receipt allow authorized retries without duplicate writes. |
| `canvas_activity` | Body-free actor attribution for create, edit, rename, visibility and deletion. Edits coalesce per actor and canvas over 30 minutes. |
| `canvas_file_bindings` | Composite project/canvas and project/file references. One binding per stored file tracks live scene references and time of last detach. |

The Canvas service locks current membership and session, serializes operation
receipts and takes a write lock on the scoped canvas row. It writes the next
scene, file reference changes, receipt and activity in one transaction.
Socket.IO invalidation follows commit. Scene revision and metadata version
are independent. The file cleanup worker locks the same canvas row before
claiming detached files past seven days. It uses the existing object store and
quota accounting. Deletion immediately closes scene and file access. The
retention sweep removes the title, scene and mutation receipts and queues
attachment disposal. It retains the attributed tombstone and activity.

Human project members can use every live canvas. Canvas shares the Documents
visibility enum and defaults to `ai_enabled`. Any future AI or agent caller
must establish its own authorization, check the live visibility epoch and
exclude Human-only content, files and metadata.

Plan 17 confirmed the existing Neon migration ledger and compared the live
application catalog with a clean migration replay. A current paired database
and private-storage backup restored with matching data and object fingerprints.
The [Plan 17 record](../../prompts/17-persistent-collaborative-canvas.md)
distinguishes current verification from unavailable original pre-migration
evidence.

Agent Canvas operations reuse `canvas_mutations` to persist the receipt
and fingerprint of the semantic input. The native compiled operations
are revision-checked with current visibility and visibility epoch under
the scene lock. Layout runs before the transaction in a bounded worker
or deterministic layered layout. Existing manual positioning is kept
on additive edits. Agent reads and layout inputs omit image elements and dependent
edges. Existing containers are fixed anchors during agent relayout. Container
removal remains in the human editor so an agent cannot use a removal response to
infer hidden attachments.

### Vault

Migration `0007` adds human-only project environments, variable metadata, encrypted versions, nonce reservations, per-instance key identity, private audit and mutation receipts. It backfills a Development environment for existing projects. New project transactions seed the same default. The Vault service checks the actor’s live session and membership in PostgreSQL and serializes mutations via the project row. Scope constraints prevent cross-project environment and version references. The deferred current-version foreign key is specified in migration SQL to allow the secret row and its first version to be created atomically.

- `vault_environments` uses case-insensitive names and revisions. Mutation of environment contents also advances the environment revision so stale deletes and import previews conflict. One environment remains after any allowed deletion.
- `vault_secrets` stores case-sensitive dotenv names, creator/editor identity and the current version. `vault_secret_versions` binds project, environment, secret and version in authenticated associated data. It stores ciphertext, format, key ID, nonce, tag and attributed timestamps. The live version and up to ten prior versions remain, with a 30-day limit after supersession for prior versions.
- `vault_key_state` stores the expected key ID only. `vault_used_nonces` reserves unique nonces for the key lifetime, including after version deletion. Key material is provisioned separately from PostgreSQL and app credentials.
- `vault_activity` stores human actor, action, opaque target and time for up to 90 days. `vault_mutation_receipts` stores domain-separated keyed fingerprints for retries within 24 hours. Values, variable names, ciphertext and imported files are excluded from these projections. REST never includes crypto envelopes in list/history DTOs. Import previews are authenticated and expire after five minutes without persisting file contents.
- Live deletion cascades through encrypted versions. Database backups and WAL follow operator retention. Vault tables, audit, receipts, nonce state and key material remain outside ordinary project export, project projections, AI and MCP.

### Future persistence

Tables for AI retrieval, its derived data and archives are future work.
Each feature plan will define its own tables. The existing board and column
tables provide the foundation for future management of multiple boards and
custom columns.

### Privacy requirements

Future ordinary MCP and AI paths must exclude deleted tasks and their retained
child data.
Private DMs and their attachments are human participant only. Human only channel
content and metadata, vault and ENV values, authentication credentials and
provider keys are excluded from AI access and derived indexes. Eligibility
checks apply before extraction, indexing, retrieval, tool use and response.
See the [technology specification](tech-stack.md#8-architectural-invariants-non-negotiable)
and [product permissions](../product/requirements.md#6-permissions-and-privacy).

## Schema and migrations

The [schema entry point](../../apps/api/src/db/schema/index.ts) exports the
module files consumed by the API and Drizzle Kit. Committed
[migrations](../../apps/api/drizzle/) include SQL, the journal and snapshots.
Migration `0007` was applied to Neon development on 2026-12-19. The ledger row hashes match the committed files. The live catalog (899 column, constraint and index entries, including 71 Vault constraints and 17 Vault indexes) matched a clean replay. All 36 earlier tables were content-identical before and after, and the migration seeded one Development environment per existing project. A paired database and private-storage backup, a separate key recovery copy and a restore drill with the matching and a wrong key are recorded in the accepted [Plan 18 record](../../prompts/18-encrypted-project-vault.md).

Migration groups `0000` through `0007` establish auth, projects, tasks, Chat, file storage, Documents, Canvas and Vault, respectively. Drizzle tracks applied migrations in
`drizzle.__drizzle_migrations`, separate from the application tables above.

Migration `0009` was applied to Neon development on 2026-12-21. The pooled
connection verified the ten-entry ledger, the thread root column, both thread
constraints and the sequence index. See the
[Plan 23 rollout record](../../prompts/23-live-chat-threads.md#neon-development-rollout).

Generate with `pnpm db:generate`, review the SQL and metadata together, and
verify on disposable PostgreSQL before applying with `pnpm db:migrate` using
the configured direct connection. Migration execution is separate from API startup.
Treat applied migrations as immutable and update this document in the same
change as database architecture.

### Chat notification persistence

Migrations `0010_right_kang.sql` and `0011_fearless_captain_america.sql` add the following relations. They have only been applied to disposable local PostgreSQL during Plan 25 work.

- `chat_surface_reads` holds a monotonic cursor per human, conversation and surface. The conversation UUID identifies room history. A thread root UUID identifies thread replies. Composite foreign keys bind membership and observed message sequence. Membership departure cascades these rows. Unread queries take the greater of the historical conversation cursor and the matching surface cursor. Opening room history therefore preserves unseen thread replies. Existing historical cursors remain authoritative and cannot recover reads recorded before this change.
- `notification_settings` stores account alert and privacy preferences. `notification_mutes` binds the human and conversation to current membership and conversation scope.
- `chat_mention_targets` stores immutable explicit human mention recipients. The Chat service checks membership and conversation type before inserting these beside a new message. Old messages have no mentions.
- `push_subscriptions` stores an installation, its human and Better Auth session, provider subscription details and VAPID key identity. Session deletion cascades subscriptions. Delivery also checks session expiry. List responses omit provider endpoints and keys.
- `notification_deliveries` has a unique message and subscription pair, a random link ID, status, attempt counter, due time, expiry, lease fence and presentation timestamp. Subscription deletion cascades delivery rows. Worker attempts claim with short transactions and perform outbound requests after commit.
- `chat_messages.notification_pending_at` is an optional transactional dispatch marker with a partial index. Native-disabled sends and historical messages leave it null. The dispatcher expands eligible recipients and clears it atomically. Notification content is resolved from the current authorized source and is absent from the transport envelope.

The implemented schemas and services are under `apps/api/src/db/schema/notifications.ts`, `apps/api/src/notifications/` and the existing Chat service. The new account endpoints require a human session and do not enter MCP tool registration.

[Plan 26](../../prompts/26-background-chat-notification-reliability.md) uses the same schema and migration history. New delivery rows get a deadline 24 hours after the source message. Dispatch passes the time remaining to the provider and queues bounded retries within the existing deadline. Accepted deliveries keep their opaque links for up to seven days from message creation, with the 24-hour display cutoff checked independently. Expired delivery rows are removed in bounded batches when dispatch drains. Delivery cleanup leaves message and read-state rows intact. Live sessions and the current VAPID key gate dispatch and device listing. An enrollment prunes the account's expired-session and retired-key subscriptions before checking device capacity.

Local upgrade verification seeded the pre-Plan-25 schema through the previous Chat API tests, applied both additive migrations and compared all 11 existing message rows, preserving IDs, body, attribution, sequence and version. The old Chat services also passed against the expanded schema. The old API startup migration-history guard rejects newer migrations, so rollback retains the compatible new API and additive schema while disabling dispatch and restoring the Stage A frontend. No production database has been migrated.
