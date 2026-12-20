# 23 · Live Chat threads

Status: done

**Request:** “add new thread option in chats like dev preveiw it was there”

## Goal and scope

Bring the development preview's **Start thread** and **View thread** actions to signed-in Chat. A human starts a one-level thread from an existing message and can reopen it after refresh. The existing inline **Reply** action still quotes a message in its current composer.

This adds the preview's secondary threads to the persistent Chat milestone. Creating standalone named threads, nested threads, thread subscriptions and new agent tools are outside this plan.

## Context and decisions

- [Plan 08](08-chat-refinement.md) specifies separate inline replies and secondary threads. The preview already implements the message action in `conversation.tsx` and a thread dialog in `project-chat.tsx`. The signed-in renderer in `live-room.tsx` shares the message component and currently leaves its thread action unset.
- [Plan 14](14-persistent-chat-and-realtime.md) deferred live secondary threads. Its conversation eligibility, author permissions, read state and retention policies still apply. See the [product requirements](../docs/product/requirements.md#45-chat-and-communication), [database model](../docs/architecture/data-model.md#chat), [technology specification](../docs/architecture/tech-stack.md) and [roadmap](../docs/product/roadmap.md).
- Use the existing message store and conversation sequence. Add a nullable thread root reference distinct from the existing quote reference. This lets a reply keep its regular author, attachment, reaction, edit, deletion and realtime behavior. A separate thread table would add an unnecessary lifecycle for this one-level design.
- Use the existing Radix dialog, React Router, TanStack Query, Express and Drizzle stack. Check the installed React Router 8.5.4, TanStack Query 5.108.0, Drizzle 0.45.4 and Zod 4.6.7 documentation for the specific APIs before implementing.

## Design

### Interaction

- Show **Start thread** in the action row for an eligible channel or DM message. Opening it shows the existing message and an empty thread composer. The first committed reply makes the thread visible to other authorized readers. Subsequent visits use **View thread** with a count on the original message.
- Reuse the preview's focused side panel on desktop and dialog sheet on phones. Keep the room draft and each thread draft independent, scoped by human, project, conversation and root. Closing the dialog restores focus to the initiating control. Thread replies can use the existing edit, delete, reaction and attachment actions.
- Thread replies appear in their own panel. Room history keeps its top-level messages and inline quotes. Existing message links, search results and Chat excerpt links open the correct pane when they refer to a thread reply. Use a URL-selected thread within the existing conversation route so refresh and Back work.
- Keep unread state at conversation level with the existing monotonic cursor. Use the latest authorized conversation sequence when applying the room's existing read-at-latest rule, since the latest item can be a thread reply. Keep the main history and thread scroll positions independent.

### Data and authorization

- Add an additive Drizzle migration for nullable `chat_messages.thread_root_id`, a composite foreign key scoped to project and conversation, a self-reference check and an index for bounded thread pagination. Existing messages have null roots. The application service validates that the root is a live top-level message in the same conversation when posting. Retain the root link when deleting a reply so its tombstone stays in the correct history.
- Extend the existing human send contract with an optional root ID and include it in the idempotency comparison. Keep validation and sequence allocation in the existing transaction. Verify a retry cannot duplicate a reply or turn an inline quote into a thread reply.
- Give browser room history an explicit top-level filter and bounded reply counts for the roots on the requested page. Provide a separate paginated thread read using the same conversation policy and sequence cursor. Preserve the unfiltered history behavior for existing clients. Resolve direct links through an authorized message lookup before opening the correct pane.
- Threads inherit the conversation's access policy and have no separate participant list. Authorized humans can use threads in shared channels, human-only channels and their own DMs. Nonmembers and DM nonparticipants cannot read thread IDs, counts, attachments, links, activities or related errors. Keep the MCP tool schema and eligible shared message access as they are. Restricted thread data stays out of MCP, shared project activity and Overview.
- Use the existing conversation realtime events after commit. Invalidate scoped room and thread queries and reconcile on reconnect. Recheck authorization after revocation and discard stale room and thread state. If a root is deleted, preserve the tombstone and its existing replies. Reject new thread replies to that root and expose no deleted content.

## Dependencies and cost

No new package or service is needed. Approval includes the proposed additive migration and verification on disposable PostgreSQL. Applying that migration to a shared or production database requires separate authorization.

## Implementation steps

- [x] 1. Add the contracts, Drizzle schema and migration `0009`. Verify upgrade from `0008` with existing messages and update the data model.
- [x] 2. Implement authorized reads and writes, bounded counts, scoped history, idempotency and realtime integration. Verify DMs, human-only channels, attachment authorization, concurrent deletion, pagination and membership revocation.
- [x] 3. Wire signed-in message actions, a thread panel, scoped composer state and direct links. Check room and thread drafts, focus, retries, reload and two-session sync.
- [x] 4. Run lint, typecheck, build and targeted regression tests. Record browser evidence and update the plan, requirements, data model and roadmap.

## Acceptance and verification

- Open a message's action row at 1440 px and 390 px, select **Start thread**, send a reply, reopen it directly and refresh. Verify **View thread**, independent drafts, focus restoration, and that ordinary quoted replies still work.
- Exercise desktop mouse and keyboard access and mobile tap access, including the thread composer near the viewport edge. Check empty, loading, failure and retry states.
- Verify two authorized sessions receive replies, edits and deletion. Exercise wrong-room and nested roots, retry of a submitted reply, deleted roots, and departed members and unauthenticated users. Verify the same conversation rules protect attachment access, thread counts, direct links and MCP results.
- Run `pnpm lint`, focused formatting, `pnpm typecheck`, `pnpm build`, `pnpm test:chat`, `pnpm test:files` and `pnpm test:agents` with migrated isolated databases, plus signed-in browser checks.

## Risks and open questions

Approval chooses the preview's message-based thread panel and inherited room visibility. Treat read-state behavior as conversation-level, with no separate unread badge per thread. If standalone named threads or individual thread notification controls are desired, they need a different design.

## Result (close-out)

- Signed-in Chat now supports **Start thread** and **View thread**, with a URL-addressable panel and isolated draft state. Threads inherit the conversation's permissions and reuse Chat's sending, attachment, edit, reaction, deletion and realtime services.
- Upgrade verification migrated a disposable database from `0008` to `0009` and confirmed an existing message kept its ID, sequence and body.
- 34 Chat, file, agent and MCP tests passed across six files against isolated PostgreSQL. Lint, typecheck and production build passed. The existing bundle size and React compiler-runtime warnings remain.
- Signed-in Chromium sessions at 1440 px and 390 px confirmed creation, realtime replies, retry without duplication, direct links, refresh persistence, separate drafts, focus restoration and ordinary inline replies. [Desktop](../docs/design/verification/chat-threads/desktop.webp) · [Mobile](../docs/design/verification/chat-threads/mobile.webp)
- Physical phone keyboard and screen reader checks were outside the verification run. No external costs or app deployment.

## Neon development rollout

- On 2026-12-21, the user authorized applying `0009` to the database configured for local ProBu. The direct connection targeted the same Neon development database as the app's pooled connection.
- The Drizzle ledger matched all nine migrations through `0008` before rollout. After `pnpm db:migrate`, the pooled connection verified all ten ledger entries, the nullable thread column, both validated constraints and the thread sequence index. The timeline held 19 messages before and after.
- Lint, typecheck and production build passed during close-out. The Chat threads changes were prepared for GitHub separately from local Overview and workspace edits.

## What we learned

The two Chat views share their message row. The signed-in view uses reply counts from the authorized history API and can display a thread without loading all of its replies into the main timeline.
