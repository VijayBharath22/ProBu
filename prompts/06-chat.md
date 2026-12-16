# 06 · Chat development preview

Status: done

**Request:**

Build the ProBu Chat interface.

Read AGENTS.md, the relevant chat requirements, completed implementation plans and existing workspace source code.

Use docs/design/chat.webp as the primary visual reference.

Match the reference closely, particularly its channel sidebar, conversation layout, graph-paper surfaces, typography, message spacing, human and agent identities, and message composer.

Implement the following within the development preview:

- Project-scoped channel navigation.
- Shared AI-enabled channels, human-only channels and private human DMs.
- Clear visual indicators distinguishing conversation types.
- Realistic message history with human and AI agent messages.
- Message composition, sending, editing and deletion using temporary local state.
- Message replies and threads.
- Local unread indicators.
- Channel creation interactions.
- Message search within conversations accessible to the current fixture user.
- Markdown formatting and code blocks where appropriate.
- Attachment previews and clearly unavailable upload functionality.
- Loading, empty and error states.

Use realistic fixture data consistent with the existing HackStellar and Fieldnotes projects, team members, tasks and activity.

Keep conversation models, fixture data and temporary mutations separate from presentation components so real API and Socket.IO integration can be introduced later.

Establish stable channel and message identifiers and direct navigation links that can eventually support task context, document references and AI citations.

Ensure message history scrolls independently, the composer remains easily accessible, and the workspace layout works at different viewport sizes.

Reuse our existing Looseleaf components, semantic design tokens and workspace shell.

Introduce react-markdown, remark-gfm and Shiki only where genuinely needed, according to our approved technology stack.

Do not implement real authentication, database persistence, Socket.IO, MCP operations, AI generation or external integrations yet.

Do not redesign the overall application or introduce unnecessary dependencies.

Prioritize our actual reference design over generic Discord or Slack layouts.

Prepare a concise implementation plan using our existing template and stop for my approval.

After implementation, compare screenshots against chat.webp, verify actual message interactions, channel navigation, threads, scrolling and responsive behavior. Run our existing development checks, update the plan and index, and report using our established reporting format.

Keep verification practical without introducing additional automated testing infrastructure.

## Goal and scope

Complete the representative Chat screen for [Now · Visual foundation](../docs/product/roadmap.md). Maya can navigate and participate in two projects using synthetic data. Exclude production services, live presence, calls, uploads, agent execution and changes to the overall shell.

## Context and decisions

Follow AGENTS.md, [CHAT-01–07 and permission matrix](../docs/product/requirements.md), [approved stack](../docs/architecture/tech-stack.md) and [plans 01–05](README.md). Reuse the development entry, injected workspace loaders, Overview identities and Tasks preview store pattern. Installed React 19.3.1, React Router 8.5.4 and Vite 8.4.4. Check version-specific official docs before changing APIs or adding packages.

## Design

- **Layout.** Match [chat.webp](../docs/design/chat.webp) inside the existing outlet. Use Looseleaf Paper, Tape, Avatar, inputs, buttons, dialogs and semantic tokens. Give the narrow ruled sidebar a red margin, search, orange add button, yellow selection and unread counts. Group AI-enabled channels, human-only channels and DMs with explicit labels and icons repeated in the header.
- **Conversation.** Separate the taped header, graph-paper history and bottom composer. Match compact Space Grotesk messages, Space Mono times, handwritten date, outlined cream incoming bubbles, blue right-aligned viewer messages, purple agent badges, dashed attachment cards and inline reply summaries. Keep actions reachable by keyboard and touch. Only history scrolls within this column. Cap composer growth, contain wide code and move navigation and threads into accessible sheets on narrow screens.
- **Source and links.** Model conversations by kind, participant IDs, human/agent authors, messages with stable IDs, timestamps, optional root ID, edit/deletion state and preview attachments. Extend the Chat URL from `projectPath` with optional segments, e.g. `/projects/hackstellar/chat/frontend/messages/<messageId>`. Resolve replies through their root, scroll to and highlight the target. Seed fixed IDs, generate new IDs once and keep them through edits.
- **Scope.** Filter by project and viewer before lists, counts, search, links, attachments and mutations. Only DM participants see DMs. Exclude agents from DMs and human-only channels including metadata. Keep restricted context out of shared activity. This fixture boundary provides no server security.
- **Preview defaults.** Require explicit channel type and unique nonblank name. No conversion. Mark locally read on viewing latest messages. Support one thread level, own-message edits and confirmed deletion leaving a placeholder that preserves replies and removes content from search. Isolate drafts by conversation and thread. Preserve changes across navigation, clear transient panels on scope changes and reset on reload.

## Dependencies and cost

Approval includes pinned web dependencies react-markdown for safe rendering and remark-gfm for task lists and tables, with one root lockfile. Disable raw HTML and remote embeds, restrict links and render fenced code as scrollable text. Defer Shiki until syntax coloring is needed. No external service or paid calls.

## Implementation steps

- [x] 1. Add features/chat/chat-model.ts, chat-fixtures.ts and chat-preview.ts under apps/web/src. Seed HackStellar telemetry, Eli’s Dec 12 backend context, Fieldnotes offline recovery and distinct agent identities. Check project isolation, participant filtering and stable IDs.
- [x] 2. Wire main.tsx, workspace/workspace-routes.tsx, project-chat.tsx and chat.css. Build sidebar, header, history and state views. Check both projects, direct links, Back and initial reference alignment.
- [x] 3. Add composer, message, Markdown and thread components, web manifest and lockfile changes. Check formatting, send, edit, delete, reply, attachment previews and scroll position.
- [x] 4. Connect channel creation, unread badges and project message search including replies. Check duplicate handling, result navigation, restricted links and mobile focus restoration.
- [x] 5. Run acceptance checks, fix differences, record evidence and limitations here and update the index. Review roadmap milestone status separately from user acceptance.

## Acceptance and verification

- When opening HackStellar Chat, show #frontend. Compare browser screenshots at 1440×810 with the 2048×1152 reference for proportions, spacing, paper, type and alignment. Check tablet and 390px mobile with long history, multiline drafts, code and threads. Keep the composer visible and prevent page overflow.
- When using Enter to send or Shift+Enter for a newline, verify blank rejection, formatting, edit/cancel, delete/cancel, retained replies, disabled uploads and no edits to others’ messages. Check independent history scrolling and return from a thread.
- When switching projects, creating both channel types, searching and following copied links, verify counts, scoped drafts, current results and reload reset. Test a nonparticipant DM, wrong-project ID and unknown ID for identical unavailable states without leaked labels or snippets.
- Exercise delayed, empty and failed fixture loads with recovery, no results, keyboard focus, contrast and reduced motion. Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm build`. Inspect production output for fixture exclusion. Reuse existing servers, stop temporary processes and verify released ports. No new test infrastructure.

## Risks and open questions

Preview defaults leave production visibility, retention, thread depth and read policies open. Newly created links expire on reload. Production policy decisions remain open.

## Result (close-out)

- Implemented the development-only source, models, local store, responsive Chat UI and project routes in apps/web/src/features/chat, workspace and main.tsx. Pinned react-markdown 10.1.0 and remark-gfm 4.0.1 using the package documentation. No services or external spend.
- Chromium passed channel and project switching, Back/Forward, draft isolation, reload reset, direct message and reply links, thread drafts, both creation types, duplicate rejection, empty history, local unread clearing, no results and restricted URL checks. Tested nonparticipant DM, missing channel, wrong project and mismatched message. Simulated delayed and unavailable data in the browser and verified Retry.
- Passed Enter, Shift+Enter, edit and delete with cancellation, preserved replies after deletion, disabled upload, attachment display, suppressed Markdown image, scrolling code, keyboard drawer focus and reduced-motion mobile interaction. Sending while reading at scrollTop 32 preserved 32. Compared 1440×810 against chat.webp and inspected 820×900 and 390×844. Adjusted spacing, avatar tones, ruling and font-load scrolling. One concurrent background-tab run showed unstable scroll and viewport measurements. Sequential foreground reruns passed. Screenshots in /tmp/chatshots on the development machine.
- Lint, typecheck and build passed. No HackStellar, Orbit or private fixture marker in production output. Repository format check failed on 88 untouched files. Temporary browser and server stopped. No formal accessibility audit or physical device checks.
- Kept existing shell dimensions and fixture roster. Used channel visibility groups in place of reference group chats. Production privacy enforcement, retention and live events remain future work. The user accepted the initial visual preview on 2026-12-17 and deferred further messaging decisions until the team has used real project data.

### Limits of the approved preview

- Attachment previews show a static file or PR label and metadata only. There is no file-content viewer. Uploads are deliberately disabled.
- Unread badges clear seeded channel counts locally. They do not track new incoming messages or update the separate Overview fixtures. Drafts, newly created links and edits last only until reload.
- Search matches message text within accessible fixture conversations. Timestamps link to messages and replies. The browser checks exercised reply links and direct URLs, without a separate clipboard round trip.
- The blank-send check inspected disabled controls. The browser run did not independently exercise every formatting button, measure contrast or verify every search result after edits and deletions. The repository formatting failure remains recorded above.
- The checklist records implementation and the checks performed. Acceptance covers the visual preview. Revisit [interaction ideas](../docs/product/improvements.md) after real use.

## What we learned

Preserve scroll offsets independently per conversation and thread. Only follow layout changes at the end of history, including font loading and composer resizing. Run viewport-sensitive checks in a foreground tab.
