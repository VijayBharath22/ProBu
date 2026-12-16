# 03 · Workspace shell and navigation

Status: done

**Request:**

> Now build the ProBu workspace shell and navigation.
> Study our existing application screen references under docs/design/ to identify the common layout, sidebar, project switcher, navigation, header and profile area.
> Reuse our existing design system, Looseleaf components and centralized semantic tokens.
> Introduce React Router in Data Mode according to our approved technology stack.
> Create the shared workspace layout, project navigation, active navigation states, project switcher and responsive sidebar behavior.
> Establish routes for our main workspace modules using simple placeholders where the actual pages have not been implemented.
> Use realistic local fixture data for the project and user information. Do not implement real authentication, database functionality, backend operations or AI features yet.
> Avoid generic SaaS layouts. Follow the actual visual references and preserve ProBu's paper-inspired identity.
> Do not redesign the entire design system during this task. Extend existing components only where necessary.
> Prepare a concise implementation plan and stop for my approval. After implementation, verify navigation, responsive behavior and visual consistency using browser screenshots and our existing development checks.

## Goal and scope

Build the workspace shell portion of the [visual foundation milestone](../docs/product/roadmap.md). In development, users can open, share and refresh links to workspace modules, switch between two fixture projects and see the current project and account. Use simple destination placeholders. Representative module pages, project creation and import, account changes, authentication, database operations, backend integration and AI stay outside this slice.

## Context and decisions

- The [application references](../docs/design/) consistently show a cream header with notebook branding, search, notifications and Quick add, a taped cream sidebar on a mint desk, a project switcher above a dashed rule, yellow active rows, and an avatar footer. [Overview](../docs/design/overview.webp) leads the expanded shell and [collapsed Documents](../docs/design/documents_collapsed.webp) guides the desktop icon rail. Chat, Tasks, Task Detail, Canvas, Documents, Intelligence and Vault confirm the shared frame.
- Follow the [approved routing stack](../docs/architecture/tech-stack.md#2-frontend-ecosystem) and the [navigation and membership requirements](../docs/product/requirements.md#3-information-architecture-and-navigation). Use the existing Looseleaf Paper, Tape, Icon, Avatar, Button, DropdownMenu, Dialog and Tooltip components as needed. Keep the existing gallery at `/dev/design-system`.
- The installed workspace uses React and React DOM 19.3.1, Vite 8.4.4 and Node 26.13.1. Propose pinning React Router 8.5.5, whose registry peer and engine requirements fit those versions. Use `createBrowserRouter`, `RouterProvider` from `react-router/dom`, a nested `Outlet`, and `NavLink` for active state. See the official [Data Mode setup](https://reactrouter.com/8.5.4/start/data/installation) and [NavLink reference](https://reactrouter.com/8.5.4/api/components/NavLink).

## Design

- **Routes.** Development `/` opens `/projects/hackstellar/overview`. `/projects/:projectSlug` opens that project's Overview. Child routes cover Overview, Chat, Tasks, Canvas, Documents, Intelligence, Vault, Resources, Members and Settings in the reference order. The profile opens an account placeholder. Keep module labels and paths in one workspace definition. The URL drives the current project and selected module. Switching projects keeps the current project module. Unknown projects and routes get a plain recovery view and link back to a known destination.
- **Shell.** Build the cream header and taped sidebar with existing semantic tokens for spacing, ink, surfaces, focus and the yellow active state. Build the header's brand link and show desktop search, notification and Quick add affordances as unavailable placeholders. Use an avatar, fictional name and neutral “Project member” subtitle in the footer, following ProBu's equal human membership policy. Each module placeholder uses its real title and a short availability message. Add only shell styles and the smallest needed component extensions.
- **Responsive behavior.** On desktop the sidebar starts expanded and can collapse to a labeled icon rail with hover and focus tooltips. Below the desktop breakpoint, a header button opens the same navigation in a paper drawer using existing Dialog primitives. Close it after navigation, on Escape and on outside dismissal. Return focus to the trigger on dismissal and move focus to the new page on navigation. Keep the drawer scrollable and the shell free of horizontal overflow at 390 px.
- **Fixture boundary.** Use a replaceable development data module with two fictional project records, one fictional profile and a visible development label. Gate the fixture route registration and imports in development so production serves a neutral entry without fixture identities. Use route loading and recovery UI where the router calls for it, with no artificial delay. Use local state for sidebar controls.
- **Content area.** The shell provides a viewport-sized outlet without module padding or a shared scrollbar. Routes choose how to pad, fill and scroll their content. The account placeholder stays within the current project shell at `/projects/:projectSlug/account`.

## Dependencies and cost

Add only `react-router` to `apps/web` and update the root pnpm lockfile. Use existing browser tools and repository scripts. No paid services or external application data.

## Implementation steps

- [x] 1. Add the Data Mode router, workspace route definitions and development data source. Update `apps/web/src/main.tsx`, the web manifest and root lockfile. Check the default route, direct URLs, invalid routes, and the gallery in development.
- [x] 2. Build the shared shell under `apps/web/src/features/workspace/` with the header, project switcher, profile, desktop rail, mobile drawer and module placeholders. Check project and module navigation, current states and keyboard interactions.
- [x] 3. Run the existing development checks, compare screenshots against the references, fix meaningful differences and record results. Update the plan and index at close-out.

## Acceptance and verification

- When users select a module or project, the URL, visible project and current navigation state agree. Refresh and browser back/forward preserve those states. Test both projects and every sidebar destination, plus account, unknown project, unknown module and an empty fixture list.
- At 1440 px and 390 px, capture the expanded desktop shell, collapsed rail, project switcher, mobile shell and open mobile drawer under `docs/design/verification/`. Compare paper surfaces, spacing, ruling, labels and active state against the shared references. Check keyboard navigation, focus visibility and restoration, Escape, reduced motion, viewport changes, horizontal overflow and browser errors.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm build` and `pnpm format:check`. Check production preview and build output for absence of development fixture data and gallery content. Keep the visual foundation milestone open for the representative pages.

## Risks and open questions

The desktop references show expanded and collapsed navigation. The mobile drawer and compact header were verified at 390 px in Chromium. Representative module content and review in other browsers remain outside the verification for this slice.

## Result (close-out)

- Implemented the shared frame, desktop rail, mobile drawer, project switcher and account area in `apps/web/src/features/workspace/`. React Router uses an injected workspace data source. The development entry supplies two fixture projects and a fictional profile. Production preview serves the neutral entry at the root, a project URL and the gallery URL. The built output contains neither the fixture identities nor the gallery module.
- Pinned React Router `8.5.4`. The proposed `8.5.5` was too recent for pnpm's release age policy. The implemented pin passes that policy without a repository configuration exception.
- Chromium verified all ten module links, active and current-project states, project switching in place, deep links and refresh, browser history, the account route, recovery views and the gallery. A browser check with an injected data source exercised loading, no projects, a loader error and a full-height route with its own scroll region.
- At 1440 px and 390 px, verified the rail and drawer, keyboard focus and tooltips, menu keyboard controls, drawer focus trapping and restoration, Escape and outside dismissal, project switching within the drawer, viewport changes, reduced motion and no horizontal overflow at 390 px. Chromium reported no console errors or exceptions. Sampled sidebar ink, muted text and active text contrast measured 10.49:1, 5.15:1 and 8.98:1.
- Compared the shared header, sidebar proportion, tape, rules, active state, footer and paper surfaces against the application references. Saved [desktop](../docs/design/verification/workspace-desktop.webp), [collapsed rail with keyboard focus](../docs/design/verification/workspace-rail.webp), [project switcher](../docs/design/verification/workspace-switcher.webp), [mobile](../docs/design/verification/workspace-mobile.webp) and [mobile drawer](../docs/design/verification/workspace-drawer.webp).
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, changed-file formatting and `git diff --check` passed. `pnpm format:check` failed on the same 88 existing files as a separate check of the pre-change tree. The changed-file check passed without mass formatting the existing components.
- Representative pages and real services remain future work. Header search, notifications and Quick add are unavailable in this preview. External costs were ₹0. User acceptance of the rendered shell is pending.

## What we learned

Clear drawer state on navigation, including project switches, so browser history restores the route without reopening an old drawer. The shell's outlet can support both short pages and independently scrolling modules with no shared page wrapper.
