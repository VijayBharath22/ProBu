# Slice 1 · Gallery and workspace shell review

The approved Looseleaf refinement and workspace shell are integrated into the application. This first table records the development preview used for visual review. Chromium ran at 1440 × 1000 and 390 × 844. The mobile gallery is a full-page capture of the scrollable example.

| View | 1440 px | 390 px |
| --- | --- | --- |
| Typography and controls | [Gallery](gallery-1440.webp) | [Gallery](gallery-390.webp) |
| Workspace with the accepted Overview fixture | [Workspace](workspace-1440.webp) | [Workspace](workspace-390.webp) |
| Navigation | [Collapsed rail](rail-1440.webp) | [Open drawer](drawer-390.webp) |
| Account controls | [Account menu](account-1440.webp) | [Account menu](account-390.webp) |
| Confirmation | [Destructive dialog](confirmation-1440.webp) | |

The gallery pairs a reading sample with a compact working list to show the same type system at two densities. The shell moves the ProBu wordmark to a full-height desktop sidebar and into a compact mobile bar. Account settings and the sample Log out action live at the bottom of the sidebar and drawer. The accepted Overview still uses its fixture until Slice 2. The preview Log out control displays an explicit fixture message.

## Authenticated application

The same shell was verified using real sessions and a migrated disposable PostgreSQL database. The Overview in these screenshots still uses its current live content. Slice 2 covers the Overview presentation.

| View | 1440 px | 390 px |
| --- | --- | --- |
| Workspace | [Live workspace](live-shell-1440.webp) | [Live workspace](live-shell-390.webp) |
| Drawer | | [Live drawer](live-drawer-390.webp) |
| Account controls | [Live account menu](live-account-1440.webp) | [Live account menu](live-account-390.webp) |

## Checks

- Passed Chromium interactions at both widths for search, sorting, Arrow Right tab navigation, empty/loading/error/retry states, task removal confirmation and cancellation, account-menu actions and Escape focus return, and switching projects. Desktop rail width and persistence across module links, mobile drawer touch target and focus return, and page width were also checked.
- Passed the skip link and landmark focus checks, plus the active navigation marker and keyboard outline in forced colors with reduced motion enabled.
- Passed root lint, typecheck and build. The build emits chunk-size and React compiler-runtime directive warnings. The compiled production JavaScript contains neither the refinement gallery nor the sample logout message. Preview-only styles are imported by development routes.
- Passed live sign-in, project switching, account settings, sign-out pending/failure/retry, server session revocation and blocked re-entry at both widths. Authorized old Intelligence and Resources URLs show their unavailable screen. A nonmember received the normal project denial.
- Passed 16 Auth and 5 Projects integration tests against separate disposable local databases. Editor-specific content focus is pending its own slice.

Preview routes are `/dev/design-system/refinement` and `/dev/workspace/projects/hackstellar/overview`. The temporary browser, application servers and database were stopped after verification. The already-running review server on port 5173 was left running.
