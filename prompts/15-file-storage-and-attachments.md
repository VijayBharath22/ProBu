# 15 · File Storage and Attachments

Status: done

**Request**

> Proceed to planning Plan 15 — File Storage and Attachments.
>
> The performance architecture audit is accepted. Defer comprehensive performance optimization until after the functional MVP, as recorded in the living roadmap.
>
> Our current priority remains completing the core workspace, MCP integration and AI agent collaboration.
>
> Read the existing architecture specifications, product requirements, data model, roadmap, completed plans and Chat implementation before preparing Plan 15.
>
> **Objective**
>
> Build a reusable, secure file storage foundation that initially enables real Chat attachments and can subsequently support Documents, Canvas, Tasks, project resources, MCP and AI/RAG.
>
> **Architecture**
>
> - Evaluate a provider-independent object storage abstraction.
> - Prefer S3-compatible storage where appropriate.
> - Evaluate Cloudflare R2, Azure Blob Storage, local filesystem storage and self-hosted alternatives.
> - Do not finalize a cloud provider without considering cost, billing requirements, student benefits and deployment constraints.
> - Preserve our no-mandatory-paid-services principle.
> - Store file metadata and authorization relationships in PostgreSQL.
> - Store actual file contents outside PostgreSQL.
> - Avoid coupling individual features directly to storage-provider SDKs.
>
> **Initial functionality**
>
> - Upload and download Chat attachments.
> - Support multiple attachments where appropriate.
> - Display filenames, file sizes, file types and image previews.
> - Provide upload progress, cancellation, retry and failure states.
> - Define configurable file size limits, quotas and permitted file types.
> - Handle attachment deletion, abandoned uploads and orphaned object cleanup.
> - Preserve the existing Looseleaf interface.
>
> **Security and privacy**
>
> - All files must be private by default.
> - Enforce project membership and conversation-specific authorization.
> - Preserve immediate access revocation when a user loses membership or conversation access.
> - Prevent unauthorized downloads, object enumeration and cross-project access.
> - Validate filenames, content types and file sizes.
> - Prevent path traversal, unsafe inline rendering and executable upload risks.
> - Private DM and human-only channel attachments must never become accessible to AI, MCP or RAG.
> - Vault content remains completely separate.
> - Evaluate authenticated downloads versus short-lived signed URLs, including their revocation limitations.
> - Do not expose storage credentials to browsers or agents.
>
> **Performance architecture**
>
> Follow the boundaries established in the recent performance audit.
>
> - Keep file transfer and provider operations outside database write transactions.
> - Avoid long project-level locks.
> - Use short, atomic metadata transactions.
> - Avoid unnecessary sequential database round trips.
> - Use scoped realtime notifications.
> - Keep REST, future MCP and built-in AI integrations on shared authorized application services.
>
> **Future compatibility**
>
> Design the foundation so that future modules can reuse it without prematurely implementing them.
>
> Consider:
>
> - Tiptap document images.
> - Excalidraw assets.
> - Task attachments.
> - Project resources.
> - Authorized MCP file operations.
> - Background text extraction and RAG indexing.
> - File export and project backup.
>
> Do not implement these future integrations yet.
>
> **Planning requirements**
>
> Prepare Plan 15 using our existing plan template.
>
> Include:
>
> 1. Current implementation findings.
> 2. Storage provider comparison and recommendation.
> 3. Proposed data model.
> 4. Upload and download lifecycle.
> 5. Authorization and privacy model.
> 6. API contracts.
> 7. Frontend integration.
> 8. Failure handling and cleanup.
> 9. Testing and verification.
> 10. Costs, account prerequisites and open decisions.
>
> Keep the implementation scope appropriate for the MVP. Do not overengineer the storage system.
>
> Stop for approval before implementation. Do not push to GitHub.

## Goal and scope

Deliver Chat attachments for [CHAT-05 and RES-01/03/04](../docs/product/requirements.md) in the [hackathon-ready core milestone](../docs/product/roadmap.md). Authorized humans can send multiple files with or without a caption, preview supported images, download originals and remove their own attachments. The core works on private disk storage without a cloud account or AI configuration. A standalone Resources library, resumable transfer, document and canvas integration, agent file tools, extraction, indexing and archive formats remain separate work. The accepted performance deferral remains in effect.

## Context and decisions

- [Plan 08](08-chat-refinement.md) established the Looseleaf Chat presentation. [Plan 09](09-database-foundation.md) established additive Drizzle migrations and separate app and migration connections. [Plan 12](12-projects-membership-and-authorization.md) established equal humans, current membership and neutral absence errors. [Plan 13](13-persistent-tasks-and-realtime.md) established post-commit invalidations and reconnect reconciliation. [Plan 14](14-persistent-chat-and-realtime.md) added persistent Chat, message versioning and submission IDs. [Plan 14.1](14.1-remote-testing-with-tailscale-funnel.md) serves the built app and API through one HTTPS origin.
- [Chat policy](../apps/api/src/chat/policy.ts) checks current project membership and requires both DM participants to remain members. [Chat service](../apps/api/src/chat/service.ts) reads compound projections in repeatable-read transactions and uses the project lock for existing writes. The [schema](../apps/api/src/db/schema/chat.ts) requires a nonempty live message body and retains deletion tombstones. [Contracts](../packages/contracts/src/chat.ts) and live history have no attachment fields. The [composer](../apps/web/src/features/chat/conversation.tsx) has a disabled paperclip. The [file card](../apps/web/src/features/chat/message-content.tsx) supplies preview styling. Live conversation details currently show real shared links. Preserve the [Chat visual reference](../docs/design/chat.webp) and use real attachment records in live Chat.
- Reviewed the installed Node 26 line, Express 5.3.0, Better Auth 1.7.30, Drizzle 0.45.4, Zod 4.6.7, Socket.IO 4.8.3, TanStack Query 5.108.0 and Axios 1.22.0. The [technology specification](../docs/architecture/tech-stack.md#file-storage-and-backup) approves local filesystem and optional S3 compatibility through AWS SDK v3. The [data model](../docs/architecture/data-model.md#chat) records Chat scope keys and privacy invariants.

### Storage options and recommendation

| Option                         | Cost, prerequisites and deployment fit                                                                                                                                                                                                                                                                                                            | Proposed decision                                                                                                                                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Private filesystem             | No incremental service fee on existing hardware. Needs a persistent volume, private OS permissions, free disk space and coordinated backups. Suitable for one API instance. Ephemeral cloud disks are unsuitable.                                                                                                                                 | Ship first. Use separate roots for local and remote test environments.                                                                                                                                                                                                                                            |
| Cloudflare R2 Standard         | Includes 10 GB-month, 1 million Class A and 10 million Class B operations monthly, with free internet egress from R2. Requires an R2 subscription and checkout. Overage is billable. The announced Standard storage rate rises from $0.015 to $0.0185 per GB-month for new subscriptions starting January 2027. API host bandwidth still matters. | Preferred cloud candidate through S3. Confirm payment method, billing controls, region and host fit before activation. [Pricing](https://developers.cloudflare.com/r2/pricing/) · [Subscription setup](https://developers.cloudflare.com/r2/get-started/)                                                         |
| Azure Blob Storage             | Azure for Students advertises $100 credit for 12 months without a credit card. The roadmap records an active subscription and reserves the credit for deployment. Storage, requests and data transfer depend on region and tier. Blob uses its own API and identity model.                                                                        | Revisit if Azure hosts the API or R2 billing is unsuitable. Estimate Hot/LRS usage in the candidate region and confirm credit, expiry and spending controls. [Student offer](https://azure.microsoft.com/en-us/free/students/) · [Blob pricing](https://azure.microsoft.com/en-us/pricing/details/storage/blobs/) |
| Self-hosted S3, such as Garage | Can run on owned hardware without a storage provider bill. Adds a service to patch, monitor and restore. A server on the same laptop shares its failure domain. S3 compatibility varies by operation and client.                                                                                                                                  | Defer until there is demand for shared object storage. Smoke-test the necessary operations before declaring compatibility. [Garage S3 compatibility](https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/)                                                                             |

Use a small backend storage interface for immutable writes from a bounded stream, streamed reads and idempotent deletion. Use opaque server-generated keys and normalize storage errors behind the adapter. Keep paths, SDKs, bucket settings and credentials out of feature code. Implement the filesystem adapter only in this plan and reuse its contract tests for a future S3 adapter. Final cloud selection and provisioning remain open. GitHub Student Developer Pack offers and eligibility are account-specific. [GitHub offer terms](https://docs.github.com/en/education/about-github-education/github-education-for-students/github-terms-and-conditions-for-the-student-developer-pack)

## Design

### Data and migration

| Proposed data      | Purpose and constraints                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| stored_files       | Stable UUID, project, uploader, client upload UUID, normalized display name, declared/verified size, verified MIME and original SHA-256, generated original/preview keys and preview size. Lifecycle states are reserved, uploading, ready, attached, purging and purged. Store expiry, timestamps and bounded cleanup retry fields. Enforce unique storage keys and unique operation ID per project/uploader. |
| chat_file_bindings | One binding per file, scoped by composite foreign keys to its project and conversation and, once consumed, its message. Drafts have no message or position. Attached rows have a unique position within the message. A ready file can be consumed once.                                                                                                                                                        |
| file_usage         | Small quota ledger keyed by project/uploader to reserve pending bytes and draft slots atomically. Keep bytes charged until confirmed purge. Admission depends on the caller’s quota so usage responses do not reveal another member’s private attachments.                                                                                                                                                     |
| chat_messages      | Add attachment count defaulting to zero and a nullable attachment-aware send fingerprint for idempotency. Allow a blank live body only with at least one attachment. Maintain count with binding changes in the same transaction. Tombstones have no live attachments.                                                                                                                                         |

Add indexes for message projection, uploader drafts and cleanup. Existing text messages need only additive defaults. Legacy submissions preserve their replay behavior. Document the implemented schema, migration and service rules in the data model after verification. A storage-root change is an explicit operator migration with byte verification. Opening an empty root must not silently discard access to existing files.

### Upload and send

1. **Reserve.** A same-origin authenticated JSON request checks project and conversation access, name, type, size and quota. In one short transaction reserve usage and insert the file and Chat binding. Use a client upload UUID for idempotency. Return a scoped draft ID and expiry. Reserve preview space when applicable.
2. **Transfer.** Authenticate the raw-byte PUT and claim the reserved draft before processing its body. Reject concurrent claims, compressed bodies and known length mismatches. Meter actual bytes against the reserved size and configured maximum, even without a trustworthy Content-Length. Hash while streaming into a private temporary file on the intended volume. Bound duration, memory, disk and concurrent writers. Propagate cancellation and client disconnects.
3. **Validate and finalize.** Validate extension and bytes against the allowlist. Require valid UTF-8 and reject binary/NUL text. Check PDF signature and serve PDF only as a download. Check raster signatures before bounded decoding, reject animation and corrupt input, and generate a small re-encoded WebP preview with metadata removed. Keep original bytes intact. Stage and promote verified objects outside the DB. In a short conditional transaction recheck the current human session and conversation access and mark ready only if the claim is valid. Use a draft status query after an uncertain response.
4. **Attach.** Extend Chat send with ordered ready file IDs. Verify uploader, scope, uniqueness, expiry and combined size. In the existing Chat transaction, check replay before checking whether the draft was already consumed, claim the batch with set-based SQL, insert the message and bind the files atomically. A replay of the original attachment-aware submission returns the original receipt even after a later removal. A changed payload under the same submission ID conflicts. The existing Chat project lock still governs membership and sequencing here. File byte operations, preview generation and cleanup never hold that lock. Use short metadata transactions with current authorization checks and atomic claims for the upload lifecycle. Emit the existing authorized Chat invalidation after commit.
5. **Project history.** Fetch metadata for all attachments in an authorized page with one scoped query. Keep attachment names and bytes out of search, Overview, generalized activity and project-wide events. A quote or existing authorized message snippet can display a generic “Attachment” label for a captionless message.

Proposed configurable defaults are 10 MiB per file, four attachments and 25 MiB total per message, 250 MiB per uploader per project, eight unfinished drafts per uploader/project, and a 24-hour draft expiry. Count generated previews and pending cleanup in quota. Apply separate per-human rate limits, local disk headroom and a small instance concurrency limit. Default allowlist is PNG, JPEG, WebP, PDF, UTF-8 text and Markdown. Hosts may narrow it within the implemented set. Proposed raster bounds are 16 megapixels, one frame and a preview maximum of 1,280 px and 512 KiB. Reject SVG, HTML, scripts, executables, ENV/dotfiles, archives and office containers. Normalize names and bound byte length. Reject traversal, separators, controls and misleading executable extensions. Use server-generated keys in a private root outside the web/static tree, private OS modes and symlink-safe path handling. Validation does not certify a file as malware-free. [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) · [sharp security guidance](https://sharp.pixelplumbing.com/security/)

### Authorization, downloads and revocation

- Authorize the full project, conversation, live message and file relationship on every preview/download request. Both channel kinds require current human project membership. A DM also requires that the caller is a participant and that both participants are current members. Draft status, transfer and cancellation require the owning human. An absent or inaccessible resource gets the same neutral error. All Plan 15 file surfaces are human-only. AI and agents, including AI acting on behalf of a human, receive no access to any attachment here. No generic file resolver, raw key or list operation is exposed.
- Use same-origin authenticated API streaming. Register active transfers before the final authorization check and connect cancellation to current session revocation and membership-loss paths. After commit, abort affected local streams, including both sides of a DM when one participant departs. Also abort matching streams when a message or attachment is removed. Check access again before first bytes if opening storage was delayed. Enforce known session expiry and bounded stream lifetimes. Bytes already transmitted, rendered or held by a client are outside the server’s ability to recall. This plan verifies single-instance revocation.
- Serve originals as an attachment with a safely encoded filename and octet-stream MIME. Only generated raster previews can render inline. Use exact preview MIME, nosniff, private/no-store, no-referrer and no public CDN caching. No signed download or upload links. Short-lived S3/R2 links still allow reuse by a holder after ProBu revokes access, and Azure SAS has separate revocation behavior. Authenticated streaming uses API bandwidth. Range and resumable transfers can be revisited when needed. [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) · [S3 signed URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) · [Azure SAS revocation](https://learn.microsoft.com/en-us/rest/api/storageservices/create-user-delegation-sas)

### API contracts

All paths below are relative to **/api/projects/:projectId/chat/conversations/:id**. Use shared Zod contracts for structured requests and responses. Keep the existing session, origin and rate controls. Route the raw body through a metered stream, outside whole-body parsing.

| Method and path                                                    | Contract                                                                                                                                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET /upload-policy                                                 | Authorized effective type and size limits. No usage counts.                                                                                                                                      |
| POST /uploads                                                      | Upload UUID, filename, declared size and optional browser MIME → draft ID, state and expiry. Same operation and metadata returns current state. Changed metadata conflicts.                      |
| PUT /uploads/:fileId/content                                       | Single raw octet-stream body and a ready metadata receipt. Exact metered size. A claimed or terminal attempt cannot be overwritten.                                                              |
| GET /uploads/:fileId                                               | Owner-only status and expiry, plus validated metadata when ready. Recover from uncertain transfer acknowledgement.                                                                               |
| DELETE /uploads/:fileId                                            | Idempotent cancellation for the owner’s unconsumed draft. Physical purge runs separately.                                                                                                        |
| POST /messages and GET /messages                                   | Optional ordered attachment IDs on send. Text-only payloads remain valid. Return the existing send receipt and add attachment ID, filename, size, type and preview availability to live history. |
| GET /messages/:messageId/attachments/:fileId/download and /preview | Authorize parent scope on each streamed request. Preview serves only a verified derivative.                                                                                                      |
| DELETE /messages/:messageId/attachments/:fileId                    | Author-only with expected message version. Commit the change and mark file for purge. Reject removing the last attachment from a blank message. The author can use message deletion.             |

Return unauthenticated 401 and neutral 404 for inaccessible or missing scoped files. Authorize before emitting resource-specific errors. Use existing structured errors for malformed input and version conflicts, 413 for excess bytes, 415 for unsupported format, 429 for quota/rate rejection and 503 for storage failure. Keep untrusted names, paths, digests, credentials and provider errors out of technical logs.

### Frontend and realtime

Enable the live composer paperclip and reuse Looseleaf file-card styling. Show filename, type, size, upload progress, a validation state after bytes transfer, cancel and retry. Upload with bounded concurrency using the installed browser client’s progress and abort support. Keep the caption and successful selections when a sibling upload fails. Support attachment-only sends, and reconcile the optimistic message by the existing submission UUID. Recover draft status before starting a new attempt after an interrupted acknowledgement.

Use accessible download links and lazy thumbnails in history. Preserve keyboard picker and dialog behavior, focus, error recovery and reduced motion. Isolate the queue by viewer/project/conversation and abort or clear UI transfers, previews and cached metadata on scope loss or sign-out. Use existing authorized conversation invalidations after commit. Draft states and cleanup do not broadcast. An individual removal refreshes the affected room without another project-wide event. Reconnect pulls canonical state. Keep attachment IDs and names out of realtime payloads.

### Failures, concurrency and cleanup

- Record generated temporary and final keys before writing bytes. Give each reservation one exclusive write attempt and use a fresh UUID after confirmed failure/cancellation. Conditional state changes prevent late finalize from reviving a cancelled draft. If send fails, ready drafts remain usable until expiry. Missing stored objects produce a recoverable attachment-unavailable state.
- Remove access in PostgreSQL before purging bytes. Deleting a message marks all its files for purge and preserves its minimal tombstone. Preserve restricted deletion attribution inside the owning domain. Drop filenames, hashes and keys from purged records when no longer needed for cleanup or the retry window. Release quota only after deletion is confirmed.
- Use a small bounded startup and periodic pass. Atomically claim expired or cancelled drafts and pending deletions, wait for or abort active local writers, delete artifacts outside the transaction, then mark purge complete. Retry with capped backoff. Test crash gaps before and after file promotion and deletion. Scan old recognized temporary files only within the managed namespace. Report unknown durable objects for operator reconciliation after a grace period and a successful DB comparison. A failed lookup never constitutes proof of orphaning. Do not sweep live referenced objects.
- Keep storage and preview operations outside DB transactions and keep storage outages from breaking text Chat. Bound processing and graceful shutdown. For the initial restore smoke test, pause file writes and cleanup, take paired PostgreSQL and private-volume snapshots, and restore both into an isolated instance. Full recovery automation remains separate.

### Future reuse

Documents and canvas can use stable file IDs and typed bindings for Tiptap images and Excalidraw assets. Tasks and Resources can reuse storage and lifecycle with their own resource policy. REST, future MCP and built-in AI should share authorized file application services, with distinct human/agent actors. A later extraction or RAG service must check live parent eligibility before it reads bytes, queues or retries work, indexes, retrieves or responds. A refusal takes effect immediately even while derivative cleanup is pending. Vault uses separate handling. Portable archives should map authorized stable IDs, checksums and bytes without depending on a provider path. Project-wide archives exclude private DMs and their attachments, and preserve human-only restrictions for authorized human exports. Instance backups remain separately protected.

## Dependencies and cost

Propose one new runtime dependency, **sharp**, for bounded raster validation and generated previews. Verify and pin a patched Node 26-compatible release and target native packages after approval. Confirm deployment size, CPU and memory with synthetic images. Use existing Node streams and the current database, HTTP and testing stack. The filesystem slice requires no cloud SDK, queue service, external scanner or model call. [sharp options](https://sharp.pixelplumbing.com/api-constructor/)

Estimated incremental external spend is ₹0 on owned hardware. Verification needs disposable PostgreSQL and a temporary private root. Actual use needs a persistent private volume with enough headroom. Before optional cloud deployment, confirm account billing/payment requirements, student entitlement and expiry, cost controls, storage location, host streaming limits and recovery. App quotas do not cap provider charges. No provider provisioning, account activation, credit consumption, shared migration or public deployment is part of this review.

## Implementation steps

- [x] 1. Add the storage interface, filesystem adapter and validated settings. Add shared contracts and additive Drizzle schema/migration. Verify private paths and adapter behavior and apply the migration to empty and pre-attachment disposable databases. Update the database model against the resulting implementation.
- [x] 2. Implement reservation, quota admission, stream, validation, preview, status and cancellation. Test authorization, parallel quota claims and failures with isolated PostgreSQL and temporary disk.
- [x] 3. Extend Chat send/replay, history projection, download, preview and deletion. Verify version conflicts, scope constraints, post-commit invalidation and immediate revocation.
- [x] 4. Implement the bounded cleanup pass and paired backup/restore smoke test. Test retries, restart, recovery from partial promotion and deletion, quota release and preservation of live files. Document the private persistent root.
- [x] 5. Wire the Looseleaf composer and file cards. Verify 1440 px and 390 px in separate browser identities using real writes, progress, errors and reconnect.
- [x] 6. Run the checks below and record evidence, deviations and outstanding acceptance. Update the plan and index and record milestone progress only with evidence. An approved shared DB migration or external Funnel check is separate.

Expected changes cover the API files module/config/lifecycle, Chat service/routes and revocation integration, schema/migrations, shared Chat/file contracts, live Chat UI, focused tests, README and database model.

## Acceptance and verification

- Two authorized humans can send PDFs, text and verified images with and without captions. They can preview allowed raster derivatives, reload and download byte-identical originals. Verify old messages, quote excerpts, version conflicts, post-commit updates and no duplicate send after retry.
- Deny unrelated users, wrong project/room/message IDs, nonparticipant DMs, other users’ drafts, agents, expired sessions and removed members. Test new and active transfers on departure, sign-out, session revocation and message/attachment deletion. Verify the other DM participant also loses access on departure. Assert no metadata or key leaks through errors, history, search, Overview, realtime or logs.
- Reject oversized or truncated lengths, unauthorized/origin-invalid uploads, spoofed MIME, executable content, traversal and symlink paths, oversized raster dimensions and invalid previews. Verify no inline original, response headers and private-root static routing denial. Test quota and send/cancel/delete races, write failures and cleanup across restart. Assert no file/provider operations inside DB writes and a batched metadata query per history page.
- Run pnpm lint, pnpm typecheck, pnpm build, focused formatting, git diff --check and pnpm test:chat against disposable PostgreSQL. Use focused Vitest/Supertest cases with real DB and private temp roots. Run relevant auth/project tests when touching revocation. Record actual keyboard, focus, reduced-motion, progress, cancel, retry, loading/error and screenshot evidence at 1440 px and 390 px. Record local and any later approved remote verification separately.

## Risks and open questions

- Approval covers the filesystem-first scope, the preview dependency, initial limits and author-only removal. Blank messages must keep at least one attachment or be deleted. Provider selection, R2 checkout, Azure credit use and public deployment remain open.
- Hosted API proxy limits, native image package size and under-load processing bounds still need actual verification. The first release uses one API instance. Multi-instance transfer cancellation, malware scanning and a larger allowlist can be evaluated when requirements warrant them.
- Plan 14 implementation has recorded verification and its manual acceptance is tracked separately. Plan 15 neither depends on an active Funnel nor changes the accepted performance priorities.

## Result (close-out)

Implementation is complete and locally verified on 2026-12-18. The user then completed the authenticated remote check and **accepted Plan 15 on 2026-12-18**. Status is `done`. External spend was ₹0.

**Automated evidence (isolated PostgreSQL 18 on loopback port 55495, temporary private roots; no development data touched):**

- `pnpm test:files` 15 passed, `test:chat` 2, `test:tasks` 2, `test:projects` 5, `test:auth` 16, and the remote-web unit file 2 passed, each against its own disposable database.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` and Prettier over every changed or new source file all pass. Sixteen Plan 14/15 files were not Prettier-formatted, so they were reformatted (layout only), then every check and suite above was re-run.
- Shared Neon database, as reported by the previous session and not re-run here: migration `0004` was applied once, both endpoints matched all five migration hashes, and row fingerprints across 12 pre-existing tables matched their pre-migration values. This session re-confirmed that a drift check on the pre-existing schema reports "No schema changes, nothing to migrate".
- Stalled-upload cancellation, revocation and active-download revocation cases are in the `test:files` suite (previous session fixes, re-run green here).

**Browser evidence (Chromium via Playwright, two separate sign-ins: 1440 px desktop and 390 px mobile with reduced motion, real API and database):** keyboard-opened file picker, multi-file upload and send, live receipt on the other identity, image preview dialog, no horizontal overflow at 390 px, byte-identical original download, reload, invalid-image rejection (415) with Remove, cancel mid-transfer (DELETE 204), forced 415 then Retry then Send with caption, and no page errors. Screenshots are in the temporary evidence directory (`desktop-chat`, `desktop-upload-error`, `mobile-chat`, `mobile-preview`, `mobile-upload-progress`, `mobile-retry-ready`).

**Defect found and fixed (duplicate uploads for one draft):** `retryItem` in `use-attachments.ts` (a) let a double-click start two reservations for the same queue item, and (b) abandoned the old server reservation, which kept counting against the 8-draft quota until the 24-hour expiry. Retry now acts only on a failed item, allows one retry in flight per item, and cancels the stale reservation before reserving again. Verified in the browser: a double-click on Retry produced exactly one `POST /uploads` and exactly one `DELETE` of the stale draft.

**Paired backup and restore (isolated cluster):** `pg_dump --format=custom` of the browser database plus a tar of the 0700 storage directory, restored with `pg_restore --exit-on-error` into an empty database and a separate 0700 directory. The restored database matched the source on file, binding, message and user counts and on a state/checksum fingerprint. All 19 ready or attached originals matched their recorded size and SHA-256. An isolated API on the restored pair served originals and a WebP preview byte-identical to the source API, and the restored PDF matched the known literal bytes. Unauthenticated access returned 401. The restore database and test API were removed afterwards.

**Remote (Funnel), unauthenticated only:** `pnpm remote:status` reported the app active and a public binding present. Over Funnel, the root returned 200, an unauthenticated upload-policy request returned 401 with `no-store`, and an unauthenticated reservation `POST` returned 403. No authenticated remote write was made, because that needs your sign-in and would write to the shared Neon database and private volume.

**Deviations and limitations:**

- The backup was taken with the isolated API still running (`pg_dump` is a consistent snapshot and the file checksums confirm paired consistency), not with the API stopped as the README procedure says. **The requirement stands:** stop the API and its cleanup worker, so no writes occur, before taking a real paired database and filesystem backup (README, "Attachment storage and restore").
- The authenticated remote attachment flow was performed by the user (see Acceptance below), not by the agent.
- On a 390 px screen the draft chip in the composer does not show its "Ready" text, only name and remove. Progress and error states are visible. **Deferred UI polish**, accepted as is.
- The browser script and screenshots live in `/tmp` and are not committed.

## Acceptance (2026-12-18)

- **Authenticated remote check over Tailscale Funnel, performed by the user:** passed. The user reported the attachment flow worked end to end (sign-in, send, download, preview, invalid-file handling). This is the user's report; the agent made no authenticated remote requests and made only the unauthenticated probes recorded above.
- **Accepted:** the user accepted Plan 15.
- **Deferred:** the mobile draft-chip "Ready" label (UI polish). Provider selection, R2, public deployment, malware scanning and a larger allowlist remain open as listed under risks.
- **Cleanup at close-out:** the temporary isolated API, Vite server and PostgreSQL cluster were stopped. The Neon development database and the private file storage directory were preserved. The Funnel deployment was stopped with `pnpm remote:stop`.

## What we learned

- Retry paths need the same concurrency claim as the first attempt: gate on state, allow one in flight, and release the old server reservation before making a new one.
- `prettier --write` needed two passes on one long-line file, so always re-check after writing.
- A paired restore should be verified through the application (sign-in, download, preview), not only through row counts and file listings.
