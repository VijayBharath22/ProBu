# 02 · Initial ProBu design system

Status: done

**Request**

> Build the initial ProBu design system.
>
> Read AGENTS.md and our approved technology specification. Study the three design system reference boards inside docs/design/ as the primary visual reference, and inspect the other application screen references to understand how the components will be used.
>
> Use Looseleaf as our design system foundation:
>
> - [https://github.com/kevintngo/looseleaf](https://github.com/kevintngo/looseleaf)
> - [https://kevintngo.github.io/looseleaf/#/](https://kevintngo.github.io/looseleaf/#/)
>
> Inspect its actual source code, documentation, available components and integration approach before implementing anything. Reuse existing components where appropriate rather than recreating everything from scratch.
>
> Introduce Tailwind CSS v4 and the necessary UI primitives according to our approved stack.
>
> Establish centralized design tokens for colors, typography, spacing, borders, radii, shadows, paper textures and interaction states.
>
> Build reusable foundational components based on our reference boards, including buttons, inputs, badges, paper panels, sticky notes, tabs, dropdowns, dialogs, tooltips, avatars and other relevant primitives.
>
> The design must preserve our distinctive paper-inspired visual identity. Avoid generic SaaS styling, excessive boxed layouts, unnecessary gradients and decorative elements that are not supported by our references.
>
> Create a development-only component gallery where I can inspect the design foundations, reusable components and their interaction states.
>
> Focus on the light theme. Do not build complete application pages, authentication, database functionality, AI integrations or dark mode yet.
>
> Keep the implementation simple and avoid speculative components that we may never use.
>
> First inspect the repository, Looseleaf and the reference designs. Present a concise implementation plan covering the integration approach, design tokens, components and file organization. Stop for my approval before implementing.
>
> After implementation, verify the gallery visually using browser screenshots, compare it against the original references, and run our existing lint, typecheck and build commands. Do not introduce additional automated testing infrastructure for this task.

## Goal and scope

Ship the light design system portion of the roadmap’s visual foundation. Developers can inspect tokens and interact with the primitives in a local gallery. Full pages, workspace navigation, calendar, command palette, drag-and-drop, editor, authentication, database features, AI integrations, and dark mode are outside this plan.

## Context and decisions

- [AGENTS.md](../AGENTS.md), [technology specification §2](../docs/architecture/tech-stack.md#2-frontend-ecosystem), [requirements §9](../docs/product/requirements.md#9-experience-and-design-requirements), and [roadmap](../docs/product/roadmap.md#now--establish-the-visual-foundation) govern this work. The React 19.3.1 and Vite 8.4.4 web workspace has a minimal entry point. Keep the development health proxy and existing workspace scripts.
- The [Foundations](../docs/design/probu-design-system-1.webp), [Components](../docs/design/probu-design-system-2.webp), and [Paper & patterns](../docs/design/probu-design-system-3.webp) boards govern the visuals. The nine app screen references show ruled task columns and document trees, a graph-paper chat history and canvas, plain document and detail panels, and badges reused in task, vault and intelligence metadata. Use small compositions to check that the primitives work together.
- Inspected the [Looseleaf source at 4bdb647](https://github.com/kevintngo/looseleaf/tree/4bdb647940e2fefb3cebb394f3bad25c766a27d2), its recipe and paper implementations, the public registry payloads, and the [live demo](https://kevintngo.github.io/looseleaf/#/) rendered in Chromium. It distributes editable React source via shadcn, uses Radix for complex interactions, and draws with token-driven ink recipes behind semantic DOM controls. Paper includes ruling, grid, grain and tape support. Even individual registry items pull in shared engine files and textures, so review their file and package footprint before importing. Retain MIT notices and record the imported source revision.
- Proposed integration uses a pinned shadcn CLI to inspect and stage selected Looseleaf registry items in a scratch copy of the web workspace. Review generated files, dependencies and theme changes, then bring the selected source and required support into ProBu. Verify provenance against the inspected revision and use that revision’s source for selected items if the live registry differs or generation fails in the pnpm workspace. Keep the Radix parts and APIs from Looseleaf, and adapt recipes or CSS where the boards specify flatter controls and lighter grain. [Looseleaf registry notes](https://github.com/kevintngo/looseleaf/blob/4bdb647940e2fefb3cebb394f3bad25c766a27d2/notes/registry.md) · [shadcn registry namespaces](https://ui.shadcn.com/docs/registry/namespace)
- The third board depicts Material Symbols and the approved stack prefers Looseleaf icons. Use matching Looseleaf glyphs first with the board’s small, rounded visual weight and accessible names on icon-only controls. Note any missing glyph needed by this scope.

## Design

- **Tokens.** Keep ProBu’s palette and semantic roles in `apps/web/src/styles/tokens.css`. Cover mint desk, cream paper, alternate paper and brighter card stock, dark ink, muted text and rules, orange actions with a deeper hard edge, yellow selection, purple AI, feedback roles, and yellow/mint/lilac/peach/blue sticky stock. Take initial values from the Foundations board and adjust text or state tokens where contrast requires it. Map the needed Looseleaf and shadcn variables onto these tokens and expose utility roles with Tailwind v4 `@theme inline`. [Tailwind Vite setup](https://tailwindcss.com/docs/installation/using-vite) · [Tailwind theme variables](https://tailwindcss.com/docs/theme)
- **Type and paper.** Use locally bundled Space Grotesk for UI, Space Mono for IDs and code, and Caveat for short annotations. The upstream license files confirm SIL OFL 1.1 for all three. Keep their notices with the fonts. Use the board’s 4px spacing scale (4, 8, 12, 16, 24, 32, 48), modest control radii, roughly 1.5px control outlines, a 2px hard button edge, subtle paper elevation, and restrained grain, ruling, grid and optional tape. Centralize default, hover, pressed, selected, focus-visible, disabled and invalid treatments. Use the board’s 3px focus ring and short transitions, with motion reduced according to user preference. [Space Grotesk license](https://github.com/google/fonts/blob/main/ofl/spacegrotesk/OFL.txt) · [Space Mono license](https://github.com/google/fonts/blob/main/ofl/spacemono/OFL.txt) · [Caveat license](https://github.com/google/fonts/blob/main/ofl/caveat/OFL.txt)
- **Primitives.** Start from Looseleaf Button, Input, Textarea, Checkbox, Radio Group and Switch. Show primary, secondary, ghost, destructive outline, highlight and AI button treatments, search and invalid fields, and accessible form labels. Adapt Badge for status, priority and tags, Avatar for initials and groups, and Icon for shared actions. Use Looseleaf Paper and Sticky Note for plain, ruled and grid surfaces and the five note colors. Adapt Tabs, Dropdown Menu, Dialog with a confirmation example, and Tooltip. Include compact progress, inline feedback, a skeleton and a dashed empty state. Build the empty state with existing paper and icon pieces to keep its appearance and dependencies small.
- **Gallery.** Serve `/dev/design-system` with a development-gated dynamic import in `main.tsx`. Keep examples, gallery CSS and local fixture data in `apps/web/src/features/design-gallery/`. Show foundations, controls, paper and feedback on a mint desk with cream sections. Use simple anchor navigation and a single-column layout at phone width. Demo actions stay local to the gallery. [Vite environment constants](https://vite.dev/guide/env-and-mode.html)

## Dependencies and cost

Add matching Tailwind CSS v4 and `@tailwindcss/vite` versions to the web workspace. Use Radix and only the supporting packages used by the selected sources, expected to include `class-variance-authority`, `clsx` and `tailwind-merge`. Use shadcn as a generation tool and keep one root pnpm lockfile. Confirm compatible stable versions and document the exact additions during implementation. No external runtime services or expected spend.

## Implementation steps

- [x] 1. Configure Tailwind in `apps/web/vite.config.ts` and shadcn aliases in `apps/web/components.json` and the web TypeScript/Vite config as needed. Stage registry generation and review the dependency diff.
- [x] 2. Add the stylesheet, fonts, semantic tokens and minimal Looseleaf styles under `apps/web/src/styles/`. Add adapted primitives under `src/components/ui/`, with required ink code in `src/lib/ink/` and support files only as imported. Check each group in the gallery as it is added.
- [x] 3. Wire the development-only entry and add responsive, interactive examples with local fixtures. Document the local gallery URL and upstream provenance.
- [x] 4. Verify visually and with the existing repository checks. Record results, screenshot links and any justified deviations in this plan and close out the index.

## Acceptance and verification

- When running the web dev server, `/dev/design-system` displays the light foundations and reusable primitives, with labeled, interactive examples and loading, empty and error states. A production preview render at that URL falls back to the existing app entry, and emitted assets contain no gallery module or fixtures.
- Capture browser screenshots at 1440px and 390px, including overlay and focus examples. Compare typography, spacing, control edges, palette, paper texture and elevation against all three boards and correct meaningful differences. Check for clipping and horizontal overflow, keyboard navigation, menu and tab arrows, dialog focus trapping and restoration, Escape dismissal, labels, hover and focus tooltips, contrast and reduced motion.
- Run `pnpm lint`, `pnpm typecheck` and `pnpm build`. Use manual browser checks with available browser tooling, with no new test infrastructure.

## Risks and open questions

Some upstream ink recipes set visual details directly. The implementation uses token aliases and targeted component adaptations. Registry integration used a shadcn dry run followed by importing the selected source from the pinned revision.

## Result (close-out)

- Implemented the light tokens, adapted Looseleaf primitives, and the development-only gallery at `/dev/design-system`. See [web styling](../apps/web/src/styles/), [shared UI](../apps/web/src/components/ui/), and [gallery examples](../apps/web/src/features/design-gallery/).
- Inspected the generated registry dependency tree with a shadcn 4.24.1 dry run. Imported from the inspected Looseleaf commit to keep the source pinned and apply only the needed CSS and packages. Used individual Radix packages. Adapted control surfaces, badge tones, and skeletons to use flat CSS, retained the underlying Radix behavior, and removed Looseleaf’s automatic remote font loading. Kept ProBu’s existing strict TypeScript and lint checks and adapted the imported source to them. Darker action and status text tokens preserve contrast on the light stocks.
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` passed. Chromium confirmed keyboard navigation in menus and tabs, dialog focus trapping and restoration on Escape, tooltip display on focus and hover, the field focus ring, the empty-state restore action, reduced motion, and no horizontal overflow at 390px. Sample core text/surface contrast ranged from 5.15:1 to 10.49:1. Production preview served the normal entry at the development URL and emitted no gallery module or fixtures. The gallery requested only same-origin resources and produced no browser errors.
- Compared the rendered palette, type, control edges, overlays, paper ruling and notes with the three boards. Saved [desktop](../docs/design/verification/design-gallery-desktop.webp), [mobile](../docs/design/verification/design-gallery-mobile.webp), [dialog and keyboard focus](../docs/design/verification/design-gallery-dialog.webp), and [mobile dialog](../docs/design/verification/design-gallery-mobile-dialog.webp) screenshots. No new test infrastructure or external cost.
- The user accepted the initial design system. Defer refinement of styling, typography, colors and motion until representative application pages are available for comparison. Keep shared visual values in [the semantic tokens](../apps/web/src/styles/tokens.css) and [reusable components](../apps/web/src/components/ui/) as those pages are built. The checklist is complete and the plans index records this plan as `done`.

## What we learned

Review registry output in a scratch directory before applying it. A single item can bring in the full upstream theme, remote font setup and unrelated dependencies through transitive registry items.
