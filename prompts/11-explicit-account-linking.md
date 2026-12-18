# 11 · Explicit account linking

Status: done

**Request:** Confirm why the original Google account failed, review Better Auth's secure linking mechanisms, propose how email/password, Google and GitHub can share one ProBu account, and verify GitHub. Preserve existing accounts and explain the proposal before implementation.

## Goal and scope

Let a human who can already sign in add Google, GitHub or a password to their existing ProBu identity. Keep ordinary sign-in and first registration working. Account deletion, merging existing users, moving linked identities, removing sign-in methods, changing email addresses and agent access are outside this proposal.

## Context and decisions

- A read-only query against the configured development database found exactly one user for the address supplied privately. The user had verified email and a password, with neither social provider linked. The database had zero duplicate normalized email groups and zero duplicate provider identity groups. A disposable PostgreSQL reproduction using the current Google callback and the same account shape returned `account_not_linked`, and created neither a link nor a session. The historical callback reason was discarded by design, so the reproduction establishes the behavior without recovering the original event.
- [Plan 10](10-real-authentication-and-navigation.md) and the [technology specification](../docs/architecture/tech-stack.md#identity-and-authorization) currently disable account linking. This plan proposes changing that baseline only after approval. Better Auth 1.7.30 is pinned. Its installed implementation was inspected alongside the [account linking documentation](https://better-auth.com/docs/concepts/users-accounts#manually-linking-accounts) and [session freshness documentation](https://better-auth.com/docs/concepts/session-management#session-freshness).
- Enable Better Auth account linking with `disableImplicitLinking: true`, `allowDifferentEmails: false` and no trusted provider override. Keep profile updates on link disabled. Only the authenticated, explicit provider authorization flow can add a provider. A matching email provides an additional check after account ownership has been established.
- Keep one canonical `user.id` for memberships, ownership and attribution. Associate each method through the existing `account` table. Google uses its subject and GitHub its numeric user ID. The existing provider identity unique index is the final conflict guard. New sign-ins resolve linked users by those stable identifiers. Keep the current normalized email collision behavior on registration.

## Design

### Security settings

Add an authenticated sign-in methods screen reachable from onboarding. Show whether password, Google and GitHub are configured for the current user. Project only method and availability flags from the server. Never return provider identifiers, account IDs, access tokens, ID tokens or password hashes to this screen. Keep public sign-in guidance account independent. Report linking failures on the authenticated screen without identifying another user.

### Explicit Google and GitHub linking

1. Sign in with an already attached method. Require a fresh authoritative session, proposed as a session created within the previous ten minutes. A refreshed session cannot satisfy this check. If the session has aged out, have the user sign in again with an existing method, then select **Connect Google** or **Connect GitHub**. Validate the current local email is verified and enforce the freshness window for the linking operation only.
2. Use Better Auth's redirect-based `linkSocial` flow through a narrow, rate-limited POST with an origin check. Restrict the provider, redirect destinations, and request shape using Zod. Accept no front-end token, subject, user ID, custom scope, or arbitrary state fields. Keep Better Auth's state cookie, PKCE, and server-side session binding. Carry only the expected provider and initiating session ID in trusted OAuth server context if needed for the application checks.
3. At the callback, verify the expected provider and the same active, fresh browser session. Recheck that the current local email is still verified and matches the verified email returned by the provider. Use the installed `user.validateUserInfo` link action to gate the account write. `requireLocalEmailVerified` alone applies to the implicit path in this pinned version. Respect the unique provider identity constraint if the subject already belongs to another user. Concurrent requests for the same subject may safely resolve to the existing link only for the same user. Keep network requests outside database transactions.
4. Return to a fixed settings URL and refetch method status after commit. A cancellation, failed callback, sign-out, account switch, or revoked session leaves existing methods usable. Surface safe categories only. Any diagnostic record may include the provider and broad outcome, with no email, credentials, state, authorization code or raw provider response.

### Adding a password to a social account

Use a fresh signed-in session and an expiring, single-use confirmation sent to the current verified ProBu email. Bind the confirmation to the user, session, current email and add-password purpose. Use the existing mail transport and verification storage, keep the raw confirmation out of request URLs and logs, and store only a digest. Verify and claim it server-side before calling Better Auth's server-only `setPassword`. A failed or expired confirmation can be restarted. A concurrent request cannot overwrite an existing password. Keep the existing password length, throttling and recovery rules. Offer the flow only when email delivery is configured and the account has no password. The current anonymous reset path remains available only for accounts with an existing password.

## Dependencies and cost

Reuse Better Auth, Zod, PostgreSQL, Drizzle, Express rate limiting, the configured mail transport and existing identity scopes. No new package, paid service or schema change is proposed. Live provider authorization requires consent from an authorized account holder.

## Implementation steps

- [x] 1. Updated the auth specification and implemented the social linking boundary. Checked fixed destinations, callback session binding and both verified emails against Better Auth 1.7.30.
- [x] 2. Implemented authenticated method status, Settings UI, and provider linking. Checked desktop and mobile layout, keyboard access, cancellation feedback and the original `user.id` across all linked methods.
- [x] 3. Implemented verified-email password setup using the existing mail system and server-only credentials API. Tested one-time use, replay, expiry, session binding, revocation, failed delivery and email availability.
- [x] 4. Ran the existing authentication suite and focused linking tests against disposable PostgreSQL, plus lint, typecheck and build.
- [x] 5. The account holder confirmed live authentication and explicit linking for Google and GitHub.

## Acceptance and verification

- A verified password account can link Google and GitHub. A verified social account can add a password. Each enabled method returns the same ProBu user and preserves all memberships and attribution. Each method can still authenticate after another method is added.
- Guests, agents, stale or switched sessions, revoked sessions, missing or mismatched verified email, unknown providers, unsafe callbacks, expired or replayed state, and already-owned provider subjects cannot create a link. Public auth never reveals the existence or methods of a target account. Duplicate and concurrent submissions cannot create duplicate users, move a linked identity or overwrite a password.
- Check linked, pending, failed and unavailable states in Chromium at 1440 px and 390 px. Run `pnpm test:auth` using disposable PostgreSQL, `pnpm lint`, `pnpm typecheck` and `pnpm build`. Use Mailpit and provider mocks for deterministic testing. Complete live Google and GitHub consent with a designated account before declaring real-provider acceptance.

## Risks and open questions

- GitHub's built-in adapter uses the public profile email if present, otherwise it prefers the primary email from `/user/emails`. The selected address must be verified and match ProBu. A verified secondary address may therefore still fail to match. Keep same-email linking and guide the user to the address GitHub actually returns. See [GitHub email API](https://docs.github.com/en/rest/users/emails).
- Live GitHub preflight reached GitHub login using `http://127.0.0.1:5173/api/auth/callback/github`, PKCE S256, and `read:user user:email`. A controlled cancellation returned to ProBu without a session. The installed GitHub adapter completed simulated token exchange and private verified email retrieval, then created a session and stored the expected provider identity in disposable PostgreSQL. Real GitHub consent, callback registration in the dashboard, and exchange using the real client secret still need confirmation. See [GitHub OAuth flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) and [exchange troubleshooting](https://docs.github.com/en/apps/oauth-apps/maintaining-oauth-apps/troubleshooting-oauth-app-access-token-request-errors).

## Result (close-out)

- Implemented Account Settings and native social linking and password setup. Apps still expose no unlink, delete, or merge operation. The workspace profile entry point can use the existing authenticated settings URL when a live workspace is implemented.
- **Pass** 15 Vitest and Supertest cases against disposable PostgreSQL. Explicit Google and GitHub links preserved the original user across all three sign-in methods. Tests covered implicit linking denial, mismatched or unverified email, an already-owned subject, callback cancellation, session switching or revocation, stale authentication, duplicate and concurrent links, and the existing registration, login, logout and recovery flows. Password tests covered bounds, single use, concurrent submissions, proof expiry, revoked sessions, unavailable email and failed delivery.
- **Pass** Chromium at 1440 px and 390 px with real settings, database sessions, simulated provider consent, and Mailpit SMTP delivery. Checked protected navigation, keyboard activation, cancellation and retry, connected methods, same-tab confirmation, password setup, logout and sign-in with the added password.
- **Pass** Lint, typecheck, and build. No new dependencies, schema changes, migrations, or paid services.
- **Pass, manual** On 2026-12-18 the account holder confirmed live authentication and explicit account linking worked in the configured development environment. This records user acceptance for the Google and GitHub flows. A new server trace or per-provider database inspection was not collected for the successful attempts. Production OAuth and production email delivery remain unverified.

### Live callback investigation

The first live consent attempt for each provider ended on the generic sign-in error. The old sanitizer discarded the native reasons, and the live database retained no matching callback state or successful link for the existing password account. The exact reasons for those historical attempts remain unverified. The database contains no GitHub identities and one Google identity belonging to a different ProBu user. Whether the attempted Google subject was that identity requires a new callback trace.

A live Google retry reproduced the reported error. The server captured an ordinary sign-in with a valid state cookie, no ProBu session cookie, no link intent, and the native `account_not_linked` reason. A subsequent ordinary Google sign-in reached onboarding. Neither request exercised the explicit link operation. No live GitHub retry was captured during that investigation. The original GitHub failure reason remains unknown.

Confirmed a recovery bug. A native callback can fail before recovering its saved settings error URL. The old boundary treated the default failure URL as an ordinary sign-in error even when an authenticated session was present. The boundary now returns authenticated callback failures to Account Settings. The active session used to select the page grants no linking authority. The full callback still requires the original recent session and matching verified emails.

The temporary loopback trace captured the start, state and session checks during debugging. Close-out removed that instrumentation and its environment toggle. Callback failures retain a sanitized warning with the provider, an allowlisted error code and the HTTP status. Cancelled consent is excluded. Raw provider payloads, identifiers, email addresses, cookies, state and authorization codes are excluded.

**Pass** 16 PostgreSQL auth tests, lint, typecheck, and build. Chromium exercised a real cross-site browser navigation with simulated provider responses for Google and GitHub. Both buttons sent `POST /api/auth/link-social`. Both callbacks had the state and session cookies, recognized the link operation and initiating session, and returned to Settings. A missing-state callback with an active session also returned to Settings.

## What we learned

A verified email collision can be diagnosed by combining a projected lookup of the exact account with a disposable callback reproduction. An unauthenticated provider redirect verifies startup and advertised scopes. A successful live token exchange requires completing provider consent.

Better Auth's callback exposes the route pattern separately from `params.id`. Compare the provider against the route parameter and trusted state. Keep confirmation timestamps comparable to the existing UTC values in PostgreSQL's timestamp columns, including when the server uses a non-UTC timezone. A confirmation link opened in a tab already on Account Settings can change only the URL fragment, so the screen must read it without relying on a remount.
