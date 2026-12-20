# Plan 20 · Baseline visual audit

The screenshots show the current application and its existing development previews before Plan 20. Chromium captured the desktop at 1440 × 1000 and the phone layout at 390 × 844. The contact sheets scale those captures for comparison.

- [Desktop contact sheet](baseline-1440.webp)
- [Mobile contact sheet](baseline-390.webp)
- [Document focus detail at desktop size](document-focus-detail.webp)

The initial workspace and gallery checks located the development routes and accepted artifacts. For the authenticated audit, an isolated Vite/API pair ran the current source against a disposable local PostgreSQL database populated via ordinary application services. All names and content are fictional. The browser used a real email session for the isolated project. The isolated environment disabled OAuth, and the sign-in screenshots therefore show provider unavailability. No shared database records were used.

## Reference comparison

| Surface | Live observation | Approved reference |
| --- | --- | --- |
| Shared shell and gallery | The cream/mint materials are already consistent with the visual foundation. The global project strip and sidebar repeat identity. At phone width the strip truncates the project name beside logout. | [Workspace](../workspace-desktop.webp), [mobile drawer](../workspace-drawer.webp), [gallery](../design-gallery-desktop.webp) |
| Sign-in | The accepted two-column hierarchy and headline are visible at 1440 px. The activity sheet compresses long event lines and agent annotations. On phone, the brand and form stack in the expected order. | [Sign-in](../../authentication/01-sign-in.png), [mobile sign-in](../../authentication/06-mobile-sign-in.png) |
| Overview | The live route displays two plain lists. The current development preview still uses the approved greeting, numerical progress, task sheet, activity rail and grouped content. | [Approved Overview board](../../overview.webp), [verified desktop](../overview-desktop.webp), [verified mobile](../overview-mobile.webp) |
| Chat | The paper-grid conversation and shared details follow the accepted preview. Separate side navigation, room heading, formatting row and composer reduce continuous conversation space. | [Chat refinement](../chat-refinement-desktop.png), [mobile](../chat-refinement-mobile.png) |
| Tasks | The five workflow columns and lined paper remain. Borders and labels carry too much visual weight for short titles, especially when the mobile board is partially visible. | [Tasks](../tasks-desktop.webp), [mobile](../tasks-mobile.webp), [task detail](../task-detail-desktop.webp) |
| Canvas | The index is a standalone form and list. The editor runs below the project strip and the metadata form. On mobile the metadata occupies much of the visible area before the drawing region starts. | [Accepted live editor](../canvas/desktop.png), [mobile editor](../canvas/mobile.png) |
| Documents | The tree and layout are close to the preview. Prose, heading hierarchy and editor focus need refinement. | [Expanded Documents](../documents-preview-expanded-desktop.png), [mobile editor](../documents-preview-editor-mobile.png) |
| Vault, Members and Agents | The baseline confirms the accepted Vault surface and both Members tabs. The shared shell accounts for the largest visible difference. The isolated Vault and connected-agent list are empty. | [Vault](../vault-preview-desktop.webp), [AI Agents](../agents-preview-desktop.png), [connection wizard](../agents-wizard-desktop.png) |

## Reproductions

- **Documents focus, reproduced at both widths.** Clicking in the editable region focused the Tiptap element with `tabindex="0"` and Chromium matched `:focus-visible`. Its computed outline was `3px solid rgb(49, 95, 182)`. The selector covering `[tabindex]:focus-visible` in `styles/components.css` explains the perimeter outline. Typing a synthetic sentence, leaving the document and reopening it confirmed a persisted edit.
- **Canvas outline, unresolved.** Clicking the drawing viewport at both widths left focus on the workspace content landmark, which had no visible outline for that interaction. This baseline leaves keyboard entry, tool-specific and node/inline editing paths open for diagnosis. Inspect their focus states before changing styles.
- **Canvas table overflow, reproduced at both widths.** A narrow database table with a long schema and data type overflowed its own node bounds in the live editor. The browser measured text past the right edge by 169 px for the header schema and 315 px for the row type at the desktop zoom used, and 132 px and 246 px on the phone. Those measurements are relative to the rendered node at the current zoom. The name column has ellipsis, while the type and header fields lack equivalent constraints.
- **Live Overview comparison, reproduced.** `features/projects/routes.tsx` renders the live task/chat summary and `features/workspace/workspace-routes.tsx` sends the development route through the accepted Overview components. Both paths appear side by side in each contact sheet.

The baseline used browser observations and targeted reproductions. The implementation regression suites, hosted sessions, software keyboard behavior and assistive technology matrix are pending the implementation slices.

## Implementation review

- [Slice 1 gallery and workspace shell](slice-01/README.md) is integrated. The record includes the approved preview and authenticated screenshots.
- [Slice 2 retained sign-in preview](slice-02/README.md) includes the desktop and mobile captures. The original Overview is restored.
