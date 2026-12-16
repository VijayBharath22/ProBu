# 05 · Tasks and Task Details

Status: done

**Request:**

> Build the ProBu Tasks interface and Task Details experience.
>
> Read AGENTS.md and the relevant task requirements in docs/product/requirements.md. Inspect the existing workspace shell, routing, overview implementation and design system.
>
> Use docs/design/tasks.webp and docs/design/task_detail.webp as the primary visual references.
>
> Match the reference designs closely, including their composition, sticky-note-inspired task cards, typography, spacing, ruled paper surfaces, status indicators, assignees and task detail layout.
>
> Implement:
>
> - Kanban board and list view.
> - Task cards with status, priority, assignee, due date and relevant metadata.
> - Task detail panel or layout according to the reference.
> - Subtasks, comments, activity and linked project resources.
> - Task filtering and relevant view controls.
> - Drag-and-drop between Kanban columns using our approved dnd-kit approach.
> - Create and edit task interactions using existing design system components.
> - Clear loading, empty and error states.
>
> Use realistic project-scoped fixture data consistent with the existing HackStellar and Fieldnotes projects. Keep the data model and temporary state separate from presentation components so we can introduce real backend functionality later.
>
> Allow meaningful interactions within the development preview, including creating, editing, moving and updating tasks. Clearly identify these operations as local preview functionality rather than persistent backend operations.
>
> Ensure task links can support direct navigation and future AI citations.
>
> Reuse the existing Looseleaf design system and workspace shell. Introduce only the dependencies genuinely needed for this feature.
>
> Do not redesign the overall application, implement authentication, connect the database, introduce MCP operations or build AI functionality yet.
>
> Prioritize the actual reference designs over generic Kanban layouts.
>
> Prepare a concise implementation plan using our existing template and stop for my approval.
>
> After implementation, visually compare the result against both reference images, verify drag-and-drop and task interactions, check responsive behavior, run our existing development checks, update the plan and index, and report using our established reporting format.
>
> Keep verification practical without introducing additional automated testing infrastructure.

## Goal and scope

Deliver the Tasks and Task Details pages for the roadmap’s Visual foundation milestone. The development preview covers creation and editing from TASK-01 and local interactions from TASK-02 through TASK-04. Task removal, dependencies, agent claims, persistent collaboration, authentication, database work, MCP, AI and the reference’s Timeline control are outside this slice.

## Context and decisions

- Use the [board](../docs/design/tasks.webp) and [detail](../docs/design/task_detail.webp) references inside the existing [workspace shell](../apps/web/src/features/workspace/workspace-layout.tsx). Follow the [task requirements](../docs/product/requirements.md#44-tasks-core), [approved stack](../docs/architecture/tech-stack.md) and [roadmap](../docs/product/roadmap.md). Reuse the [overview fixture](../apps/web/src/features/overview/overview-fixtures.ts) project identities, task keys, dates and team roster where they overlap. Keep existing task keys wherever screenshot identifiers differ.
- Proposed preview workflow is Backlog, To do, In progress, In review and Done. Backlog and In review match the board reference. Blocked is an independent flag with optional reason, so blocked work can stay in its current column. The development preview uses the existing Maya Raman profile for “My tasks” and activity attribution.
- The installed web stack includes React 19.3.1, React Router 8.5.4, Vite 8.4.4 and Tailwind 4.3.5. Follow existing Data Mode loader conventions and the [React Router navigation API](https://reactrouter.com/api/hooks/useNavigation). Confirmed `@dnd-kit/core` 6.3.1 is available and reviewed the [tagged release](https://github.com/clauderic/dnd-kit/releases/tag/@dnd-kit%2Fcore@6.3.1) and [cross-container drag documentation](https://dndkit.com/legacy/introduction/getting-started/).

## Design

- **Board and list.** Match the paper toolbar, yellow selected controls, taped ruled columns, outlined cream notes, colored labels and compact date, priority, comment, subtask and assignee indicators. Include Board/List, All/My/Blocked, search by title or task key, and status, priority and assignee filters with a clear action. Each column has a count and a create button that presets its status. List view is a compact paper sheet with explicit status indicators. On narrow screens the toolbar wraps and the board scrolls within its own region. List rows reflow for reading without page-wide overflow.
- **Details.** Use the reference’s full-page layout with a back/previous/next and copy-link toolbar, main paper sheet and narrower details and linked-resources sheets. Stack the regions on mobile. Show description, status, overdue badge, assignee, priority, due date, labels, reporter and creation date. Include subtask progress with add/toggle, context from a shared conversation, comment composition and attributed activity. Linked fixtures show project-scoped summaries and use available destinations where appropriate. Keep the common shell intact and omit the AI action.
- **Interactions.** Reuse Paper, StickyNote where suitable, Button, Input, Textarea, Dialog, Badge, Avatar, Checkbox, Progress and existing icons/tokens. Provide a shared create/edit form, keyboard-accessible status controls and Mark done. Use a distinct drag activator, preview overlay and visible drop targets. A valid cross-column drop updates status and records one activity item. Same-column drops, cancellation and drops outside the board leave the task unchanged. Dragging changes status only.
- **Data and navigation.** Use typed fixtures and an injected task source keyed by project slug, loaded through the development-only entry point. Keep a separate project-keyed in-memory mutation layer for task fields, subtasks, comments and activity. Preview edits survive in-app navigation during the current page session and reset on full reload. Label this behavior on the task pages. Require a nonblank title, validate field choices against the active project and attach local activity to the same update. Use deterministic fixture dates for sample overdue indicators. Use a shared path helper for `/projects/:projectSlug/tasks/:taskId`. Seeded IDs survive reloads and title edits. Locally created links resolve during the current preview session. Link matching Overview tasks and activity to their details.
- **States.** Use the route’s loading UI, a retryable source error, a missing-task state with a route back to Tasks, and distinct empty project, empty column and no-filter-match states. Keep selections and lookups scoped to the active project. Production routing continues to exclude fixtures.

## Dependencies and cost

Propose adding only `@dnd-kit/core@6.3.1` as a direct web dependency for drag sensors, drop targets and the overlay. Cross-column status changes need no sortable package. Use existing React state and form primitives. Expected external service cost is ₹0.

## Implementation steps

- [x] 1. Add the task model, fixture source, preview mutations and board/detail routes under `apps/web/src/features/tasks/`. Wire the existing workspace router and Overview task links. Check direct URLs, Back navigation and project scoping.
- [x] 2. Build the board, list, filters and create/edit form with feature styles and existing Looseleaf primitives. Check all views, field validation, empty results and status changes by pointer, touch and accessible controls.
- [x] 3. Build the detail layout, subtask progress, comments, activity and linked resources. Verify that edits and activity agree across views, fixture URLs survive reload and preview changes reset.
- [x] 4. Compare browser captures against both references, correct meaningful visual differences, run root checks, and record results in this plan and the index.

## Acceptance and verification

- WHEN a user opens Tasks for either project, THE APPLICATION SHALL show that project’s fixtures and support switching views, searching and combining filters. Verify create, cancel, edit, completion, direct links, copy link, previous/next, Back and cross-project missing-task behavior.
- WHEN a task moves between Kanban columns or through an explicit status control, THE APPLICATION SHALL show the new status and counts consistently across board, list and detail. Verify pointer and touch drag where available, keyboard status changes, invalid drops, cancellation and moving into an empty column.
- WHEN a user adds or completes a subtask, posts a comment or updates a task, THE APPLICATION SHALL reflect the change immediately with local attribution. Verify progress, comment counts, activity, linked-resource inspection and reset behavior on reload.
- Compare board and detail screenshots at 1440px and 390px against both references. Check keyboard focus, labels, contrast, reduced motion, scrolling and loading, empty, error and missing-task states. Reuse the running ProBu server when available and stop any temporary processes started for verification.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm build`. Use manual browser checks or existing Playwright tooling without adding test infrastructure.

## Risks and open questions

The extra statuses and dependency pin are proposed for approval in this plan. Linked modules that are still placeholders can provide task-local fixture context. Production task authorization, durable identity mapping and persistence belong to the later functional collaboration slice.

## Result (close-out)

- Implemented Board and List, the routed task detail sheet, project-scoped fixtures and an independent in-memory mutation store. Overview task links use the same project and task URL helper. The existing shell handles the task loading state. Preview edits survive project switching and in-app navigation, and reload restores the seeded fixtures.
- Added the approved `@dnd-kit/core@6.3.1` pin. Its declarations refer to the older global JSX namespace, so the feature supplies React 19 type aliases while keeping dependency type checking enabled.
- Compared [Tasks](../docs/design/tasks.webp) and [Task Details](../docs/design/task_detail.webp) with Chromium captures at [1440px board](../docs/design/verification/tasks-desktop.webp), [1440px detail](../docs/design/verification/task-detail-desktop.webp), [390px board](../docs/design/verification/tasks-mobile.webp), and [390px detail](../docs/design/verification/task-detail-mobile.webp). Refined note stock, colored tape, ruled lines, and avatar sizing. The existing shell and project data determine the final proportions and labels. The mobile board scrolls in its own region, and the details and linked sheets stack below the main task sheet.
- Initial browser checks passed for pointer, keyboard and emulated touch drag from the grip, empty-column moves, canceled/same-column/outside drops, and move attribution. The pointer checks began at the grip. Board, list and detail stayed in sync. Browser pass for create/edit validation, cancel/focus return, search and combined filters, subtasks, comments, activity, linked context, copy link, adjacent tasks, reload and project switching. Verified source loading, empty results, error and retry with a temporary browser-only source substitution. Checked reduced motion, scroll boundaries and reference captures in Chromium. Sampled text and surface token pairs had at least 4.5:1 contrast.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, changed-file Prettier and `git diff --check` passed. `pnpm format:check` reported formatting in 88 unchanged files. Checked the production JavaScript bundles for the absence of task fixtures and the preview entry point.
- Linked resources whose modules are still under development open a task-local preview. Fixture task URLs can be opened directly. Links to locally created tasks resolve during their preview session. Touch was verified through Chromium emulation. External service cost was ₹0. The user accepted the board, task detail and creation visuals for this slice.

### Drag-and-drop correction

- Reproduced the reported failure in Chromium. A drag beginning on the card body targeted the full-card anchor, fired the browser’s native link drag, and canceled the pointer. A drag from the grip moved the same task. The pointer sensor had been attached only to that grip.
- Connected mouse and pen activation to the card body, disabled native link dragging and kept the existing movement threshold for clicks. Touch and keyboard still use the grip. Matched the overlay’s spacing to the card and made the destination outline and tint independent of column layout.
- Chromium verification used actual pointer input from card bodies across all five statuses, with back-to-back moves into occupied and empty columns. The overlay stayed within one CSS pixel of its expected position at four sampled points. The destination highlighted without resizing, counts updated on drop, and opening the moved cards showed the new status. Escape and outside drops preserved status. Normal clicks and below-threshold movement opened details. Keyboard grip, focus restore and emulated touch grip passed.
- Correction checks passed for lint, typecheck, build, changed-file formatting and `git diff --check`. No dependency changes.

## What we learned

The board works with dnd-kit’s core sensors, column drop targets and drag overlay. Keeping status changes in one local mutation path also lets list and detail controls provide the same behavior and activity attribution with keyboard and touch access.
