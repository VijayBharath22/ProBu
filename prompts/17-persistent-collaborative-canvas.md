# 17 · Persistent Collaborative Canvas

Status: done

**Request**

> I have manually reviewed and accepted the Canvas POC on poc/canvas. The complex architecture, URL shortener, freehand drawing and general interaction experience are particularly good.
>
> We are ready to move toward the actual ProBu Canvas implementation.
>
> ## POC decisions
>
> - Approve React Flow as the replacement for our previously proposed Excalidraw engine.
> - Approve the custom structured scene model and sketch-style rendering approach.
> - Retain Perfect Freehand initially.
> - Retain ELK.js subject to reviewing its licensing obligations for our intended open-source distribution.
> - Preserve the current keyboard shortcuts, architecture icons, grouping, drawing, connectors, undo/redo and automatic layout.
> - Approve the narrowly scoped ELK TypeScript compatibility workaround, provided its declarations accurately describe the APIs used.
> - Accept the reported large-selection performance limitation for the MVP. Record it as a future optimization.
>
> Preserve the POC implementation in a local checkpoint commit after reviewing the diff, dependency licenses and test artifacts. Do not merge or push yet.
>
> ## Minor interaction correction
>
> Review the Hand tool behavior. When it is active, dragging over nodes, icons or empty canvas space should pan the canvas without accidentally moving or selecting the underlying elements.
>
> Check temporary keyboard-driven panning and restoration of the previous tool.
>
> Fix any confirmed inconsistency without broadly redesigning the interaction model.
>
> ## Future enhancements
>
> The current database diagram appearance is acceptable for the MVP, but I eventually want richer database diagramming with SQL and DBML import/export, structured relationships and schema-to-diagram conversion.
>
> Record these in the living roadmap alongside:
>
> - Advanced connector editing and reconnection.
> - Additional node templates and architecture icons.
> - Improved database and wireframe components.
> - Presentation mode.
> - Large-selection performance optimization.
> - Further visual and mobile refinements.
>
> Do not implement these additional features now unless necessary for basic usability.
>
> Preserve structured table columns, stable port identifiers, relationship cardinalities and semantic node types so future enhancements can build on the existing scene model.
>
> ## Plan 17 — Persistent Collaborative Canvas
>
> Prepare the actual implementation plan for integrating the accepted Canvas POC into ProBu.
>
> Read AGENTS.md, the requirements, technology specification, data-model.md, roadmap, completed plans, Canvas design reference and POC source.
>
> Cover the following:
>
> ### Canvas management
>
> - Multiple canvases within a project.
> - Create, rename, open, search and delete canvases.
> - Stable direct canvas links.
> - Persistent diagram content and scene metadata.
> - Meaningful human activity attribution.
> - Existing project membership authorization.
> - Per-canvas AI-enabled or Human-only visibility, following the Documents privacy model.
>
> ### Editor integration
>
> Reuse the accepted POC editor and scene model.
>
> Integrate them into the existing ProBu workspace and Canvas design while preserving our Looseleaf visual identity.
>
> Do not rebuild the accepted diagramming engine or unnecessarily change its appearance.
>
> Use the component gallery and development-only preview where appropriate.
>
> ### Persistence and collaboration
>
> Design a reliable PostgreSQL persistence model using Drizzle.
>
> Treat the structured scene as the authoritative representation, independent of React Flow's rendering state.
>
> Evaluate revision-checked operations, scoped element mutations, edit leases and concurrent collaboration strategies using the existing POC applyOps model, Socket.IO infrastructure and relevant lessons from Plan 16.
>
> Recommend the simplest reliable model for small hackathon teams and future human-agent collaboration. Explain the trade-offs before finalizing.
>
> Prevent stale writes, lost updates, duplicate operations and unauthorized access.
>
> Distinguish durable persistence from temporary synchronization and local editor state.
>
> Do not automatically introduce Yjs solely because Documents uses it; evaluate whether Canvas genuinely needs it.
>
> ### Image and attachment support
>
> Include real image insertion in the MVP.
>
> Reuse Plan 15's private ObjectStorage abstraction and the attachment lifecycle patterns established during Plan 16.
>
> Support image uploads, drag and drop, clipboard screenshots, image rendering, movement, resizing and locking.
>
> Store private file references in scene elements rather than image bytes.
>
> Enforce project and canvas authorization, validate image content, handle orphan cleanup and preserve attachment consistency during deletion, undo and redo.
>
> Do not create a separate file storage subsystem.
>
> ### Future MCP compatibility
>
> Preserve validated, semantic, revision-aware scene operations that can eventually allow external coding agents to create and modify diagrams.
>
> Future agents must use authorized application services rather than manipulating browser state or directly overwriting database snapshots.
>
> Do not implement actual MCP endpoints, AI generation or model calls during this plan.
>
> ### Verification
>
> Preserve the meaningful POC interaction verification cases in a maintainable repository location where practical.
>
> Use existing testing infrastructure. Focus on persistence, permissions, concurrent edits, reload and reconnect behavior, images, undo/redo and regression protection.
>
> Measure representative production-build performance. Do not attempt speculative optimization of every large-scene case.
>
> ### Planning deliverables
>
> Create prompts/17-persistent-collaborative-canvas.md using our existing template.
>
> Include proposed schema, REST contracts, scene format and versioning, collaboration strategy, file storage integration, privacy policies, frontend integration, dependencies, licensing, implementation steps and verification.
>
> Update the plan index and proposed technology decisions.
>
> Keep the POC branch separate until the integration strategy is reviewed.
>
> Do not begin application integration, apply migrations or push to GitHub until I approve the implementation plan.

Subsequent direction makes the accepted POC the sole editor reference and accepts the existing Hand behavior for now.

## Goal and scope

A human project member can maintain multiple named canvases, search and open them by stable link, edit the accepted diagram types together and insert private images. Canvas works with zero provider keys. Preserve the POC checkpoint `df0347f` on `poc/canvas`. After approval, branch from the integration base and bring over the reviewed editor and dependencies in an isolated change. Keep fixture/debug entry points development-only. The earlier Canvas mockup has no role in editor acceptance.

## Context and decisions

Plan 12 supplies equal membership, Plan 13 supplies Socket.IO, Plan 15 supplies private storage, and Plan 16 supplies visibility, attachment bindings, commit acknowledgement and revocation patterns. The POC's scene.ts implements atomic add/update/delete/reorder, nested positions, cascading deletion and element versions. Its store keeps snapshots for local undo and commits intermediate drag frames. Its collab.ts simulates a 45-second human lease. These last three behaviors need explicit production boundaries.

| Approach | Small-team trade-off |
|---|---|
| Revision-checked semantic batches against one scene row (recommended) | A gesture commits once. One transaction can validate ports, grouping, order and files. Two concurrent writes from the same revision yield one success and one recoverable conflict, including edits to separate nodes. |
| Per-element concurrency | Allows more disjoint writes, but ordering, parent transforms, incident edges and file references span elements. Requires complete read/write sets and conflict rules. Consider if measured conflicts interrupt work. |
| Exclusive lease | Reduces conflicts but blocks a second editor while the first is idle. Disconnects require expiry, renewal and fencing. A lease alone cannot protect against stale writes. |
| Yjs | Strong fit for simultaneous text in Documents. A graph still needs atomic constraints for cascading deletes, stable ports and private files. Introducing another durable representation and merge policy costs more than it buys for the MVP. |

Proposed default allows everyone to edit. Serialize writes per canvas, with one client batch in flight. On conflict fetch the new scene, retain the pending gesture separately, explain the conflict and allow review/reapply or discard. Never silently resubmit overlapping changes. No continuous pointer stream or offline merge in the MVP. Future agents receive the same conflict and must reread before proposing another batch.

## Design

### Scene and storage

Keep schema version separate from scene revision, element version and metadata version. Start from POC format v1 with stable element IDs, ordered IDs, relative child geometry, semantic kinds, stroke points, table column IDs/types/constraints, edge endpoint IDs and optional port IDs and cardinalities. Add a v2 image kind with fileId, position, dimensions and locked flag. A wireframe image widget remains a widget. A pure v1→v2 upgrade preserves every existing element and reference. Reject unsupported versions before writes. Stable links may carry an element ID. Camera, selection, menus, drag previews, undo stacks and transient upload progress belong to the editor session.

| Proposed Drizzle table | Constraints and purpose |
|---|---|
| canvases | UUID PK, project FK, unique (project_id,id), bounded title, visibility with Documents' ai_enabled default, visibility_epoch, metadata version, creator/updater user FKs, timestamps and deleted_at. Index live project/title/id for paged title search. Duplicate titles allowed. |
| canvas_states | One composite project/canvas FK and PK, scene JSONB, schema_version, revision bigint. JSONB holds elements and order. Assemble the native envelope from those fields and the two scalar columns on read. DB size ceiling plus request bounds. |
| canvas_mutations | Scoped unique (project_id, actor_id, operation_id), canvas reference, canonical request fingerprint and compact committed result including revision/created IDs. Include create receipts so retries before receiving a canvas ID are safe. Keep through canvas lifetime and deletion retention. |
| canvas_file_bindings | Unique stored file, composite references enforcing project/canvas and project/file ownership, referenced, unreferenced_since. Index cleanup candidates. Files belong to exactly one scope. |
| canvas_activity | Scoped canvas, real actor, action and time. Create, rename, visibility, delete and coalesced editing activity (one per actor/canvas per 30-minute window). No titles, image names, scene bodies or coordinates in feed/logs. |

Additive migration plus file scope extension. Test existing chat/document files. Update data-model.md only when implemented and verified against actual schema/services. Match Documents' 30-day soft deletion, immediate access denial and later content purge. Keep body-free attribution under existing retention policy.

### HTTP and transaction boundaries

Use /api/projects/:projectId/canvases as collection. GET supports bounded q (title), cursor and limit with stable title/ID order. POST accepts title, visibility and operationId. GET /:id returns authorized metadata and versioned scene. PATCH /:id accepts expected metadata version, operationId and title or visibility. DELETE /:id requires expected version and operationId after human confirmation. POST /:id/ops accepts operationId, baseRevision and ordered typed ops. Successful writes return canonical versions and receipt. The browser route /projects/:id/canvas/:canvasId survives renames. Invalid payloads get 400, oversized 413, authorized stale versions or mismatched receipt reuse 409, unauthenticated 401 and inaccessible resources neutral 404.

Authorize session and lock current membership inside the transaction. Serialize receipt lookup/creation by scoped operation key, then lock the scoped canvas, check live state, and return a matching receipt on an authorized retry before rejecting stale revision. Handle delete replay narrowly via the same member's receipt. Compare-and-swap metadata or scene revision. Validate strict Zod discriminated operations, allowlisted patch fields per kind, bounded strings/counts/points/finite geometry, unique safe IDs, exact ordering, acyclic bounded-depth parents, existing endpoints and valid table ports on the final graph. Reject dangling dependencies or fix them in the same explicit batch. Server assigns versions, validates ready bound file IDs and applies the entire batch once. Write scene, bindings, activity and receipt together. Roll back on any failure. No project-wide write lock or storage I/O in this transaction.

For example, moving a box sends one batch after pointer release:

```json
{
  "operationId": "c2405b96-3364-456a-a5fd-b3ee6c401ca4",
  "baseRevision": 18,
  "ops": [{ "op": "update", "id": "gateway", "patch": { "x": 96, "y": 48 } }]
}
```

A successful commit returns revision 19. If revision 19 already belongs to a peer, return a conflict with the current revision. If revision 19 belongs to this identical request, return its original receipt. Propose an initial 8 MiB scene limit, 1 MiB request body and 2,048 ops per batch. Check these bounds against the largest accepted fixture and layout before enabling production writes.

A committed gesture includes its final geometry, a finished stroke or one layout batch. Undo/redo submits compensating semantic operations against current revision after checking the affected elements, incident edges, parent/order and files still match the recorded result. Disable conflicted undo with explanation. Restoring deleted elements uses original IDs and order. A peer's edit must survive undo. Never submit an old whole-scene snapshot. Keep pending edits visibly unsaved until HTTP commit acknowledgement. Retry an ambiguous timeout with identical operation ID and bytes. Block navigation with unacknowledged work or require explicit discard.

### Realtime and privacy

After commit, notify authorized canvas subscribers with canvas ID and committed revision. Use metadata invalidations for the member list view. Coalesce fetches, ignore duplicates and reconcile by authorized GET on open, reconnect, focus and revision gaps. A bounded active-editor revalidation interval covers a lost final notification. Socket events convey no authoritative success. Scope cache keys by identity/project/canvas, discard pending work and clear caches on logout, membership loss or navigation across principals. Session/membership checks apply at subscription, delivery and mutations. Evict revoked sockets and abort file transfers. Recheck permissions before returning a retry receipt. [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)

Any current human member can manage a live canvas including reclassification and confirmed soft delete. Future agents require scoped credentials and live ai_enabled eligibility in the service. Increment visibility epoch on reclassification/deletion. Filter before search, counts, activity, file previews, extraction, notifications and tool output; recheck live epoch at delivery. An AI acting for a human inherits the AI restriction. No MCP routes, model calls, indexing jobs or agent control of browser state in this plan.

### Private images

Reuse files/storage.ts, file-scope.ts, validation.ts and the document-bindings.ts pattern. Canvas-scoped reserve/upload/status/cancel/preview/download routes use session → membership → live canvas → binding → file state. Picker, drop and clipboard screenshot share one uploader. Translate drop coordinates through the viewport, preview pending work locally and commit an image op only after verified ready. Reuse quotas, streaming limits, content sniffing, bounded image decoder and generated private preview. Reject SVG, nonimages, oversized dimensions and disguised content. Only an opaque fileId enters the scene. Resolve authenticated previews on render. Implement move, aspect-aware resize and lock using existing controls. A foreign file ID cannot cross a canvas via paste.

Reserve and bind atomically, upload outside DB transactions, finalize on verified content with authorization rechecked. Derive references from committed scene inside each scene transaction. Removing the last reference starts the seven-day grace used in Documents. Undo/redo can relink during grace. Cleanup locks canvas/binding in the same order as edits and conditionally claims only still-unreferenced eligible files. After claim, reject new references and show an unavailable-image state with re-upload. Delete bytes outside the transaction, retry failures and release quota only on successful purge. Expire abandoned upload reservations. Canvas deletion cancels reads and transfers immediately and schedules storage cleanup under the retention policy. Restores require paired DB and object backups.

### Workspace integration

Mount the existing editor inside the live project Canvas route. Preserve its tool arrangement, keyboard map, node rendering, colors, connectors, grouping, freehand, icon picker, wireframes, database nodes and lazy layout. Put list/search, title, visibility, shareable direct link and persistence/conflict state around it using existing workspace components. Give each mounted canvas an isolated store and dispose listeners on switch. Use the gallery for surrounding management states, and the POC fixtures only in development. Remove local save/restore, global debug API, fake lease and benchmark controls from live paths. On mobile keep tools reachable and provide the same picker entry point for images. Include loading, empty, unavailable, permission loss, conflict and upload-failure states, focus recovery and reduced motion.

## Dependencies and cost

Reuse pinned React Flow 13.1.0 and Perfect Freehand 1.2.3 (MIT), Kalam 5.3.1 and bundled Excalifont (OFL-1.1). Carry copyright and license texts into distributed assets. Review transitive notices and individual Simple Icons 16.41.0 brand terms before distribution. The collection license alone cannot grant trademark rights. [Simple Icons disclaimer](https://github.com/simple-icons/simple-icons/blob/16.41.0/DISCLAIMER.md)

elkjs 0.12.2 declares EPL-2.0 OR GPL-3.0-or-later. Propose the EPL path for unchanged, separately lazy-loaded ELK. In the distributed web build include its license, attribution and a source-availability notice pointing to exact corresponding sources (including the ELK revision used to generate the worker and any shipped modifications). Inspect the final minified distribution and included upstream components. Record how recipients obtain those sources and review compatibility with ProBu's eventual distribution license before publishing. The local TS6 declaration is limited to the bundled entry point, new ELK(), graph geometry, string layout options, extended edges and async layout actually used in layout.ts. Recheck against upstream elk-api.d.ts and run a compound layout after upgrades. [Package manifest](https://github.com/kieler/elkjs/blob/0.12.2/package.json) · [EPL section 3](https://www.eclipse.org/legal/epl-2.0/)

Existing Drizzle 0.45.4, Zod 4.6.7 and Socket.IO 4.8.3 suffice. No new service or external spend.

## Implementation steps

- [x] 1. Verify the checkpoint and port its renderer and fixtures into the integration branch. Isolate the shared scene reducer in packages/contracts; add strict validators and v1 fixture round trips. Check all accepted interaction cases and ELK runtime against the checkpoint.
- [x] 2. Add reviewed Drizzle schema, migration, scoped policy and receipt-backed Canvas services. Verify constraints, concurrency and membership races on disposable PostgreSQL. Update data-model.md.
- [x] 3. Add REST management and ops routes plus post-commit Socket.IO invalidations. Verify stale/retry, restart, missed event and revocation behavior with independent clients.
- [x] 4. Extend the existing file scope, bindings, reference sync and sweeper. Verify content validation, purge races, quota recovery and paired backup/restore.
- [x] 5. Wire the accepted editor and management routes to React Query and scoped editor state. Implement gesture batching, durable feedback, conflict-aware undo/redo and real images. Check gallery and live views at 1440 and 390 px.
- [x] 6. Run regression, privacy, performance and license checks. Record measurements, user acceptance and limitations in this plan and index. Obtain separate authorization before applying any shared database migration or deployment.

## Acceptance and verification

Use the existing API test harness and real isolated PostgreSQL. Add a focused test:canvas script and run pnpm lint, format:check, typecheck, build, test:projects, test:files, test:documents and test:collab. Exercise these observable outcomes:

- Two members open a direct link, create, rename, search and delete. Nonmembers, wrong-project IDs and expired sessions get no resource metadata. Visibility changes immediately stop any future AI-eligible reads including file and activity paths.
- Race two batches at one revision. Exactly one commits. Retry a lost response, race duplicate IDs, reuse a key with different bytes, crash before/after commit, reconnect after skipped notifications and verify the same durable scene, receipt, references and activity count. No false saved indicator.
- Insert by picker, drop and screenshot paste. Reload in a second session. Verify image bytes/geometry, valid resize/lock and authorized preview. Race purge with undo, reject foreign/expired bindings, restore a paired backup and compare file checksums.
- Run [the checkpoint interaction cases](../docs/design/verification/canvas-poc/README.md). Compare desktop shapes, icons, grouping, keyboard behavior and lines with the checkpoint images. Verify mobile touch, tab order and focus. Repeat a peer edit followed by local undo/redo and confirm the peer change survives.
- Measure a production build of the live editor with the URL shortener, complex architecture and synthetic load scenes. Repeat representative normal and 4× CPU runs, recording hardware/browser, node/edge counts, initial render, pan/drag frame p95, commit latency and peer update delay. Compare with perf-prod.jsonl. Report the known large-selection limit separately.

## Risks and open questions

Approval covers the proposed equal-member soft delete policy, Documents visibility default, strict scene-wide conflicts and attachment grace. Scene-wide conflicts and whole-JSONB writes may increase at larger team sizes. Track measured conflicts and write latency before introducing element-level merge. Hand dragging over nodes remains accepted as-is. Public release still needs the source/notice audit above.

## Result (close-out)

The implementation was developed on `feat/persistent-canvas`. The original checkpoint
`df0347f` remains on `poc/canvas`. The production module imports the original
checkpoint editor, with its renderer, shapes, connectors, icons, shortcuts and
layout. The source moved into `apps/web/src/features/canvas`, while the native
reducer moved to `packages/contracts/src/canvas`. The existing development route
still exercises the shared editor. Production removes fixture controls, mock
collaboration, benchmark controls and browser-local scene saves.

Initial implementation verification applied migration `0006_military_penance.sql`
to disposable PostgreSQL 17. The implemented tables and retention behavior are
in [data-model.md](../docs/architecture/data-model.md). Neon already recorded
`0006` when close-out verification began. This close-out used read-only Neon
checks and made no deployment or external service expenditure.

### Verification evidence

- Lint, typecheck and build passed. Repository-wide formatting still reports
  pre-existing unrelated violations. The changed code and generated migration
  metadata were formatted.
- Canvas tests passed on disposable PostgreSQL and the web store, covering
  membership, revocation, metadata and visibility, competing writes, receipts,
  rollback on invalid batches, image binding and cleanup, version-one scene
  compatibility, gesture survival, and conflict-safe undo and redo. Projects
  (5), Files (15), Documents (4) and collaboration (6) regression tests passed.
- Chromium development fixtures passed 56/56 and 25/25 accepted POC cases.
  The live build at 1440 px used two signed-in sessions. It verified peer
  invalidation, a deliberately delayed 409 and explicit reapply, undo and redo
  preserving peer edits, missed revision recovery on reconnect, and private
  images from picker, pasted file and drop. Reloading as the peer displayed
  the stored previews. Chromium at 390 px verified create, rename, visibility,
  stable link and confirmed deletion. [Desktop](../docs/design/verification/canvas/desktop.png)
  and [mobile](../docs/design/verification/canvas/mobile.png) captures use
  disposable fixtures.
- An isolated restore of a custom PostgreSQL dump and paired private file copy
  recovered scene revision 10 and five elements. All three image originals
  matched their recorded SHA-256 hashes.
- Production-build fixture timings are in
  [production-performance.json](../docs/design/verification/canvas/production-performance.json).
  On Chromium 159 and a Ryzen 5 7640HS, first node-set visibility across normal
  and 4× CPU runs ranged from 401 to 821 ms, including workspace load and
  authenticated reads. Loopback commits of fixture insertion took 14–57 ms.
  Pan frame p95 was about 17 ms on shortener and complex scenes and reached
  167 ms for the 600-node synthetic scene at 4×. This is a workflow measurement
  with a different start point from the POC render-only baseline. Large
  selections and dense scenes remain future performance work.
- Built assets included the lazy ELK bundle and matching packaged notices.
  [Canvas notices](../apps/web/public/licenses/canvas-notices.txt) describe the
  EPL source offer, font licenses, and brand artwork records. Before public
  distribution, audit the generated worker's embedded runtime notices and
  corresponding source, individual trademark and recoloring terms, and final
  outbound license compatibility.

### Neon post-migration verification

- The configured ProBu-dev direct and pooled endpoints matched in AWS Singapore
  and used certificate-verified TLS. Both reported PostgreSQL 18.7, seven
  matching migration hashes and timestamps, and all 36 public tables. Migration
  `0006` was already recorded as applied when verification began.
- All five Canvas tables, 48 validated constraints (including non-null
  constraints) and nine valid indexes matched a clean PostgreSQL 18 replay of
  the Drizzle migrations. Public application columns, constraints, indexes and
  enums matched across all 36 tables. Offline `pnpm db:generate` reported no
  changes.
- With the application stopped and no other active database client observed, a
  current custom PostgreSQL dump and private-storage archive were taken and
  checksum-verified. An isolated restore matched all 36 table fingerprints and
  all 17 private-object hashes. Eleven stored originals and their applicable
  preview lengths also matched database metadata. The backup is kept in the
  private local ProBu backup directory outside the repository.
- Fresh isolated PostgreSQL tests passed for Auth (16), Projects (5), Tasks (2),
  Chat (2), Files (15), Documents (4), document collaboration (6), and Canvas
  API (2). The Canvas web store suite passed (3). An isolated HTTP and
  WebSocket smoke test used two signed-in members to create a Canvas, commit
  edits in both directions, and retrieve an uploaded original and private
  WebP preview. A fresh sign-in after API restart reopened revision 2 and
  returned the same image bytes.
- Read-only checks at the end matched all application row fingerprints and
  private-object hashes from the start of current verification. The original
  pre-migration backup and historical data-preservation comparison were
  unavailable for verification. No migration or fixture writes were made to
  Neon during close-out.

### Implementation choices and remaining limitations

Socket.IO uses the existing authorized project room. Since every current
human member can read every live Canvas, a second per-canvas socket room
adds no access boundary in this phase. Notifications carry resource IDs and
revisions. REST remains authoritative and active editors also poll every
20 seconds for missed notifications. The undo stack is session-local.
Structural undo conservatively requires the expected scene revision.
A pending operation remains in the open editor until saved, reapplied,
discarded or the user explicitly leaves. Auth revocation clears it.

The user accepted Plan 17 and confirmed that acceptance carries forward after
current post-migration verification. The accepted Hand behavior and
large-selection performance limits remain tracked in the roadmap. The
public-distribution findings are recorded below. The production build
reported the existing Vite large-chunk and compiler runtime directive warnings.

### Public GitHub source licensing review

- The tracked Excalifont binary matches Excalidraw's official download byte
  for byte. Its OFL-1.1 text and copyright are retained. The notice now
  records the font's source URL and SHA-256. The React Flow, Perfect Freehand,
  Caveat, Kalam and ELK.js license files match the pinned packages. The
  installed packages and generated ELK worker are outside the tracked source
  tree. The ELK.js source links resolve to the recorded upstream revisions.
  [Excalidraw font page](https://plus.excalidraw.com/excalifont) ·
  [ELK.js package manifest](https://github.com/kieler/elkjs/blob/0.12.2/package.json)
- The original catalog's 32 SVG paths and base colors matched Simple Icons
  16.41.0. The source tree now replaces the MySQL, Cloudflare and Apache Kafka
  paths with existing original ProBu database, cloud and queue glyphs,
  respectively. Names, saved icon IDs, search by technology and roles carry
  forward. The 29 other logo entries are byte-for-byte unchanged. This
  review covered the three identified marks. The [remaining icon inventory](../apps/web/public/licenses/canvas-brand-sources.txt)
  records upstream sources and applicable guidelines.
  [Simple Icons disclaimer](https://github.com/simple-icons/simple-icons/blob/16.41.0/DISCLAIMER.md)
- In the original catalog, the MySQL artwork was outside Oracle's
  Conditional Use logo set and the Cloudflare artwork was outside its Web
  Badges exception. The original Apache Kafka path came from The Apache
  Software Foundation via Simple Icons under
  [Apache-2.0](../apps/web/public/licenses/apache-2.0.txt). Apache Kafka and
  its logo are marks of The Apache Software Foundation. The ASF policy
  calls for written approval for project-logo use outside its stated link
  use. A permissions record for these three historical uses was unavailable.
  [Oracle MySQL logo terms](https://www.mysql.com/about/legal/logos.html) ·
  [Cloudflare trademark guidelines](https://www.cloudflare.com/trademark/) ·
  [ASF trademark policy](https://www.apache.org/foundation/marks/)
- A byte search of tracked files for the three former SVG paths returned no
  matches in the updated working tree. Visual review of 53 tracked raster
  assets, including all four generated Canvas screenshots and the Canvas
  design reference, found none of these three logos. The POC shortener
  screenshot shows “Kafka” as a text label in a plain box. Available branch
  history contained one version of each of the four Canvas screenshots.
  Chromium at 1440 px and 390 px verified all three technology searches and
  insertion and rendering in box and icon-only modes. Web tests exercise
  both modes and serialize and reload their saved IDs.
- The generated web distribution still needs its ELK worker notice and
  corresponding-source review. Any future outbound project license also
  needs the compatibility review recorded above.

### Historical remediation

Before remediation, GitHub `main` and local `origin/main` pointed to
`3821e74`. GitHub advertised only `main`, with no tags or pull request refs.
The GitHub API returned no pull requests, releases or forks. Local `main`,
`feat/persistent-canvas` and `poc/canvas` reached the original artwork.
There were no local tags.

| Historical file | Blob SHA | Commits containing it |
| --- | --- | --- |
| `apps/web/src/features/canvas-poc/brands.generated.ts` | `c6e97dfdacd240c18c5ff5a359c9e96d9ac74ea6` | `c790293`, `90a4ae5` on public `main`; `df0347f`, `738c62f` on local `poc/canvas` |
| `apps/web/src/features/canvas/brands.generated.ts` | `4ddc6714a2b32e63fd3bc3c232d18eacf4f6bc9a` | `10bb8ef`, `7d5af04`, `3821e74` on public `main` |

The project owner approved the targeted rewrite. A private recovery bundle
and forward-fix patch were checksum-verified outside the Git working tree
before rewriting. In an isolated clone, a path- and blob-scoped
`git filter-repo` callback removed exactly the three logo records from the
two catalog versions above. All commits through `c92d518` retain their IDs.
The rewritten commits preserve their messages, authors, timestamps, parent
relationships and every other file, including the verification screenshots.
The corrected implementation tree matches the forward-fix snapshot apart from
this remediation record.
[git-filter-repo file callback documentation](https://github.com/newren/git-filter-repo/blob/main/Documentation/git-filter-repo.txt)

| Original commit | Rewritten commit |
| --- | --- |
| `df0347f38e8ec3b133a7abfe00f66dc0ac167334` | `027f6371e78e22f4f5488730c8936fbd8eb0c258` |
| `738c62f2d4423683d5ec74531827ee41593f10b0` | `6b13b50506b28f3380c9761d23b797f2536eba72` |
| `c79029353d3658c0e6fd164006a60443c312df9d` | `bcd82caad2bb4995c2f2470a9177e7dac507e2e1` |
| `90a4ae59700c9c736a3fbbee0e37d5b1cee961ee` | `5698ac6ab293141e6c1489f8898d6c8c1d417c89` |
| `10bb8ef6bb9fd8db999ee8e258907e34fea0ec36` | `9225e7254e2da6397311ade3ea670bce059871e2` |
| `7d5af044342212bcc4a2501c121c494944364fbc` | `426240dbd3559783e1245c5d988c270b5ab69b44` |
| `3821e741edd01a4d85c649092f1685185a2acd09` | `abe03f83e234f932b0828279e2121d4fdd5b8acd` |
| Local forward-fix snapshot `cfc6451e5cb0ee20bb26b4e273468f27c70ddd06` | `65b2b5b7bfd160286a5325112930f63ec536f419` |

The sanitized local Canvas branches are `feat/persistent-canvas` at
`426240d` and `poc/canvas` at `6b13b50`. The public update is scoped to
`refs/heads/main` with a lease against the original remote tip. Reachability
and content scans cover all three sanitized branch histories.

Old clones and cached GitHub views may still retain the original content.
Collaborators can re-clone or rebase onto the sanitized history and avoid
merging the old commits back. The recovery bundle intentionally retains
the original history and is private. GitHub's documented history cleanup
support is limited to qualifying sensitive data.
[GitHub history cleanup limitations](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

## What we learned

The POC's semantic operations already describe the editor independently of React Flow. The persistence boundary is the completed gesture, and undo in a shared scene must account for changes committed since that gesture.
