# 27 · Chat unread counts, notification previews and replies

Status: approved

The user requested that viewing Chat clear the unread count, that native alerts show the sender and message and group by conversation, and that alerts offer Reply. The request authorizes implementation, pushing and deployment before the user's device check.

1. [x] Advance the existing read cursor when the latest view or deep-linked message is visible and focused. Refresh the conversation list and account summary after the server confirms the read. Preserve unread counts for newer messages and unopened threads.
2. [x] Keep shared previews controlled by the existing preference. Add a separate explicit device setting for DM sender and text previews. Keep human-only channel alerts generic. Recheck delivery eligibility before providing any text. Group opted-in notifications by conversation using an opaque device-scoped tag and show the newest eligible preview.
3. [x] Offer a Reply action. Accept typed replies where the browser supplies them and use the existing Chat send service with the authenticated enrolled session, authorized quoted message and a stable submission ID. On other supported action implementations, open the correct room or thread with the quoted composer. A tap on the alert body opens the message.
4. [ ] Verify focused reading, targeted reading, preview privacy, grouping, reply permissions and retry behavior. Roll out the compatible API before Pages. Keep the existing hosting, schema and VAPID configuration. Record production verification and pending hardware checks.

## Result

- All 69 relevant API and worker tests passed with isolated PostgreSQL fixtures. The reply test verified one correctly attributed threaded reply on duplicate submission and denial before presentation, for the wrong account or installation, and after device removal.
- The signed-in desktop, mobile and dark Chromium suite recorded six passes with three planned viewport skips. The desktop and mobile regressions confirmed that reading a linked message preserves a newer message's unread count and that reading the latest messages clears the count in the same Chat. The Reply link preselected the original quote and focused the composer.
- Lint, typecheck, workspace and split frontend builds, and formatting for changed files passed. No migration, new dependency, hosting change or new service charge.
