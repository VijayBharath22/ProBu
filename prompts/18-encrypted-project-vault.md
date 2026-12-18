# 18 · Encrypted Project Vault

Status: done

**Request**

> # Plan 18 — Encrypted Project Vault
>
> Prepare the implementation plan for ProBu's encrypted environment-variable and secret-management module.
>
> Read AGENTS.md, docs/product/requirements.md, docs/product/roadmap.md, docs/architecture/tech-stack.md, docs/architecture/data-model.md, completed implementation plans and relevant existing source code.
>
> ## Objective
>
> Build a convenient, secure, human-only secret-management workspace for small hackathon teams.
>
> This is not intended to be a complete enterprise secrets-management platform or an Infisical clone.
>
> ## Visual implementation
>
> Use docs/design/vault.webp as the primary visual reference.
>
> Inspect the existing Vault route, design system and any available preview implementation.
>
> Reuse ProBu's Looseleaf components, semantic design tokens and paper-inspired visual identity.
>
> If no functional Vault preview exists, build the required components in our development gallery and a fixture-backed preview. Provide desktop and mobile screenshots before finalizing live frontend integration.
>
> Use fictional credentials only in fixtures and screenshots.
>
> ## Functional scope
>
> - Multiple named environments within a project.
> - Initial sensible default environment.
> - Create, rename and delete environments with safe confirmation.
> - Create, edit and delete environment variables.
> - Search and filter variable names.
> - Mask secret values by default.
> - Explicitly reveal, hide and copy individual values.
> - Import environment variables from pasted content or .env files.
> - Preview import changes and handle duplicate names explicitly.
> - Export a selected environment as a .env file.
> - Export .env.example containing variable names without actual secret values.
> - Encrypted secret version history with meaningful actor attribution.
> - Define version retention and deletion policies.
> - Loading, empty, error and unavailable states.
>
> Preserve equal human project membership. Do not introduce owner, administrator or environment-level role hierarchies.
>
> ## Encryption and key management
>
> Use the previously approved Node.js Crypto and AES-256-GCM approach.
>
> Design a reviewed encryption service rather than scattering cryptographic logic across routes.
>
> Explain:
>
> - Secure generation and provisioning of the instance encryption key.
> - Keeping key material independent of authentication secrets and outside PostgreSQL, frontend bundles and Git.
> - Unique cryptographically generated nonces for encryption.
> - Authentication tag handling.
> - Authenticated associated data binding ciphertext to its intended project, environment, secret and version.
> - Key identifiers and future encryption-key rotation.
> - Safe handling of incorrect keys and corrupted ciphertext.
> - Key backup and recovery.
> - What happens if the encryption key is lost.
> - Protection limits if the application server itself is compromised.
>
> Do not silently generate a replacement key when existing encrypted secrets cannot be decrypted.
>
> Do not implement an unreviewed custom cryptographic algorithm.
>
> Clearly document that server-side encryption is not end-to-end encryption.
>
> ## Privacy and authorization
>
> Vault must remain completely inaccessible through every ProBu AI and agent interface.
>
> Enforce human authentication and current project membership on all operations, including listing, revealing, editing, history, import and export.
>
> Future MCP credentials must never grant Vault access.
>
> Exclude Vault content and metadata from:
>
> - AI retrieval and RAG.
> - Embeddings.
> - Agent tools.
> - Project-wide intelligence and search.
> - AI-generated summaries.
> - Shared activity projections exposed to agents.
>
> Never include plaintext secrets in logs, exception messages, analytics, URL parameters, activity records, Socket.IO messages, query caches or persistent browser storage.
>
> Use explicitly authorized, non-cacheable reveal and export endpoints. Keep revealed plaintext transient in frontend memory and clear it when appropriate, including navigation, logout, access loss and hiding the secret.
>
> Evaluate a convenient recent-authentication requirement for bulk export without forcing frequent login for ordinary use. Explain the trade-off.
>
> Do not claim that ProBu can restrict external coding agents from accessing files outside the application.
>
> ## Database and services
>
> Design the necessary Drizzle tables for environments, secret metadata, encrypted versions and activity.
>
> Use appropriate project-scoped constraints, unique environment variable names, transactions, version checks and idempotency where relevant.
>
> Ensure secret replacement and version creation are atomic.
>
> Define safe deletion and retention behavior.
>
> Keep Vault services architecturally separate from services intended for future MCP and AI use.
>
> Update the living database model when the actual schema is implemented.
>
> ## Real-time synchronization
>
> Reuse existing Socket.IO infrastructure for authorized human metadata invalidations.
>
> Never broadcast secret values, ciphertext or key material.
>
> Do not introduce Yjs or Hocuspocus for Vault.
>
> Ensure membership departure and session revocation prevent further secret access.
>
> ## Import and export
>
> Use a well-defined dotenv parsing and serialization approach.
>
> Support quoted values, comments, empty values and multiline values according to documented parser behavior.
>
> Never execute imported content or evaluate shell substitutions.
>
> Preview import conflicts before applying changes. Preserve users' existing variables unless replacement is explicitly selected.
>
> Do not retain uploaded plaintext .env files in ObjectStorage.
>
> Define the security implications of downloaded plaintext .env files.
>
> ## Verification
>
> Prioritize:
>
> - Encryption and decryption correctness.
> - Tampered ciphertext rejection.
> - Incorrect-key behavior.
> - Cross-project isolation.
> - Unauthorized secret access denial.
> - Membership and session revocation.
> - Concurrent updates.
> - Version history encryption.
> - Import and export round trips.
> - Secret exclusion from logs, API listings, browser storage and realtime messages.
> - Backup and restoration using the correct protected key.
> - Desktop and mobile workflows.
> - Regression checks for existing modules.
>
> Use synthetic secret values, disposable PostgreSQL and existing testing infrastructure. Never use personal API credentials in tests.
>
> ## Deferred functionality
>
> Do not implement external secret-provider integrations, automatic credential rotation, deployment synchronization, CLI tools, enterprise access policies, agent access or AI functionality.
>
> Do not implement whole-project archive handling yet. Define how Vault will remain excluded from ordinary project exports until we separately approve an encrypted secret-export policy in Plan 21.
>
> ## Planning deliverables
>
> Create prompts/18-encrypted-project-vault.md using our established implementation plan format.
>
> Include the threat model, schema, encryption design, key lifecycle, authorization, API endpoints, frontend integration, import/export behavior, retention and verification.
>
> Ask me about meaningful unresolved decisions.
>
> Keep the implementation practical and suitable for our small-team, self-hostable MVP.
>
> Update the plan index and stop for my approval.
>
> Do not begin implementation, generate real encryption keys, apply migrations, commit or push yet.

## Goal and scope

Deliver VAULT-01 through VAULT-05 for the roadmap’s **Later · Hackathon-ready core** milestone. Current human project members can manage environments and encrypted variables, access retained versions, and move dotenv data into or out of a selected environment. Both the creator and every other current human member have the same authority, subject to the deletion and export decisions below.

Defer external providers, automatic credential or encryption-key rotation, deployment sync, CLI, enterprise permissions, MCP and AI capabilities, whole-project archives and portable Vault encryption. Plan 21 must explicitly approve any encrypted Vault inclusion. Ordinary project export must exclude Vault tables, keys, metadata, receipts and activity by construction.

## Context and decisions

- Governing sources are [AGENTS.md](../AGENTS.md), [requirements §4.9 and §§6–7](../docs/product/requirements.md), [the roadmap](../docs/product/roadmap.md), [the stack specification](../docs/architecture/tech-stack.md) and [the living data model](../docs/architecture/data-model.md). Follow Plans [09](09-database-foundation.md), [10](10-real-authentication-and-navigation.md) and [11](11-explicit-account-linking.md) for database/auth boundaries, [12](12-projects-membership-and-authorization.md) and [13](13-persistent-tasks-and-realtime.md) for project locking and revocation, and [14](14-persistent-chat-and-realtime.md) through [17](17-persistent-collaborative-canvas.md) for restricted projections, restore checks, previews and transactional receipts.
- The live route is mounted via `features/projects/routes.tsx`. The DEV workspace uses `features/workspace/workspace-routes.tsx` and `main.tsx`. Both presently have a Vault navigation destination but no working Vault view. Extend the existing DEV design gallery and workspace preview before wiring the live data source.
- Local runtime is Node 26.13.1 and pnpm 12.29.0. Repository pins include Better Auth 1.7.30, Express 5.3.0, Drizzle ORM 0.45.4 and Kit 0.31.11, Socket.IO 4.8.3, Zod 4.6.7 and React Query 5.108.0. Consulted [Node 26.13.1 Crypto](https://nodejs.org/download/release/v26.13.1/docs/api/crypto.html), [dotenv grammar](https://nodejs.org/download/release/v26.13.1/docs/api/environment_variables.html), [parseEnv](https://nodejs.org/download/release/v26.13.1/docs/api/util.html#utilparseenvcontent), [Better Auth session management](https://better-auth.com/docs/concepts/session-management) and [Socket.IO rooms](https://socket.io/docs/v4/rooms/). Check the installed Better Auth implementation and integration behavior before relying on fresh-session semantics.
- Approved baseline uses server-side AES-256-GCM, database-backed human sessions and current membership, with Socket.IO for invalidation. Proposed defaults include one seeded **Development** environment per project, at least one environment thereafter, case-insensitive environment name uniqueness, and case-sensitive dotenv key uniqueness under deterministic database comparison. Seed existing projects in the additive migration and new projects in the existing creation transaction. Use IDs independent of names.

## Design

### Threat model and access boundary

Protect secret values against disclosure from database dumps or backups obtained without the key, cross-project access, revoked credentials, accidental exposure through ordinary projections, persisted browser state, and undetected modification or cross-record substitution of encrypted values. Names, actor IDs, environment labels, counts and ciphertext sizes remain visible to a database operator. Treat Vault metadata as sensitive inside ProBu.

The API decrypts values for authorized humans over HTTPS. This is server-side encryption, not end-to-end encryption. A compromised running server, browser or privileged host can expose keys or plaintext. A database adversary can delete rows or replay complete historical database snapshots. AES-GCM does not provide rollback detection for a whole database. A member can keep already-disclosed values, and ProBu cannot constrain external coding agents’ access to local files, downloads or the clipboard.

Require a verified Better Auth cookie from a fresh database lookup with cookie cache bypass. At the Vault service boundary require a verified human identity with session ID and live membership for every action, including metadata, history, preview, download and replay. Check session ID, user and expiry in PostgreSQL. Honor existing session revocation flows. Respond with 401 for invalid sessions and the same scoped 404 for nonmembers and missing or wrong-project resources. Use exact-origin checks for mutation and disclosure POSTs, JSON content-type validation, bounded route parsing and per-IP and per-human limits. Return static error codes and safe validation locations. Prevent plaintext or metadata leaks through request payload logging, errors, debug traces, proxy logging, analytics, session replay, telemetry, URL parameters, generic activity, unauthorized notification channels and any service-worker cache. Configure all Vault responses with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

Keep `apps/api/src/vault` behind the human REST boundary. Shared contracts are validation and DTOs only. Do not register Vault in tools, generic search, intelligence, summaries, retrieval, embeddings, indexing, project overview/activity, archives or shared resource/file registries. Require explicit allowlists at cross-module projection boundaries, and test direct service denial for nonhuman actor inputs. Future agent and built-in AI actors receive no Vault access, including AI acting on behalf of a member.

### Encryption and key lifecycle

- A host operator provisions a dedicated uniformly random 32-byte key using a trusted CSPRNG such as Node `randomBytes`. Load it from a deployment secret injection mechanism or a permission-restricted secret file outside the repository. Validate encoding and exact decoded length. Keep it independent of Better Auth secrets, PostgreSQL, Vite configuration and Git. Environment examples document configuration names without values. Do not expose key bytes in operational output. Unconfigured Vault returns an authorized unavailable state while ordinary modules continue running.
- Centralize envelope handling in a reviewed Vault crypto module. Encrypt UTF-8 values with AES-256-GCM, a fresh 96-bit CSPRNG nonce per encryption and an explicit 16-byte tag. Use deterministic versioned AAD, encoded as a fixed-order UTF-8 JSON array of a format domain, key ID, canonical project/environment/secret IDs and integer version number. Allocate IDs before encryption. Names are mutable and stay outside AAD. Use the same canonical encoding on decrypt. Obtain the tag after encryption finalizes, and withhold output until decipher verification finishes successfully. Reject invalid format, unknown key ID, bad lengths or failed authentication with sanitized Vault errors. No partial export on failure.
- Store format version, key ID, nonce, tag and ciphertext as an envelope with byte-length checks and stable context IDs. Use a domain-separated SHA-256 fingerprint of the high-entropy instance key for its key ID. Record the expected active key ID on explicit first provisioning and require matches on future boots. Refuse writes and deny decryption when configuration is missing or mismatched. An uninitialized key-state row may be claimed only when the encrypted store and nonce registry are empty. Never replace recorded key state automatically. An unexpected key ID or invalid tag in a row must not be treated as an empty value. Record only sanitized operational health codes.
- Reserve nonces under a database unique constraint on `(key_id, nonce)` before encryption. Keep reservations for committed envelopes for the key’s lifetime, even after variable deletion or history pruning. If a collision occurs, generate a fresh nonce with bounded retries and fail the write if retries are exhausted. Never expose uncommitted envelopes. Review key usage limits against [NIST SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final). Preserve format and key IDs for a future reviewed operation with an explicit active writer key, historical read keys, re-encryption with fresh nonces, migration verification and retirement tied to backup retention. This plan provisions one active key per instance.
- Back up the database and separately protect the matching key in the operator’s secret store, with offline or off-host encrypted recovery access. Document a disposable restore with the correct key, then missing and wrong keys. Keep restore drills isolated and read-only for Vault. In disaster recovery, stop the original writer before the restored instance accepts writes. Reconcile newer nonce reservations if available. A point-in-time restore can lose reservations from the discarded timeline. Fresh random nonces remain necessary and the restored registry detects collisions only against the reservations it contains. Document that residual risk and count encryptions across the entire key lifetime, including previous restore timelines, when applying the reviewed usage budget. Loss of the key and its backups makes retained ciphertext unrecoverable. Recovery then requires obtaining values anew and an explicitly approved destructive recovery procedure. Keep database/WAL backups protected and document their retention separately.
- Derive separate HMAC keys using Node HKDF-SHA-256 with fixed Vault-specific context labels for preview integrity and retry fingerprints. Never store raw or unkeyed plaintext digests. Purge short-lived retry fingerprints on their own retention schedule. Do not reuse the AES key directly for signing. Review envelope, KDF context separation and recovery behavior before routes go live.

### Schema, activity and transactions

| Proposed table | Data and constraints |
|---|---|
| `vault_environments` | UUID, project, display and normalized names, creator/timestamps, revision for metadata and contents. Unique scoped ID and normalized name. |
| `vault_secrets` | UUID, project/environment, variable name, creator and last editor/timestamps, row revision and current encrypted version number. Composite foreign key to environment and deterministic unique name per environment. |
| `vault_secret_versions` | Project/environment/secret IDs, increasing version number, actor, creation time and nullable supersession time, format, key ID, nonce/tag/ciphertext. Composite FK to secret, scoped version PK and envelope checks. Use a deferrable scoped current-version FK in the reviewed migration so create, update and delete can satisfy both sides atomically. |
| `vault_key_state`, `vault_used_nonces` | Instance-level expected key ID and unique nonce reservations with length constraints. No key bytes. |
| `vault_activity`, `vault_mutation_receipts` | Private event types, project, opaque target IDs, canonical human actor and DB timestamp. No value, names, ciphertext, diffs, raw request or filenames. Deletion events survive target deletion. Receipts keyed by project/actor/operation ID hold a keyed request fingerprint and minimal metadata outcome. |

Add the schema to the Drizzle entry point and introduce a single additive migration after `0006`. Review SQL, journal and snapshots for scoped FK, deferred constraint, migration drift and case rules. Apply only on disposable PostgreSQL until a shared migration is separately authorized. Update the living database model against the implemented schema, migrations and services in that change.

Use the existing project-row lock for Vault writes and acquire the project lock before scoped authorization rows, then environment, secret and version in deterministic order. For sensitive reads, hold shared locks on live session and project membership through the bounded DB transaction and fetch consistent version/metadata data in a single query or with a consistent snapshot. Validate expiry using the database clock. Review lock order against leave, auth revocation and activity to avoid deadlocks. Recheck access before handing disclosure to HTTP. Revocation takes effect for subsequent operations and clients discard late responses when scope is lost. A response already authorized and in flight can reach its original recipient. Use no network calls inside transactions.

Require expected environment revision on deletion and import, expected row revision on edits and deletes, and version IDs on historical reveal. Advance environment revision for every contents mutation. A replacement writes a fresh encrypted version and updates the current pointer, activity and retry receipt together. A name-only edit advances row revision without copying ciphertext. Commit all import rows in one transaction or roll back the entire batch. Same actor, operation ID and payload replays the safe outcome within the proposed 24-hour receipt window, after reauthorization. A changed payload conflicts. On uncertain delivery, retry with the same operation ID and refresh live metadata if the receipt window passed. Never replay a plaintext disclosure. Publish invalidation only after commit.

Propose retaining the current value plus up to ten prior versions, expiring prior versions 30 days after supersession. Prune excess at write time and run bounded expiry cleanup with existing API maintenance facilities and an equivalent immediate expiry check on history reads. No restore action in MVP. Historical values require an individually authorized, auditable reveal. Proposed deletion is immediate hard delete of metadata and all versions in the live database, after a confirmation showing scope and version-history impact. Require typing the current name for environment deletion, protect the last environment, and reject stale counts using its revision. No trash. Already-made backups, WAL and deleted database pages follow operator retention and PostgreSQL handling. Keep body-free Vault audit records for 90 days, including successful authorized reveal and export, attributed to the actual human; record them before disclosure. History and Vault audit readers remain human-only. Confirm these policies before implementation.

### REST and realtime

All paths below are relative to `/api/projects/:projectId/vault`. Return metadata DTOs by explicit selection. Listings and history include no value, nonce, tag, ciphertext or length derived from value. Use bounded cursors on metadata/history/activity and keep filtering scoped to this module.

| Method and path | Behavior |
|---|---|
| `GET /environments`, `POST /environments` | List environments and create a named environment. |
| `PATCH /environments/:envId`, `DELETE /environments/:envId` | Rename or confirm deletion with revision. |
| `GET /secrets` | List/filter by variable name and optional environment. |
| `POST /environments/:envId/secrets`, `PATCH /environments/:envId/secrets/:secretId`, `DELETE /environments/:envId/secrets/:secretId` | Create, rename/update or confirm deletion. Values only in bounded request bodies. |
| `GET /environments/:envId/secrets/:secretId/versions`, `GET /activity` | Version metadata and private Vault audit. |
| `POST /environments/:envId/secrets/:secretId/reveal` | Return the explicitly requested current or historical version. Copy invokes this when needed and uses the browser clipboard on explicit action. |
| `POST /environments/:envId/import/preview`, `POST /environments/:envId/import/apply` | Validate text, preview name conflicts and atomically apply a reviewed selection. |
| `POST /environments/:envId/export` | Download either one plaintext `.env` or one names-only `.env.example` as an attachment. |

Proposed freshness policy for plaintext bulk export is a database-backed session created within 15 minutes, using server time and session creation rather than rolling refresh. Reuse email/password, Google and GitHub sign-in with a safe same-application return and without signing the user out to start the flow. Bind reauthentication to the same human and preserve the existing session on cancellation or failure. Require another explicit download click after sign-in. Verify that every supported login path establishes a fresh session for the same human, including OAuth providers able to reuse their own SSO session. This is session freshness and may not force provider credential entry. Ordinary reveal/copy, history and names-only export use the current valid session. A recent sign-in reduces the bulk export opportunity from an unattended session at the cost of a sign-in detour. A short-lived authenticated export grant would need a separate proof and credential flow. Without freshness, a typed or click confirmation describes impact but does not prove recent sign-in.

Reuse human-authenticated Socket.IO, scoped delivery checks and the existing revocation fence. Use a dedicated Vault invalidation event for current humans opted into Vault on the subscribed project. Payload contains no environment or secret metadata, actor data or cryptographic material. On authorized delivery refresh Vault metadata. On project/session loss unsubscribe, clear all Vault caches and abort or discard pending plaintext responses. Reconcile on reconnect, focus and bounded foreground revalidation while viewing Vault. No Yjs, Hocuspocus, plaintext broadcasts or realtime replay.

### Dotenv import and export

- Choose Node 26 `util.parseEnv` as the value parser. It returns a map and collapses duplicate keys, so frame and validate logical assignments through a small strict scanner with quote state and line locations. Parse each complete record separately with `parseEnv` and require one expected name. Reject ignored/malformed lines and unterminated quotes. Support optional `export`, blank/comment lines, UTF-8 BOM, CRLF line boundaries, conventional names `^[A-Za-z_][A-Za-z0-9_]*$`, empty strings, quoted hash characters and quoted multiline values. Confirm the pinned runtime’s escape and whitespace behavior with fixtures. An isolated planning probe verified duplicate last-wins and quoted multiline behavior. No expansion, interpolation, shell evaluation or mutation of process environment. Use Map or own-key handling for reserved JS property names.
- Preview takes pasted or locally read file text via bounded JSON. The server returns names, line positions, duplicates and create/skip/replace conflicts, without values. Repeated names in the file require explicit selection of the occurrence or skipping the key. Existing names default to **keep**. A short-lived opaque authenticated preview token binds actor/session, project/environment, environment revision and a keyed digest of the submitted text. Apply re-sends source and the token plus explicit per-conflict choices, checks token, re-parses and recomputes scoped conflicts under lock. On change or expiry rerun preview. Persist neither the uploaded file nor plaintext staging in PostgreSQL, ObjectStorage or disk.
- Serialize names in deterministic order. For each value choose an unquoted or supported quoted representation only if parsing the emitted assignment gives the exact original value and name; verify the completed output too. Reject values that cannot be represented losslessly in the supported dotenv dialect at create/edit/import with a specific safe code. Record representability edge cases in preview and help text, including values combining both quote types with multiline content. Export example as `NAME=` lines using metadata only. Proposed starting bounds are 20 environments/project, 250 variables/environment, 4 KiB UTF-8/value and 256 KiB raw import text, with an explicitly sized JSON parser allowing escaping overhead and an export ceiling sufficient for the maximum allowed environment. Validate bounds before encryption and inside the locked quota check. Commit activity only after all export values authenticate and serialize. Within the authorized live operation, recheck freshness and the session before committing the disclosure event.
- Use fixed safe attachment filenames and authenticated, bounded binary/text responses with no-store. Warn at download that `.env` contains plaintext, may persist in downloads/backups, should be kept out of Git and shared channels, and should be read using a dotenv parser rather than sourced as shell code. The browser and operating system control downloaded files and clipboard history after disclosure.

### Frontend and visual checkpoint

Use [the Vault reference](../docs/design/vault.webp) as the visual source. Preserve the workspace shell, cream paper toolbar, environment filters, name search, masked rows, detail paper with actor attribution, and mint import/export panel. Reuse `Paper`, `Button`, existing dialog/input patterns and `styles/tokens.css`. Use a constant mask without revealing length. The reference’s combined **All** view is a list filter. Export and import require selecting one environment. Equal membership means no owner label or privileged control. Include a concise encryption and human-access notice with accurate server-side wording.

On wide screens keep list and detail beside each other. On 390 px use wrap/scroll for environment controls, a readable stacked secret list and an accessible detail dialog or sheet. Provide visible focus, readable contrast, reduced motion, keyboard CRUD/import/export, restore focus after dialogs, and announced validation and copy outcomes without announcing secret text. Cover loading, no results, empty environment, unavailable key, stale update, access loss and generic server failure.

Add a DEV-only component gallery plus a fixture-backed Vault workspace preview with fictional data and representative failure states. Capture screenshots at 1440 px and 390 px, compare with the reference and record the checkpoint before live integration. Keep the fixture source out of production routes and bundles. Use React Query for authorized metadata only. For plaintext use direct no-store requests and component-local transient state, including edit inputs and import source. Clear on hide, selection/scope change, modal close, completion, navigation, logout, access loss and page restoration from the back/forward cache. Auto-hide a revealed value after a proposed 30 seconds and hide when the document becomes hidden. Abort in-flight requests and ignore late completions for superseded scope. Do not put plaintext into React Query mutation variables, router loader state, Zustand, persistence, DOM data attributes or error reporting. Revoke any temporary download URL after browser handoff. Browser memory cleanup is best effort.

## Dependencies and cost

No new runtime package, service or paid call proposed. Use existing Node, PostgreSQL, Drizzle, Express, Better Auth, Zod, Socket.IO, React Query and browser APIs. If the dotenv spike exposes a need for a direct dependency or broadens the on-disk format, bring that decision back before adding it.

## Implementation steps

- [x] 1. Resolve approval questions, mark the plan and index approved, and validate dotenv framing/lossless serialization, fresh session behavior and revocation lock ordering with synthetic data. Document reviewed crypto and key recovery design.
- [x] 2. Build gallery components and fixture preview under `apps/web/src/features/vault`. Capture and review 1440 px and 390 px screenshots before wiring live data.
- [x] 3. Add `packages/contracts/src/vault.ts`, `apps/api/src/db/schema/vault.ts`, the migration, default provisioning and Vault crypto/configuration. Verify clean and upgrade migrations, constraints and malformed key behavior in disposable environments. Update the living data model.
- [x] 4. Add Vault policy, services and REST in `apps/api/src/vault`, wire the HTTP mount, maintenance, audit/receipts and post-commit human Socket.IO invalidation. Verify permissions, collisions, atomicity, conflicts, cleanup and revocation with real PostgreSQL and independent clients.
- [x] 5. Connect the live Vault route and metadata cache. Verify all masked, reveal, edit, import, export, history and deletion flows. Document provisioning, supported dotenv grammar, plaintext download handling and protected restore. Run live desktop and mobile checks with fictional values.
- [x] 6. Finish regression and restore verification, compare production bundle and network contents with the privacy boundary, stop temporary processes, and record evidence, deviations, costs and user acceptance in the plan/index. Record the roadmap milestone once verified.

## Acceptance and verification

- When a current human uses a valid session, the Vault provides equal CRUD and history access, seeds Development exactly once for new and migrated projects, and supports name filtering and explicit masked value access. A nonmember, cross-project ID, nonhuman actor, revoked or expired session cannot receive listings, counts, history, values or events. Test direct services, REST and sockets with independent identities and revocation races, including pending disclosure and reconnect.
- When a value is updated, a new encrypted history row, current pointer, receipt and audit attribution commit atomically. Test concurrent edits, stale revisions, concurrent import/delete, last-environment races, transient failure/rollback, retry replay and retention expiry/pruning. Test database constraints against mismatched project/environment references.
- When ciphertext, nonce, tag or AAD context is altered or moved to another version, decrypt fails closed with no plaintext. Test the same value encrypted twice, forced nonce collision, authenticated empty value, malformed envelopes, unavailable/wrong keys, restore under the matching separately protected key and failure under missing/wrong keys. Verify that the same restored data remains readable and that key state is never auto-replaced.
- When dotenv text includes comments, empties, quoting, multiline content or literals resembling shell expansions, import and export round-trip within the documented dialect without producing a side effect. Check repeated names in one file, existing conflicts, skip defaults, explicit replacement, a stale or altered preview, filename safety, export partial-failure denial, and names-only output with no values. Verify recent sign-in across supported auth methods if approved.
- Inspect response headers, API listing/history payloads, raw synthetic database rows, audit/receipt payloads, generic activity and projections, logs, websocket messages, browser storage, React Query cache and production assets for secret leakage. Verify the clipboard/download actions and that access loss, hide, tab navigation and logout clear transient values. Use the fixture screenshots and live checks at 1440 px and 390 px with keyboard, focus, contrast and reduced motion.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, scoped formatting checks, proposed `pnpm test:vault` and existing `pnpm test:auth`, `test:projects`, `test:tasks`, `test:chat`, `test:files`, `test:documents`, `test:collab` and `test:canvas` with disposable PostgreSQL where required. Exercise migration generation, clean/upgrade apply and isolated restore using synthetic data, and verify any temporary server ports are released. No personal credentials or paid model calls.

## Risks and open questions

The user approved permanent deletion by any current human member with confirmation for variables, typed confirmation for environments, and an invariant that at least one environment remains. Database backups can retain deleted ciphertext. The user approved retention of up to ten past encrypted versions for at most 30 days after replacement and 90 days of private, value-free audit. Plaintext bulk export requires authentication within 15 minutes. Use existing email/password, Google and GitHub methods and preserve the current session on cancellation or failure. Individual reveal, copy and names-only export require a valid session. Keep all Vault data outside AI and MCP.

The user accepted the MVP preview before live integration and requested row-level reveal and copy beside masked values. The sidebar keeps both actions. Use disposable PostgreSQL and synthetic data. Neon migration and GitHub push require separate approval.

## Result (close-out)

### Implemented

- Reused the accepted Looseleaf workspace and added individual reveal and copy controls beside masked values. The sidebar still supports reveal, copy and version history. The [DEV preview](../docs/design/verification/vault-preview-desktop.webp) remains fixture-backed. See the live checks at [1440 px](../docs/design/verification/vault-live-desktop.webp) and [390 px](../docs/design/verification/vault-live-mobile.webp).
- Enabled human-only REST and scoped, payload-free Socket.IO invalidations. Shared the same live UI parts with development fixtures. The deployed build excludes the fixture source and simulated sign-in action.
- Added migration `0007`, scoped encrypted versions, default environment seeding, key identity and nonce reservations, private audit, retention cleanup and mutation receipts. Updated the data model and operator guide. Provisioned a mode-0600 development key outside Git and used it only against disposable PostgreSQL during verification.
- Password reauthentication proves the current human’s password for the requested export. Google and GitHub use a same-account OAuth flow. The export dialogue stays open and the user explicitly retries the download after provider authentication.

### Verification and deviations

- `pnpm test:vault` passed seven tests, including ciphertext and tag tampering, key/file failures, forced nonce collision and rollback, scoped REST/service authorization and revocation, concurrency, expiry pruning, dotenv conflict checks, recent-export authorization and payload-free authorized realtime. Google and GitHub ran with mocked providers and real Better Auth sessions. Live provider endpoints were not contacted.
- The eight existing API suites passed 52 tests and the web Canvas suite passed six. Lint, typecheck, build, scoped formatting/whitespace checks and offline Drizzle generation passed. The production web build contained no sampled fixture markers.
- Applied migrations on two clean disposable databases and verified `0007` against a separate `0000–0006` replay with a seeded project. The backfill preserved the project and added one Development environment. An isolated database dump and restore decrypted with the separately protected matching key and rejected a wrong key.
- Chromium at 1440 px and 390 px passed live synthetic variable creation, masked row reveal/hide/copy, import conflict defaults, reload persistence and password-gated bulk export. No viewport overflow or browser exceptions were observed. The development gallery and fixture flows were verified at the preview checkpoint. Chromium may normalize the leading dot on a browser-managed blob download. The API supplies the correct attachment filenames.
- REST consolidates writes into a validated `POST /changes` command and exposes one metadata snapshot. History, reveal, preview and export remain dedicated endpoints. The scoped current-version FK is deferred in migration SQL. PostgreSQL truncates several generated constraint names, and fresh apply and upgrade succeeded.
- Before the Neon step: no deployment, GitHub push or service spend. The Neon migration was authorized separately and is recorded below. A live-provider smoke check, deployment and GitHub push remain pending.

### Neon development migration (2026-12-19)

The user separately approved applying `0007` to the Neon ProBu development database (`neondb`, PostgreSQL 18.7, direct connection). No service spend, deployment or GitHub push occurred.

**Before.** The ledger held seven rows whose SHA-256 hashes matched committed `0000`–`0006` exactly, and no `vault_*` table existed. No API or cleanup worker was running. A paired backup was taken in the private backup directory outside the repository (mode 0700): a `pg_dump --format=custom` of Neon and a tar of private storage (17 files). A strict `pg_restore --exit-on-error` into an isolated scratch PostgreSQL 18.7 produced identical row counts, identical per-table content hashes for all 36 tables, 392 constraints, 96 indexes and an identical private-file fingerprint. The Vault key was copied byte-for-byte to a separate read-only recovery location (`cmp` verified). The key was not regenerated and no key value was printed. `PROBU_VAULT_KEY_FILE` was added to the gitignored `apps/api/.env`. The key copy is on the same host, so an off-host copy remains the user's action.

**Apply.** `pnpm db:migrate` added ledger row 8 with the hash of `0007_hard_fabian_cortez.sql`. The live catalog (899 column, constraint and index entries) is identical to a clean replay of all eight migrations. It includes seven Vault tables, 71 Vault constraints (all validated), 17 Vault indexes and the deferred scoped current-version FK. All 36 earlier tables were content-identical to the pre-migration backup before and after the functional run. The only additions are three seeded Development environments (one per project, as designed) and five nonce reservations.

**Functional run against Neon.** A temporary API ran on loopback port 3099 with the real key. Synthetic users (`@example.test`, random passwords and random plaintext markers generated at runtime) exercised the app over HTTP. The run recorded 94 checks, including nine corrected reruns. 91 passed. Three first-run checks failed because of errors in the temporary script, not the product: the stale-session export check wrongly expected a 403 after a correct password (a correct password counts as recent-authentication proof), and `deleteVariable` (two checks) omitted the required `confirmed: true`. The corrected reruns of those checks passed, so no check is outstanding. Verified:

- Encrypted storage: raw rows are format 1 with 12-byte nonces and 16-byte tags, the ciphertext contains no plaintext, and snapshot, history, activity and receipt rows carry no values or variable names. Replays with the same operation id were idempotent, and a changed payload returned 409.
- Version history and concurrency: two simultaneous updates produced 204 and 409, history listed v2 and v1, and individual reveal returned `private, no-store` with no ETag.
- Environments: create, case-insensitive duplicate rejection, rename, wrong-name delete 409, exact-name delete 204 with cascade of variables and encrypted history, and refusal to delete the last environment.
- Import and export: preview flagged conflicts without values, altered text returned 409, selected-line apply worked, names-only export had no values, and plaintext export succeeded with a fresh session and password. It returned 403 for a 16-minute-old session without a password and for a wrong password, and the session survived. A correct password on the old session succeeded.
- Authorization: unauthenticated 401, cross-origin 403, non-member 404 on all seven endpoints with no Vault metadata in the body. A teammate member could read and reveal, and a departed member was denied immediately. Permanent variable deletion removed its encrypted versions and the history became unrevealable.
- Persistence: after an API restart, variables, both versions, history and plaintext export round-tripped.
- Fail closed: with a missing key file and with a wrong key, Vault snapshot, reveal and write returned 503 and disclosed nothing, other modules kept working, and the stored key identity and nonce count were unchanged.
- Existing modules: project, tasks, Chat, Documents and Canvas endpoints returned 200 for the synthetic project. The prior suites passed on fresh disposable databases: Auth 16, Projects 5, Tasks 2, Chat 2, Files 15, Documents 4, Collaboration 6, Canvas API 2 plus web 6, and Vault 7.

**Secret hygiene.** Plaintext markers, synthetic passwords and the key in raw, hex, base64 and base64url forms were absent from a full plain-text dump of the Neon database (including hex-encoded `bytea` forms), all API logs from the four runs and the two recovery runs, all 438 tracked and untracked non-ignored repository files, the production web bundle (62 files) and the five Vault verification screenshots. The only match for server environment names was Better Auth's client-library accessor for variable names in the existing bundle, with no values. `apps/api/.env` is ignored and untracked, and no history entry adds a key path to a tracked file. The key stays outside the repository.

**Recovery drill.** A dump of the live Neon database was restored into an isolated scratch database and served by an isolated API with a temporary file directory. With the correct key, both versions decrypted and plaintext export round-tripped. With a wrong key, everything failed closed (503). Because the restore used the original key lineage, nonce reservations carried over; the disaster-recovery rule in the README (stop the original writer and account for discarded-timeline nonces before reopening writes) still applies to a real recovery.

**Cleanup.** The synthetic project and users were removed in one transaction using FK-ordered deletion restricted to their recorded ids. Neon returned to three projects and six users, and all 36 earlier tables matched the pre-migration backup again. Vault nonce reservations (5) and the key identity row persist by design. Private storage was unchanged (same fingerprint). Temporary servers, the scratch cluster, scratch files, logs and verification scripts were removed. Preserved: all database backups, including a post-migration dump, the key recovery copy, the primary key and private storage.

**Deviations and limitations.** The temporary verification scripts were not kept. They were throwaway and needed Neon credentials. Live Google and GitHub reauthentication against the real providers remains pending. The user has since accepted the manual flow (see the acceptance section). Repo-wide `pnpm format:check` reports 98 files that Plan 18 did not touch. A Prettier miss in `apps/api/src/projects/service.ts` (caused by Plan 18) was fixed. Nothing was pushed to GitHub at that point.

**Status.** Implementation and Neon migration are complete and verified. The user accepted Plan 18 on 2026-12-19.

### Acceptance and final close-out (2026-12-19)

- **User acceptance.** The user manually exercised the Vault and accepted Plan 18. The user did not itemise individual steps, so this record does not claim per-step outcomes beyond that acceptance. The pending items in the last bullet are not covered by it.
- **Final repository checks (after removing the temporary verification scripts).** `pnpm lint`, `pnpm typecheck` and `pnpm build` passed, scoped Prettier and `git diff --check` passed, and offline `pnpm db:generate` reported no schema changes. The only source change since the test runs was Prettier formatting in `apps/api/src/projects/service.ts`. The database-backed suites were not rerun afterwards because the disposable PostgreSQL had been removed.
- **Commit review.** The commit holds 45 files with none larger than 1 MB. A content scan of all 45 for the Vault key (raw, hex, base64, base64url), every value in `apps/api/.env` and its database credentials found nothing except the public loopback `BETTER_AUTH_URL`, which is already documented. Not committed: `apps/api/.env`, key files, database dumps, file archives, private-storage objects, build output and the backups under `~/.local/share/probu-backups/`. The only key reference in the repository is the placeholder `PROBU_VAULT_KEY_FILE=` in `.env.example`.
- **Still pending, not verified.** Live Google and GitHub reauthentication against the real providers (only mocked providers were tested). Hosted or Funnel deployment (Vault is disabled in remote mode). An off-host copy of the key recovery file. A recovery drill using an off-host key copy.

**Lesson.** A temporary verification script that expects behavior from memory can fail on correct product behavior (a correct password counts as recent-authentication proof). Read the service before encoding an expectation, and keep the first-run failures in the record.

## What we learned

The Node parser collapses duplicate definitions, so dotenv framing preserves occurrences before calling it. A PostgreSQL test set a timestamp without time zone from a timestamptz expression and exposed the need to use UTC explicitly for Better Auth session dates. Use synthetic proof requests and provider mocks to verify same-account OAuth without live credentials.
