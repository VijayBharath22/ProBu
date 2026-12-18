# ProBu database model

PostgreSQL is the source of truth for human identity, projects and tasks. This
document describes the 17 application tables defined in the checked in Drizzle
schema and migrations. It also records the service rules that PostgreSQL
constraints alone cannot enforce.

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

## Authorization and future AI boundaries

The server derives the actor from Better Auth and scopes domain operations to
current project membership. Composite keys prevent inconsistent project and
board references. Service authorization determines who may read or write those
rows. Realtime uses PostgreSQL session and membership checks and sends
invalidations for refetch through the authorized API.

### Future persistence

New tables for agent credentials, AI retrieval and its derived data, persistent
chat and DMs, documents, canvas, attachments, vault and archives are future work.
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
Migration groups `0000`, `0001` and `0002` establish auth, projects and tasks
respectively. Drizzle tracks applied migrations in `drizzle.__drizzle_migrations`,
separate from the application tables above.

Generate with `pnpm db:generate`, review the SQL and metadata together, and
verify on disposable PostgreSQL before applying with `pnpm db:migrate` using
the configured direct connection. Migration execution is separate from API startup.
Treat applied migrations as immutable and update this document in the same
change as database architecture.
