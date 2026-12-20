# 22 · Live project visual rollout

Status: done

**Request:**

> ok so now this is fine
> basically put this to live projects now
> and as well i have done some good amount of visual changes as well
> i want all that to be in live as well
> make a plan of it and then ill approve it

## Goal and scope

Make the accepted notebook Overview and current workspace visual refinements available through the normal signed-in project routes using real project data. This follows [Plan 20](20-frontend-refinement-and-portfolio-readiness.md) and [Plan 21](21-notebook-overview.md) in the roadmap's frontend refinement milestone.

For this plan, “live projects” means the signed-in ProBu workspace at `/projects/:id/…`. The user approved verification on desktop and mobile, then a commit, merge into `main` and push to GitHub if checks pass. Hosted deployment, hosting settings and production database schemas require separate approval.

## Context and decisions

- The branch upstream is at `bb704db`. It contains the earlier workspace refinements and the warm ivory task card background. The accepted notebook and its evidence are still working-tree changes.
- The notebook is already wired to the signed-in Overview in the working tree through [project routes](../apps/web/src/features/projects/routes.tsx) and [live Overview](../apps/web/src/features/overview/live-overview.tsx). [Plan 21](21-notebook-overview.md#result-close-out) records prior signed-in verification against disposable PostgreSQL. Reuse that implementation and recheck it with the full branch.
- Current tracked visual changes already reach signed-in Workspace, Tasks, Chat, Canvas and Documents. Compare the latest working tree, branch commits and user-supplied references against the real routes before editing. Port only an identified visual difference and preserve any newer user edits. The current inventory reveals no separate uncommitted application changes outside Plan 21. If the user has another version or reference in mind, record its file, branch or preview URL before porting it.
- The redesigned sign-in is still a development preview by the earlier Plan 20 decision. It sits outside the signed-in project workspace. Include it only if the user explicitly adds it to the approval. The document highlighter prototype is separately gated by its schema compatibility decision.
- Use the [requirements](../docs/product/requirements.md), [technology specification](../docs/architecture/tech-stack.md), [data model](../docs/architecture/data-model.md) and [roadmap](../docs/product/roadmap.md). Verify installed versions and official documentation if any API or integration requires a change.

## Design

| Surface | Signed-in rollout baseline |
| --- | --- |
| Workspace and Overview | Keep the compact Overview rail, notebook spread on desktop, continuous notebook with bottom navigation on mobile, and the eight approved sections. Keep authorized task completion, direct resource links, and each overlapping card independently reachable. |
| Tasks | Carry forward the warm ivory cards, priority tape, colored labels, existing board and list controls, and task details. |
| Chat | Carry forward the compact header, independent channel navigation, roomier messages, dark code blocks and touch actions. Verify shared and restricted conversations through their existing access rules. |
| Canvas | Carry forward immersive tabs and explorer, dark toolbars and existing navigation and management actions. Verify a real canvas can reopen from Overview. |
| Documents | Carry forward the editor typography, spacing and focus treatment and the duplicate-heading notice. Verify existing content reopens and remains editable. |
| Members, Agents, Vault and Settings | Check that shared shell styles and navigation still work. Keep their established resource and account behavior. |

Use existing live components, application services, cache keys and role checks. Build and verify the matching frontend, API and shared contracts together because Plan 21's live Overview consumes workflow counts and task versions. Keep preview fixtures and rejected concepts out of the production bundle. Include the two accepted Overview PNGs and the relevant verification evidence in the reviewable changes.

## Dependencies and cost

Existing project dependencies and isolated local PostgreSQL are sufficient. No schema migration, paid calls or new services are expected.

## Implementation steps

- [x] 1. Record the branch baseline and inventory the accepted visuals and signed-in routes.
- [x] 2. Deliver the approved Overview and prior signed-in refinements together. Verify the shared live and development composition and removal of the superseded live Overview stylesheet and layout.
- [x] 3. Verify the production build with signed-in desktop and mobile sessions, isolated PostgreSQL, realtime collaboration and the regression suites.
- [x] 4. Record evidence and update the plan index. Deliver the verified changes through the authorized GitHub `main` merge.

## Acceptance and verification

- A signed-in member reaches the accepted notebook by opening a normal project. At 1440 × 900 it fits without scrolling. At 390 × 844 it follows the approved continuous mobile design. Long content, empty sections, loading and retry remain usable.
- The signed-in project routes match the recorded workspace, Tasks, Chat, Canvas and Documents visuals at both widths. Existing resource links and actions work with authorized data. A project switch clears the previous project's view, and restricted chat data stays out of Overview.
- Check keyboard focus, touch navigation, reduced motion and visible controls on affected surfaces. Run `pnpm lint`, relevant formatting checks, `pnpm typecheck`, `pnpm build` and `pnpm test:overview` with a migrated disposable database. Run the existing task, chat, Canvas or document suites for modules whose behavior or entry points change.

## Risks and open questions

- The phrase “all visual changes” maps to the current branch and supplied accepted references. A change in another checkout or preview needs its location.
- A hosted release has its own target, operational checks and authorization. The previous sign-in preview and document schema prototype need separate scope confirmation.

## Result (close-out)

- The rollout carries Plan 20's refinements and Plan 21's accepted notebook into the shared signed-in routes used by every project. The older live Overview stylesheet and layout were superseded. The existing project, authentication, MCP and collaboration services remain the entry points. No database migration, hosting change, or deployment was needed.
- [Signed-in production build screenshots](../docs/design/verification/live-project-rollout/README.md) cover Overview, Tasks, Chat, Canvas and Documents at 1440 × 900 and 390 × 844. Browser checks at both widths also covered Members, AI Agents, Vault, Project Settings and Account Settings.
- Browser sessions signed in through the real form, confirmed desktop Overview fit and mobile scrolling, switched projects, completed tasks and verified the persisted board status, downloaded an authorized attachment, opened private and human-only chats as an authorized participant, opened two canvases, and reopened edited documents. The nonmember was denied on every active project module, and signed-out access returned to sign-in. Production development routes returned 404.
- A desktop member's document edit reached a mobile teammate's open editor and remained after reload. A mobile teammate's Chat message reached the desktop member without refresh. The API regression suite independently covered collaborative Documents, permission changes, restricted data, MCP and project-scoped credentials.
- Root lint, focused formatting, typecheck and production build passed. The full API suite passed 80 tests across 15 files with all database-backed tests enabled. The web Canvas suite passed six tests. PostgreSQL and the temporary browser API were stopped after verification.
- Chromium mobile emulation was used. Physical-device input, screen readers, real OAuth providers and hosted infrastructure were outside this rollout. The public sign-in visual variant and document highlighter remain previews or prototypes under their respective decisions. The production build emitted the existing chunk-size and React compiler-runtime warnings.

## What we learned

The production build excludes development routes and their fixtures. Signed-in screenshots and real session checks are the evidence for rollout, because the development gallery does not exercise project authorization, storage or realtime services.
