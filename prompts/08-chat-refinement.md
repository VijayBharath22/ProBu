# 08 · Chat interface and messaging refinement

Status: done

**Request:**

Refine and improve the existing ProBu Chat interface and messaging experience.

Read AGENTS.md, the product requirements, approved technology stack, docs/product/improvements.md, the completed Chat implementation plan and existing Chat source code.

The current Chat design is acceptable as a foundation, but several interactions and content presentation details need improvement before we proceed with backend development.

Preserve the existing Looseleaf paper-inspired visual identity, workspace shell, project navigation and overall application design.

## 1. Channel and conversation information

Make the conversation header clickable and provide a WhatsApp-inspired conversation information panel.

Include:

- Channel name and description.
- Channel creation date and creator.
- Conversation type and AI access status.
- Human participants and connected AI agents where applicable.
- Shared media and images.
- Shared documents, PDFs and other files.
- Shared links.
- Shared code snippets.
- Linked project artifacts, including GitHub pull requests, tasks and documents.
- Pinned messages and notification preferences where appropriate.

Provide category filters for browsing shared content.

Use realistic fixture data and ensure the panel respects conversation visibility and participant boundaries.

Adapt this experience appropriately for private direct messages.

## 2. WhatsApp-style message replies

The current implementation opens a separate thread panel whenever replying to a message. This creates unnecessary friction for simple replies.

Implement inline quoted replies as the primary reply interaction.

Requirements:

- A Reply action on every eligible message.
- Display the selected message and author above the main composer.
- Allow users to cancel the reply.
- Render the quoted message inside the newly sent message.
- Clicking the quotation should navigate to and highlight the original message.
- Handle edited and deleted original messages gracefully.
- Consider convenient double-click or swipe-to-reply shortcuts without interfering with text selection or scrolling.

Retain the existing thread functionality as a separate Start thread or View thread action for longer discussions.

Keep reply-to-message relationships distinct from thread-root relationships in the data model.

## 3. Emoji reactions

Implement WhatsApp-inspired emoji reactions for individual messages.

Requirements:

- Display a reaction action when hovering over or interacting with a message.
- Support keyboard and touch access to message actions.
- Provide a compact quick-reaction menu with common emojis such as thumbs up, heart, laughing, surprised and celebration.
- Include an option to open a complete searchable emoji picker.
- Support standard Unicode emojis, categories and skin-tone variations where applicable.
- Display selected reactions below the message with reaction counts.
- Allow the current user to add, change and remove their reaction.
- Allow users to inspect who reacted with each emoji.
- Support reactions on eligible human and AI-generated messages.
- Keep reactions consistent across the main conversation and thread views.

Also provide an emoji picker in the message composer for inserting emojis into ordinary messages.

Choose a maintained, suitable React emoji picker library after checking compatibility and license. Avoid unnecessary dependencies or mandatory third-party network requests.

Keep reactions as local preview state for now, with stable message and actor identifiers suitable for future database integration.

## 4. Code rendering

The current code presentation looks unfinished and resembles highlighted or selected plain text.

Implement a proper reusable code block component using our approved Shiki syntax highlighting approach.

Include:

- Syntax highlighting.
- Language indicator.
- Copy code button with feedback.
- Readable monospace typography.
- Appropriate background and contrast.
- Horizontal scrolling for long lines.
- Consistent spacing.
- Improved inline code styling.
- Plain-text fallback for unknown languages.

Ensure both human and AI-generated technical messages render correctly.

Avoid allowing code blocks to expand or break the conversation layout.

## 5. GitHub and project artifact previews

Replace generic dotted attachment boxes for GitHub artifacts with richer, recognizable preview components.

Support preview designs for:

- GitHub pull requests.
- GitHub issues.
- GitHub commits.
- ProBu tasks.
- ProBu documents.
- External links.

For GitHub pull requests, show relevant available metadata such as repository, title, PR number, author, status, description and change statistics.

Use recognizable GitHub iconography and appropriate status indicators.

Use clearly identified fixture metadata. Do not fabricate live GitHub information or implement actual GitHub API integration yet.

Keep artifact preview components reusable and separate from generic file attachments.

## 6. Attachment presentation

Improve the existing attachment UI to support the future presentation of:

- Images and screenshots.
- PDFs.
- Documents.
- Source code files.
- ZIP archives.
- General files.

Create appropriate preview components using safe local fixtures.

Prepare the interface for future drag-and-drop uploads, clipboard image pasting, upload progress, cancellation and retry.

Actual file uploading and object storage integration remain deferred. Do not simulate successful uploads or pretend that unavailable backend services are working.

## 7. Avatar and message appearance

The existing avatar colors are too light and visually weak.

Improve:

- Avatar colors and contrast.
- Avatar sizing where necessary.
- Distinction between human and AI agent identities.
- Message bubble spacing and readability.
- Message action placement.
- Composer appearance.
- Overall conversation visual hierarchy.

Use existing semantic tokens where possible. Keep the changes consistent with ProBu's notebook-inspired aesthetic.

Do not turn the entire application into a WhatsApp clone. Borrow its convenient messaging interactions while retaining ProBu's own visual identity.

## 8. Fix unwanted focus outlines

Currently, clicking the message composer or certain conversation regions can produce an unwanted black or blue rectangular outline around the entire area.

Investigate the actual cause in the existing CSS, component styles and focus behavior.

Remove unintended container-wide outlines during normal mouse interaction.

Check for similar behavior elsewhere in the workspace and correct the shared cause if appropriate.

Preserve clear and accessible keyboard focus indicators. Do not globally disable focus outlines or compromise accessibility.

## 9. Architecture and scope

Keep all changes within the existing development preview.

Maintain separation between:

- Presentation components.
- Conversation and message models.
- Temporary state and mutations.
- Future API integration.

Ensure project scoping and conversation visibility remain correct.

Human-only channels and private DMs must remain excluded from AI access, including reactions, attachments, quoted content and metadata.

Record any architectural implications for future persistent chat implementation.

Do not introduce database persistence, Better Auth integration, Socket.IO, live GitHub integrations, object storage, MCP operations or AI generation during this refinement.

Do not redesign unrelated application pages.

## 10. Planning and verification

Prepare a concise implementation plan using our existing template and stop for my approval.

After approval and implementation:

- Verify the improved Chat interface in the actual browser.
- Test inline replies, threads, reactions and emoji selection.
- Test reaction addition, modification and removal.
- Test channel information and shared content filters.
- Verify code highlighting and copy functionality.
- Verify GitHub artifact and attachment previews.
- Check mouse, keyboard and touch interactions.
- Verify focus behavior and responsive layouts.
- Ensure existing Chat functionality remains intact.
- Capture desktop and mobile screenshots.
- Run existing lint, formatting, typecheck and build checks.

Update the implementation plan, index and improvements document.

Report using our established reporting format.

Keep the implementation practical and avoid unnecessary abstractions or testing infrastructure.

This is our final dedicated frontend refinement before proceeding with the Neon database foundation and real backend functionality.

## Goal and scope

Refine the accepted [Chat preview](06-chat.md) before the Neon database foundation. Preserve the Looseleaf identity, workspace shell, project navigation and `chat.webp` as the visual baseline. Keep all functionality in the development preview. Persistence, Better Auth, realtime, uploads and object storage, live GitHub, MCP, AI generation and unrelated pages are outside scope.

## Context and decisions

- Read AGENTS.md, [CHAT-01–07 and privacy rules](../docs/product/requirements.md), the [approved stack](../docs/architecture/tech-stack.md), [roadmap](../docs/product/roadmap.md), [improvements](../docs/product/improvements.md), plan 06, and the existing Chat model, fixtures, preview store, routes, conversation UI and styles.
- Existing versions include Node 26.13.1, pnpm 12.29.0, React 19.3.1, React Router 8.5.4, Vite 8.4.4, react-markdown 10.1.0 and remark-gfm 4.0.1. Keep the existing Markdown pipeline and use locally loaded Shiki for fenced blocks. [Shiki 4.6.1 installation](https://shiki.style/guide/install) · [Shiki bundle options](https://shiki.style/guide/bundles)
- Proposed defaults are one reaction per actor per message, notifications as a conversation-scoped preview preference, read-only fixture pins, and explicit Reply controls on desktop and mobile. Evaluate double-click and swipe against native selection and scrolling. Ship the explicit controls alone unless a shortcut can be shown to preserve both behaviors.
- The roadmap currently defers messaging refinements until real use. On approval, record this bounded refinement before the Neon work while preserving the completed initial preview and the separate backend priorities.

## Design

- **Conversation information.** Turn the title and visibility label into a button that opens an accessible side panel on desktop and a sheet on mobile. Show channel description, creation date and creator attribution, visibility, human participants and connected agents where eligible. For DMs show only the two human participants and the private access label. Include pins where present and a clearly labeled local mute preference. Filter the current conversation's eligible content by All, Media, Files, Links, Code and Project artifacts. Link each entry to its source message. Include meaningful empty states and restore focus on close.
- **Replies and threads.** Add an optional `replyToMessageId` alongside the existing thread root. Keep quote selection with the relevant composer draft, show author and a short excerpt above the composer and allow cancellation. Resolve persisted-in-preview quotes from the current visible conversation. An edited source shows its current text and edit status. A deleted source shows the tombstone with no old text. Clicking a quote uses message navigation and highlights the source, opening or closing the thread view when needed. Keep Start thread and View thread as separate actions and preserve existing one-level threads.
- **Reactions and emoji.** Keep a common quick set (👍 ❤️ 😂 😮 🎉), then open the searchable picker for categories, skin tones and native Unicode. Reuse the picker for insertion at the composer selection and restore the caret. Group chips by emoji, show count and current-user state, and allow inspection of actor names. Choosing the current reaction again removes it. Choosing a different reaction replaces it. Store by stable message and actor IDs in the preview store so a thread root and its main-history row always show the same result. Human and AI-authored live messages support reactions. Deleted messages lose their reaction content.
- **Technical messages.** Route fenced blocks from the existing Markdown renderer to a reusable code block with a language label, local syntax tokens, exact clipboard text and success or failure feedback. Use a shared lazy highlighter and a small grammar set for fixture and common project languages. Keep unknown languages, pending loads and load failures readable as plain text. Render tokens as escaped React text. Preserve Markdown HTML and remote-image restrictions, distinguish inline code and keep long blocks scrollable within the bubble.
- **Artifacts and attachments.** Use separate typed models and reusable components. Seed labeled GitHub PR, issue and commit metadata plus ProBu task, document and external link previews. PRs show repository, title, number, author, status, summary and change counts when provided. Use recognizable icons and text status labels. File cards cover screenshots/images, PDFs, documents, source, ZIP and general files using safe local fixtures. Reuse both components in messages and the information panel. Leave upload controls visibly unavailable. Keep progress, cancellation, retry, drop and paste as future upload affordances supported by the layout and file component boundaries.
- **Appearance and focus.** Improve avatar contrast and AI distinction, message spacing, action placement and composer hierarchy using existing tokens and primitives. Reproduce the rectangular outline and inspect computed styles and active targets after pointer and keyboard interactions. Investigate the plain composer textarea, focusable history, dialog focus restoration, workspace content target and shared focus rules. Apply the narrowest evidenced fix and retain clear keyboard, skip-link and forced-colors focus indicators. Keep the mobile composer visible and panels independently scrollable.
- **Scope and future persistence.** Derive the panel, quote lookup, jump targets, pins, reaction actors and media from the visible conversation and project roster. Validate preview mutations against the actor, visible conversation, same-conversation message IDs and deletion state. Exclude restricted conversations and all derived data from agent views. Never resolve by ID globally or fetch metadata for links. Keep development fixtures off production routes. Future persistent Chat must authorize these reads and writes server-side, constrain quote and thread references to the same conversation, enforce unique message/actor reactions and recheck target access for notifications, search, retrieval, subscriptions, downloads and archive paths. Retention, notification delivery and durable access policy remain decisions for the backend plan.

## Dependencies and cost

Approval covers exact web pins for `emoji-picker-react@5.2.1` and `shiki@4.6.1` and the root lockfile. npm metadata reports MIT for both, React peer `>=16.8` for the picker and Node `>=20` for Shiki. The maintained picker documents React 19 support, native glyphs, search, categories and skin tones. Its native mode avoids remote emoji images. Lazy-load the picker and local language assets as needed and verify the network behavior in the browser. [Emoji Picker React](https://github.com/ealush/emoji-picker-react) · [Shiki](https://shiki.style/guide/bundles)

Actual external spend was ₹0. All preview data and rendering stay local.

## Implementation steps

- [x] 1. Extend `chat-model.ts`, `chat-preview.ts` and `chat-fixtures.ts` with scoped info, message relations, reactions, typed content and realistic seeds. Check stable IDs and allowed and denied cases, including related metadata and mutations.
- [x] 2. Update `conversation.tsx` and `project-chat.tsx` for quoted replies, source navigation and distinct thread actions. Check send, cancel, edits, tombstones, deep links and independent drafts and scroll positions.
- [x] 3. Add the reusable emoji picker, reaction controls and Shiki code block in the Chat feature. Update the web manifest and root lockfile. Check quick and full picking, add/change/remove, actor inspection, composer selection, shared thread state, formatting and clipboard and fallback behavior.
- [x] 4. Add reusable artifact and file previews and the conversation information panel. Check every preview type, filters, message navigation, permission boundaries, pins, local preferences and empty states.
- [x] 5. Refine Chat tokens and `chat.css`, reproduce and fix the focus issue, and check adjacent workspace surfaces. Verify desktop and mobile layout, keyboard and touch access, contrast, reduced motion and scroll containment.
- [x] 6. Run browser regressions and repository checks, capture screenshots and record results here. Update the plan index and improvements document with verified outcomes and remaining observations.

## Acceptance and verification

- When opening conversation information, show accurate fixture metadata, eligible participants and content for the active conversation. Each filter shows its own category and handles no results. Pins and content navigate to the source. Private DMs show only their participant roster. A nonparticipant or an agent attempting a restricted or wrong-project target gets no content, labels, counts, reactions or metadata.
- When replying in a conversation or thread, render the draft quote, support cancel and display the sent quote. Clicking it highlights the correct source even across main and thread views. Verify edited and deleted originals, separate thread actions, and no regressions to send, edit, delete, search, scroll, unread, links or project and conversation switching.
- When reacting, exercise the quick menu, complete search, categories, skin tone, counts, actor inspection, change and removal for human and AI-authored messages. Verify that the same message agrees across both views and that the composer inserts at the selected position. Reload resets preview state.
- When rendering technical content and attachments, verify human and AI code, aliases and unknown languages, long-line containment, copied text, blocked remote Markdown embeds and all fixture preview kinds. Check the network with pickers and previews open for first-party assets only. Verify that uploads remain visibly unavailable and production output excludes fixtures and preview assets.
- Use an actual browser at 1440×810 and 390×844 with hover, mouse click, Tab, Escape and emulated touch. Check loading, empty, unavailable and recovery states, keyboard return focus, reduced motion and selection/scroll behavior. Capture desktop and mobile screenshots in `docs/design/verification/` and link them at close-out. Reuse a running server if available and stop temporary sessions or servers.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm build`. Compare any format failures to the current baseline and fix affected files within scope. No new test infrastructure.

## Risks and open questions

Production authorization, storage and persistence remain future work. The shared-content index recognizes common Markdown URLs and fenced code in the preview. Persistent indexing should use structured message content. Shiki highlights common configured languages and bounds highlighting work for large snippets with a plain-text fallback.

## Result (close-out)

- Implemented in `apps/web/src/features/chat`. The information panel separates Details from Shared content, including filters, pins, source links and local notification preferences. Quotes and thread roots use distinct relationships. Reactions share message and actor state across views. Local fixtures cover the requested artifact and attachment types. Uploads remain unavailable.
- **Pass** — Chromium at 1440×810 and 390×844 verified reply selection, cancellation, send, source jumps, edited and deleted quotes, threads, search results, reaction add/change/remove and actor inspection, keyboard and native emoji selection including skin tone, and composer insertion at the selection. Browser checks covered metadata, visibility cues, content filters, image expansion, Shiki tokens, clipboard text, unknown-language overflow, message and channel regressions, draft isolation, and project navigation. An injected development loader verified loading, error, Retry and empty results.
- **Pass** — Preview model checks rejected restricted conversations and foreign message references, filtered restricted reaction actors, checked Unicode reactions and removed reactions on deletion. Browser checks covered authorized DMs, human-only channels and unavailable wrong-scope links. Normal browser verification sent no third-party requests, and the production build excluded Chat fixture markers and assets.
- **Pass** — Reproduced Chromium’s native black outline on the full textarea after mouse focus. Replaced it with a local inset focus indicator and retained forced-colors handling. Verified keyboard skip-link focus, pointer navigation, touch emulation and reduced-motion layouts. White avatar initials have contrast ratios from 5.60:1 to 8.64:1 across the five fills. Physical devices were outside the browser run.
- **Pass** — `pnpm lint`, `pnpm typecheck`, `pnpm build`, formatting of changed source and documentation, and `git diff --check`. **Fail** — repository-wide `pnpm format:check` reports 88 pre-existing formatting warnings in untouched files, matching Plan 06.
- Pinned `emoji-picker-react@5.2.0` because pnpm rejected the planned 5.2.1 release under the existing minimum release-age policy. Kept that policy in place and verified native picking, search and skin tones on 5.2.0. Used explicit Reply controls and left gestures for real-use feedback.
- Screenshots: [desktop conversation](../docs/design/verification/chat-refinement-desktop.png), [desktop information panel](../docs/design/verification/chat-refinement-info-desktop.png), [desktop code](../docs/design/verification/chat-refinement-code-desktop.png), [mobile reply](../docs/design/verification/chat-refinement-mobile.png), [mobile shared media](../docs/design/verification/chat-refinement-info-mobile.png).
- Temporary Chromium sessions and the development server were stopped. External cost was ₹0. Implementation is complete and user acceptance is pending.

## What we learned

A text field can match `:focus-visible` after a mouse click in Chromium. Use a clear field-local focus treatment and verify ordinary pointer clicks alongside keyboard navigation. Keep shared content a primary information-panel tab so small-screen users can reach its filters directly.
