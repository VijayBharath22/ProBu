# ProBu improvements

A place to jot down ideas and friction we notice while using ProBu. Add examples, change your mind or drop ideas as we learn. Nothing here commits us to a feature or a schedule.

## Across the workspace

- **Typography** — Try reading a long discussion and scanning a busy task board. Where do text size, line spacing or small labels slow us down?
- **Colors** — Check ink contrast on cream paper and graph lines. Can people distinguish selected, unread and AI-related items at a glance? Revisit dark theme colors later.
- **Animations** — Watch drawer transitions, task dragging and focus changes during everyday use. Keep motion helpful and respect reduced motion.
- **Component styling** — Compare spacing, borders, shadows, paper textures, buttons and fields across pages. Make recurring adjustments through shared tokens and component variants.

## Chat after real project use

[Plan 08](../../prompts/08-chat-refinement.md) refined the development preview before the Neon foundation. The conversation header opens Details and Shared content. Simple replies quote and link to their source, with a separate action for threads. A quick reaction menu and native emoji picker support one reaction per actor, and the same picker inserts emoji into the composer. Code blocks use Shiki and shared items have typed previews.

Use these questions to guide feedback once teams use persistent Chat.

- When catching up, would a first-unread marker or a jump to the latest message help?
- When opening a thread or quotation from search, can we get back to the same message and unfinished draft easily?
- Do touch users need a reply gesture after using the visible Reply action in longer conversations?
- Which file types need a full content viewer when uploads become available? Would copying a message link directly into a task or document save time?
- Do long code samples, busy channels or similar names make it hard to follow who said what? Recheck human and agent labels and conversation visibility cues.
