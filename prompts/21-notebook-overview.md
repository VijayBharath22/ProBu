# 21 · Notebook Overview

Status: done

**Request:**

> /home/vijay/Projects/ProBu/docs/design/verification/overview-concepts/overview-13-notebook-spread-v2.png
> /home/vijay/Projects/ProBu/docs/design/verification/overview-concepts/overview-14-notebook-mobile.png
> this is the new desgin for overview page
> make this
> proper fit in one page
> no scroll in this page
> make the same as shown in the image
> but before this
> once push the existing codes and then start this

**Mobile clarification:** “for mobile follw thje same as shown in my design page”

## Goal and scope

Make the project Overview look like the supplied Looseleaf notebook. Fit the desktop spread inside one viewport at normal text size and follow the continuous notebook layout shown in the mobile reference. Keep the Overview useful with real project data and direct links to source resources. This is a follow-up to the Overview portion of Plan 20.

## Context and decisions

- Use the [desktop reference](../docs/design/verification/overview-concepts/overview-13-notebook-spread-v2.png) at 1440 × 900 and the [mobile reference](../docs/design/verification/overview-concepts/overview-14-notebook-mobile.png) at 390 × 2420. The corresponding local HTML is a visual reference. Build the app with its existing React components and semantic CSS.
- The mobile reference is 2420 px tall and shows one continuous notebook. Follow that layout and allow vertical scrolling on mobile, with the workspace navigation accessible at the bottom of the screen. The one-screen target applies to desktop at normal text size. At very short desktop heights or large text zoom, allow the notebook content area to scroll so links and readable text remain reachable.
- The current live and development routes share `OverviewView`, with live data through `overview-adapters.ts` and project-scoped React Query. Reuse the existing Looseleaf tokens, paper and tape treatments, fonts, icons and links. Installed versions include React 19.3.1, React Router 8.5.4 and Vite 8.4.4. Check version-specific official documentation before changing any library integration or API.
- The [requirements](../docs/product/requirements.md#43-overview-and-activity-core), [stack](../docs/architecture/tech-stack.md), [database model](../docs/architecture/data-model.md) and [roadmap](../docs/product/roadmap.md) govern data and access. The task board, chat, document, canvas, account and settings routes keep their existing navigation and behavior.

## Design

### Layout and interactions

- **Desktop:** Use the Overview's compact workspace rail, teal desk, rounded brown cover, cream ruled pages, center spine, margin line, punched holes and red ribbon. Place the local date, project name, greeting, progress ring, status strip, task rows and chat rows on the left. Place the handwritten activity heading, two agent notes, short activity timeline, and stacked document and canvas cards on the right. Keep notebook decorations out of the accessibility tree. Scope shell and CSS changes to Overview.
- **Mobile:** Use the compact project header, single ruled sheet, ribbon and bottom workspace navigation from the reference. Keep its section order in one continuous column. Show the greeting and progress, then tasks, chats, agent notes, activity, documents and finally canvases. Reserve space for focus outlines and safe-area insets, and keep the last canvas card clear of the bottom navigation. Use the existing project switcher, account control and module links.
- Show up to three tasks, three chat rows, two agent notes, three activity events, two documents and two canvases. Fit these bounded lists with responsive spacing and line limits. Use links to reach the full modules. Per approval, task checkboxes complete real tasks through the existing authorized move endpoint, using the task version and board revision from the Overview. Report failures, refresh the summaries after a move, and restore focus when the completed row leaves the list. Task titles open the existing detail view. New task opens the existing creation dialog through the Tasks route.
- Keep loading, empty and retry states inside the same notebook frame. Failed supporting queries can show a retry or module link in their own section. Disabled controls and empty modules should communicate clearly. Keep compact links reachable with keyboard, touch, reduced motion and visible focus.

### Data and access

- Use the existing authorized data adapter for date, project, greeting, task summaries and statuses, chat excerpts, actor attribution, recent activity, document titles and canvas metadata. Display the five workflow segment counts by extending the existing Overview response with an additive status-count field calculated from the already-authorized board snapshot. Keep the completion ratio aligned with the existing completed and total task counts. No database schema or new query is needed.
- Use active claims and attributable activity for agent notes. Show timestamps when available and omit example-only claim-expiry copy. Use the existing allowed chat excerpts. Private DMs, human-only channels and their derived metadata stay out of Overview. Unavailable unread counts are omitted.
- Recent documents are metadata cards. Recent canvas cards may reuse the one already authorized bounded scene preview. Other canvas cards use a metadata-only thumbnail treatment. Human-only resources keep their lock indicator and current metadata rules. All source links flow through their normal authorization checks. Keep fixtures development-only and maintain project-scoped caching and auth boundaries.

## Dependencies and cost

Use existing dependencies and local reference images. No migration, deployment, new service or external spend is required.

## Implementation steps

- [x] 1. Add the notebook display data, authoritative workflow counts and task version details. Verify counts and access rules on disposable PostgreSQL.
- [x] 2. Build the shared notebook composition and route-scoped navigation. Reuse task creation, completion and resource links. Verify keyboard focus and task retry behavior.
- [x] 3. Implement the continuous mobile notebook with bottom workspace navigation. Check keyboard, touch, reduced motion, loading, empty and retry states. Keep the supplied PNGs as the design inputs.
- [x] 4. Verify preview and signed-in routes with synthetic data. Review desktop and mobile screenshots, focus, overlapping cards, resource links, shorter viewports and project switching.

## Acceptance and verification

- At 1440 × 900, the populated notebook spread, cover and shell remain visible in one viewport. Verify zero scroll range on the route and notebook, with no overlapping or clipped controls.
- At 390 × 844, the Overview scrolls vertically through all sections in the same order as the mobile reference and has no horizontal scroll range. The bottom workspace navigation stays reachable and the last canvas card can scroll fully into view. Compare a full-height capture to the reference and check long names and safe-area spacing. At larger text zoom and shorter desktop heights, test the readable overflow fallback.
- Task, chat, document and canvas links open the correct resources. Task progress and status legend reflect board data. Restricted chat and private DM data remain absent, and permitted human-only metadata follows the existing behavior.
- Run `pnpm lint`, focused formatting checks, `pnpm typecheck`, `pnpm build` and `pnpm test:overview` against isolated PostgreSQL. Capture populated and empty desktop and mobile browser evidence using the existing development server if available.

## Risks and open questions

The mobile notebook height will vary with the available project data. Match the reference at the populated fixture size and let loading or empty sections use their natural height.

## Result (close-out)

- The existing branch was pushed at `bb704db` before application work. The user accepted the visuals. The [live project rollout](22-live-project-visual-rollout.md) verifies them on the signed-in production build.
- Implemented the eight approved sections in `features/overview`, with shared notebook styling, an Overview rail and mobile navigation. Authorized task completion uses the existing versioned move endpoint. Historical completion attribution now uses the recorded destination column. No database schema or dependency changes.
- Live document cards use authorized metadata. The existing bounded projection supplies at most one live canvas diagram. Other canvas cards use metadata and a canvas icon.
- Chromium confirmed zero scroll range at 1440 × 900, 1366 × 768, 1280 × 800 and 1024 × 768. At 390 × 844 and 320 × 640, the notebook scrolls vertically with no horizontal overflow. At 768 × 540, the desktop fallback permits scrolling to reach the remaining content.
- Chromium verified loading, retry, empty states, project switching, focus return from the task dialog and the mobile drawer, and individually reachable and focusable card links. Signed-in checks verified completion after a simulated failure, progress and activity updates, document and canvas links, and absence of restricted chat.
- `pnpm lint`, focused formatting, `pnpm typecheck`, `pnpm build` and `pnpm test:overview` passed. The PostgreSQL test covered workflow counts, access, historical attribution, idempotent completion and restricted content. Existing chunk size and compiler directive warnings appeared during build. Browser zoom, physical phones and screen readers were not separately exercised.
- Screenshots with synthetic data: [desktop](../docs/design/verification/notebook-overview/desktop.webp), [mobile viewport](../docs/design/verification/notebook-overview/mobile.webp), [entire mobile notebook](../docs/design/verification/notebook-overview/mobile-full.webp), [signed-in desktop](../docs/design/verification/notebook-overview/signed-in-desktop.webp), [signed-in mobile](../docs/design/verification/notebook-overview/signed-in-mobile.webp), [empty desktop](../docs/design/verification/notebook-overview/empty-desktop.webp) and [empty mobile](../docs/design/verification/notebook-overview/empty-mobile.webp).
- No external service costs. The temporary API and PostgreSQL were stopped, and their ports are free. The existing development server remains available.
- After rollout, the user asked to use the shared workspace navigation on Overview. The standard desktop sidebar and mobile drawer replace the dedicated Overview rail and bottom bar.

## What we learned

The mobile design source describes the visual sequence across 2420 pixels. Treat its content order and a one-screen mobile viewport as separate constraints when evaluating the layout.
