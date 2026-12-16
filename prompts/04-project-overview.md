# 04 · Project overview dashboard

Status: done

**Request**

> Build the ProBu project overview dashboard.
>
> Read AGENTS.md and the relevant product requirements. Inspect the existing workspace shell, routing, design system and docs/design/overview\.webp.
>
> Use overview\.webp as the primary visual reference. Match its layout, proportions, typography, spacing, colors, paper surfaces, visual hierarchy and overall composition as closely as practical.
>
> Build the overview using our existing Looseleaf components, semantic design tokens and workspace layout.
>
> Include the Project Pulse, project information, quick actions, tasks, recent conversations, team members, linked resources and other sections shown in the reference.
>
> Use realistic local fixture data consistent with our existing sample projects. Keep the data layer separate from presentation components so real backend data can replace it later.
>
> Make relevant navigation links functional using our existing routes. Clearly distinguish functionality that has not yet been implemented.
>
> Keep the page responsive. Avoid unnecessary cards, generic SaaS styling, excessive decoration and duplicated components.
>
> Extend the existing design system only when necessary. Do not globally redesign colors, fonts or animations during this task.
>
> Do not implement authentication, database operations, AI functionality or real backend integrations. Do not introduce new dependencies unless genuinely necessary.
>
> Prepare a concise implementation plan and stop for my approval.
>
> After implementation, compare browser screenshots against overview\.webp, correct meaningful visual differences, run our existing verification commands, update the plan and report using our established reporting format.

## Goal and scope

Replace the Overview placeholder for both development projects with a representative dashboard for the [visual foundation milestone](../docs/product/roadmap.md). Cover the UI portion of [OVER-01 through OVER-05](../docs/product/requirements.md#43-overview-and-activity-core). Authentication, persistence, real data and mutations, and AI integrations are outside this slice.

## Context and decisions

- [overview.webp](../docs/design/overview.webp) is the primary reference. Reuse the shell, route structure, fixtures and development entry from [plan 03](03-workspace-shell-and-navigation.md). Follow the [frontend stack](../docs/architecture/tech-stack.md#2-frontend-ecosystem) and approved [Looseleaf design system](02-initial-design-system.md).
- The repository uses React 19.3.1, React Router 8.5.4, Tailwind 4.3.5 and Vite 8.4.4. Use the existing nested route, outlet context and `projectPath` helper. Consult version-specific official documentation before any router API change beyond the patterns already in use.
- Keep Maya Raman as the signed-in fixture profile. Use distinct HackStellar and Fieldnotes content with a fixed sample date so deadlines, calendar and recent activity agree across screenshots. Use neutral membership language per PROJ-04.
- Use the project brief's visual treatment for Project Pulse. Show ordinary task and milestone facts derived from the sample data. The approved overview requires useful counts without AI. Preserve the reference's highlighted callout as a dated priority or milestone, with any AI follow-up marked unavailable if shown.

## Design

- **Desktop.** Keep the greeting, project name and description, and counters on the mint desk above the ruled task sheet. Place the taped Pulse and recent activity in the center, and the month calendar, conversations and graph-paper canvas preview in the narrower right column. Place the five quick-action notes alongside recent documents underneath. Follow with compact team and linked-resource sections below that composition so the requested additions fit without displacing the reference panels.
- **Responsive.** Use a grid sized to the shell's content area, with two columns when space allows and a readable single-column order on phones. Preserve shell drawer and rail behavior. Use existing `Paper`, `StickyNote`, `Avatar`, `Badge` and `Icon` primitives, surface and type tokens, and scoped overview styles for composition and the static canvas preview.
- **Data.** Add a typed, project-keyed overview source and a separate development-only fixture module. Keep tasks, milestone dates, shared channel previews, attributed activity, documents, canvas, members and resources together per fixture. Exclude private DMs, restricted channels and vault content. Render a useful empty state with links, use shell loading behavior for pending navigation, and show a distinguishable unavailable state on load failure. The development entry provides the fixture source.
- **Navigation.** Use the existing project-scoped module routes for tasks, conversations, documents, canvas, members, resources and vault where applicable. Activity and dashboard entries with a relevant route may link to the containing module. Make the module-level destination and preview availability clear. Render creation, upload, secret entry, resource-detail and other unavailable operations as visibly unavailable when shown. Calendar and canvas previews are read-only.

## Dependencies and cost

Use the installed stack and available browser tooling. Expected external cost is ₹0.

## Implementation steps

- [x] 1. Add the overview model and development fixtures under `apps/web/src/features/overview/`. Wire the source into the existing workspace route and development entry. Check both project routes, switching, and empty and unavailable data.
- [x] 2. Implement the dashboard and scoped styles with existing Looseleaf components and semantic tokens. Check content, module links, unavailable actions and desktop, tablet and mobile layout.
- [x] 3. Capture browser screenshots at 1440 px and 390 px, plus a reference-aspect desktop view if useful. Compare directly with `overview.webp`, correct meaningful differences and save final evidence under `docs/design/verification/`. Verify browser behavior and run the repository checks.
- [x] 4. Record results, deviations and limitations here, update the checklist and index, and report using the headings in `AGENTS.md`.

## Acceptance and verification

- Opening `/` or a known project's Overview in development shows its fixture dashboard inside the existing shell. Switching projects updates the dashboard and all its module links. The shell's Dev preview label identifies the data as sample content.
- The dashboard includes every requested section, follows the reference's visual hierarchy on desktop, and remains readable and usable without horizontal page overflow at 390 px. Verify keyboard order, visible focus, shell navigation, reduced motion, contrast, and browser errors. Exercise loading, empty and failed reads through the overview source in browser verification.
- Existing module destinations open with their current availability messages. Unavailable actions do not simulate writes or integrations.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm format:check` and `git diff --check`. Verify the built preview excludes the development dashboard, fixture data and gallery.

## Risks and open questions

The reference is desktop-only and several destination modules are placeholders. Mobile layout and placing team and resources below the reference composition are proposed defaults. There are no blocking design questions.

## Result (close-out)

- Implemented the development-only Overview in `apps/web/src/features/overview/` and wired the project-scoped source in `workspace-routes.tsx` and `main.tsx`. Both fixture projects show the complete dashboard. Team and linked resources sit below the reference composition. The sample pulse shows project facts and a milestone priority. Module links open the existing destinations, and quick actions are explicitly unavailable.
- Compared the Chromium render at 1440 × 810 against the reference resized to the same aspect. Tightened the middle column and lower row, aligned the compact calendar and canvas, toned down the tape, and fixed a second scrollbar caused by positioned descendants escaping the scroll container. Increased contrast for small text on the mint desk. Saved [desktop](../docs/design/verification/overview-desktop.webp), [mobile](../docs/design/verification/overview-mobile.webp) and [scrolled mobile](../docs/design/verification/overview-mobile-details.webp) captures.
- **Pass** `pnpm lint`, `pnpm typecheck`, `pnpm build`, formatting of all changed application files, and `git diff --check`. **Fail** root `pnpm format:check` reported the same 88 files as a clean copy of the baseline commit. The overview introduced no formatting failures.
- **Pass** Chromium layout checks at 1440, 1024, 768, 390 and 320 px without horizontal page or content overflow. Verified both projects, current project links, disabled quick actions, calendar date and milestone markers, keyboard skip and focus states, mobile drawer dismissal and focus restoration, and reduced motion. Exercised pending, empty and failed reads by replacing the fixture source response in the browser session. Unknown projects showed the existing recovery page. The normal preview run reported no browser errors.
- **Pass** Production preview showed the neutral entry at the root, a direct project URL and the gallery URL. Built assets excluded the overview, fixture identities and gallery. Added no dependencies or services. External spend was ₹0.
- User visual acceptance is pending. The remaining representative Tasks and Chat pages keep the visual foundation milestone in progress.

### Scale and paper layout follow-up

- Matched the previous 125% browser zoom for desktop overview copy and sidebar labels at 100% zoom through shared root type and spacing. Removed workspace CSS zoom. In Chromium, the same overview copy measured 17.875 CSS pixels at 100%, versus 14.3 before, and sidebar labels measured 20.625 versus 16.5 before.
- Let sections size to their own content, set the activity on the desk with rules, and gave documents a shared paper surface with simple row rules. Wide screens keep three columns. The 1440 px layout uses two columns and moves calendar, messages and canvas into the next row. Mobile task details sit beneath their titles when space is tight.
- Updated [wide desktop](../docs/design/verification/overview-wide.webp), [1440 px desktop](../docs/design/verification/overview-desktop.webp), [mobile](../docs/design/verification/overview-mobile.webp) and [scrolled mobile](../docs/design/verification/overview-mobile-details.webp) captures. Rechecked 1834, 1440, 1024, 768, 390 and 320 px, navigation, collapsed rail and switcher positioning, mobile drawer, gallery, `pnpm lint`, `pnpm typecheck`, `pnpm build`, and changed-file formatting. The root formatting check still reports the same 88 baseline files.

### Activity, members and resources follow-up

- Gave recent activity a blue taped sheet, team members a mint roster with individually colored avatars, and linked resources a yellow list with ruled rows. Kept the two lower sheets together on wide screens and stacked them on phones. Refreshed the overview screenshots and added a [desktop detail capture](../docs/design/verification/overview-desktop-details.webp) showing all three sections.
- Verified the distinct surface and avatar colors, linked module destinations, and overflow at 1834, 1440, 390 and 320 px in Chromium. Lint, typecheck, build and formatting for the changed overview files passed.

### Compact stationery follow-up

- Matched the neighboring cream sheets for all three sections. Activity uses a blue-taped log with highlighted references. Team members use a compact portrait roster under mint tape. Linked resources use a clipped sheet with colored slips and icons based on resource type.
- Updated the [desktop detail](../docs/design/verification/overview-desktop-details.webp) and [mobile detail](../docs/design/verification/overview-mobile-details.webp) captures. Checked both projects, preview links, and layouts at 1834, 1440, 390 and 320 px in Chromium. Lint, typecheck, build, and overview formatting passed.

## What we learned

Give a route-level scrolling region a positioned container when visually hidden labels or decorations use absolute positioning. Otherwise descendants can contribute overflow to the outer workspace viewport. Exact-aspect comparison helped tune the dashboard shelf heights while retaining the approved workspace shell.

The temporary Vite process from visual verification survived close-out and blocked the next `pnpm dev`. Stopped that process and the temporary Chromium instance. [AGENTS.md](../AGENTS.md#commands-and-verification) now requires tracking verification processes and confirming that their ports are released before handoff.
