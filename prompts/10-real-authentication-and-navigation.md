# 10 · Real authentication and connected application navigation

Status: done

**Request:** Original user request.

<details>
<summary>Read the original request</summary>

```text
Implement Plan 10 — Real authentication and connected application navigation.

Read AGENTS.md, the product requirements, approved technology stack, roadmap, completed implementation plans, existing authentication interfaces, workspace routing and the completed PostgreSQL database foundation.

Plan 09 is complete. Neon PostgreSQL connectivity, Drizzle ORM, migration tooling, environment validation and database readiness have been verified.

We are now implementing our first real application feature.

## 1. Technology stack

Use:

- Better Auth.
- Existing Express backend.
- Existing PostgreSQL database.
- Drizzle ORM and Drizzle Kit.
- Existing React frontend.
- React Router.
- Existing React Hook Form and Zod validation.
- Better Auth's supported React client.

Verify current stable versions, compatibility and official integration documentation before implementation.

Do not use Neon-managed authentication.

Maintain compatibility with Azure and ordinary PostgreSQL installations.

## 2. Database schema

Generate Better Auth's supported authentication schema for the selected version and Drizzle adapter.

Create the required user, session, account and verification tables, including appropriate constraints, indexes and relationships.

Use our existing schema and migration directories.

Review the generated SQL before applying migrations.

Do not manually invent an authentication schema that conflicts with Better Auth.

Do not create project, membership, task, chat, agent or other unrelated application tables yet.

We will design and introduce those schemas incrementally in their respective implementation phases.

Use DATABASE_URL_DIRECT for migration operations.

If it is missing, tell me exactly how to configure it without exposing credentials.

## 3. Real authentication

Implement:

- Account registration with name, email and password.
- Email/password sign-in.
- Secure password hashing through Better Auth.
- Database-backed sessions.
- Session validation.
- Persistent login.
- Automatic session renewal.
- Logout and session revocation.
- Support for multiple devices.
- Session expiry and invalid-session handling.
- Appropriate authentication rate limiting.
- Secure and consistent authentication error responses.

Use a proposed 30-day renewable session duration.

Recommend an appropriate password policy and explain it in the implementation plan.

Do not store passwords or session tokens in browser localStorage.

Use HTTP-only cookies, appropriate SameSite configuration, secure cookies in production and properly configured trusted origins.

## 4. Google and GitHub authentication

Prepare actual Google and GitHub OAuth integration using Better Auth.

Enable each provider only when its required credentials are configured.

Provide documented environment variables and callback URLs.

Explain which steps I must perform in Google Cloud and GitHub developer settings.

Do not invent provider credentials or simulate successful OAuth authentication.

Review safe account-linking behavior and prevent insecure account linking.

## 5. Connect all existing authentication pages

The existing authentication pages are currently independent development previews.

Reuse the existing designs and connect them to real authentication operations.

Connect:

- Sign-in.
- Sign-up.
- Forgot password.
- Set new password.
- Email verification states.
- Logout.
- First-time onboarding.

Preserve our existing Looseleaf design system, branding, desktop layouts and mobile layouts.

Remove preview-only behavior from actual authentication routes.

Keep separate development preview routes where useful, but ensure they cannot bypass real authentication or expose production data.

Replace fictional authentication identities with actual authenticated user information.

## 6. Root navigation and route protection

This is an important requirement.

When I open ProBu at /, the application must automatically determine whether I have a valid session.

Expected behavior:

- Unauthenticated user: redirect to /sign-in.
- Authenticated user without projects: redirect to /onboarding.
- Authenticated user with projects: redirect to the last accessible project Overview or an appropriate project-selection experience.
- Authenticated user opening sign-in or sign-up: redirect to the appropriate authenticated destination.
- Successful logout: return to /sign-in.
- Expired or revoked session: return to sign-in appropriately.

Use actual server session validation.

Protect authenticated application routes and backend endpoints independently of frontend route guards.

Preserve intended internal destinations during login where safe.

Prevent open redirects, redirect loops and incorrect authentication flashes.

Project membership is not implemented yet. Therefore, for this phase, successful authentication should lead to the real authenticated onboarding screen.

Do not invent project membership or grant authenticated users access to fictional projects as though they were real.

Keep the existing workspace fixtures available only through clearly isolated development previews.

Implement actual project creation, membership checks and last-project restoration in the next feature phase.

## 7. Onboarding integration

Connect the existing onboarding interface to the authenticated user.

Display the actual user's name, email and profile information.

Ensure the sign-out action genuinely terminates the session.

Keep Create Project, Join Project and Import Project operations unavailable until their respective backend features are implemented.

Do not simulate successful project creation.

## 8. Email verification and password recovery

We have not selected a transactional email provider and do not currently own a custom domain.

Implement Better Auth's supported verification and password reset integration boundaries.

Propose a practical development-only email testing approach that does not require a paid domain.

Never expose verification or reset tokens through ordinary logs, API responses or publicly accessible development interfaces.

For production, require proper email verification before enabling email/password authentication.

Do not pretend emails have been delivered when no delivery provider is configured.

Identify the remaining production email configuration as a deployment requirement.

Keep password recovery responses generic so they do not reveal whether an account exists.

## 9. Security and privacy

Ensure:

- Passwords are never stored as plaintext.
- Authentication secrets stay server-side.
- Credentials and OAuth tokens are not exposed in logs or frontend bundles.
- Sessions are validated by the server.
- Session revocation actually invalidates access.
- Cross-origin and CSRF protections are configured appropriately.
- Authentication endpoints are rate limited.
- Redirect destinations are validated.
- Database and authentication errors do not expose sensitive details.

Preserve the distinction between future human authentication and separate MCP agent authentication.

Do not introduce owner/admin/member project roles.

Do not implement agent authentication during this phase.

## 10. Verification

After implementation, verify actual browser and backend behavior.

Test:

- Opening / while logged out.
- Registration with a real test account.
- Authentication records in PostgreSQL.
- Correct and incorrect passwords.
- Duplicate registration behavior.
- Persistent login after refresh and browser restart.
- Access to protected routes.
- Successful login redirecting to onboarding.
- Actual user information displayed in onboarding.
- Logout.
- Attempts to reuse a revoked session.
- Expired sessions.
- Direct navigation to protected pages.
- Email verification and recovery using the safe development configuration.
- Google and GitHub OAuth when credentials are provided.
- Correct behavior when OAuth providers are unavailable.
- Desktop and mobile layouts.
- Existing workspace preview isolation.
- Database connectivity and existing application checks.

Use disposable PostgreSQL for destructive or isolated verification where appropriate.

Do not delete unrelated database data.

Add focused automated authentication and authorization tests where meaningful, without introducing excessive testing infrastructure.

Run existing lint, formatting, typecheck and build checks.

## 11. Scope restrictions

Do not implement:

- Project creation and membership persistence.
- Task persistence.
- Chat persistence.
- Socket.IO.
- MCP.
- Agent credentials.
- Documents.
- Canvas.
- Vault.
- Object storage.
- RAG or AI.

Keep this implementation focused on real human authentication and connecting the existing pages into a coherent application flow.

## 12. Planning and close-out

Prepare a concise implementation plan using our existing template and stop for my approval.

Explicitly explain:

- Better Auth integration architecture.
- Authentication schema and migration strategy.
- Session configuration.
- Frontend routing and redirect behavior.
- OAuth configuration requirements.
- Development email approach.
- Security decisions.
- Any decisions or manual setup required from me.

After approval and implementation, update the implementation plan, plans index, architecture documentation and roadmap.

Report using our established reporting format.

Keep the implementation practical for a small project used by friends and college teams.
```

</details>

## Goal and scope

Complete the roadmap’s Now authentication slice. A human can register, verify an email address, sign in, recover a password, reopen ProBu with a valid session and sign out. Every authenticated account lands on onboarding in this phase. Project creation, join, import, membership, project selection and last project restoration belong to the next slice. Tasks, chat, realtime, MCP, agent credentials, documents, canvas, vault, storage and AI remain outside this plan.

## Context and decisions

- [Requirements AUTH-01 through AUTH-05](../docs/product/requirements.md), the [approved stack](../docs/architecture/tech-stack.md) and the [roadmap](../docs/product/roadmap.md) govern the work. [Plan 03](03-workspace-shell-and-navigation.md) supplied the workspace routes, [Plan 07](07-authentication-and-onboarding.md) supplied the Looseleaf screens, and [Plan 09](09-database-foundation.md) supplied the PostgreSQL client and direct migration command.
- The installed baseline is Express 5.3.0, Drizzle ORM 0.45.4, Drizzle Kit 0.31.11, pg 8.23.1, React 19.3.1, React Router 8.5.4, React Hook Form 7.93.0 and Zod 4.6.7 on Node 26 and pnpm 12.29.0. npm lists stable Better Auth and its `auth` CLI at 1.7.30. The CLI requires Node 22.12 or later and its matching adapter supports the installed Drizzle version. Confirm package resolution and types before generating the schema. [Better Auth release](https://github.com/better-auth/better-auth/releases/tag/v1.7.30) · [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle) · [CLI](https://better-auth.com/docs/concepts/cli)
- Propose 8 to 128 characters for new passwords and resets. Allow spaces, paste and password managers. Use the same accepted length semantics on client and server, preserve the entered password, and use Better Auth’s default scrypt hashing. The approved eight character minimum leaves room for longer passphrases. [NIST password guidance](https://pages.nist.gov/800-63-4/sp800-63b.html) · [Better Auth security](https://better-auth.com/docs/reference/security)

## Design

### API and persistence

- Add a human auth module to the Express app and use the existing node-postgres Drizzle client. Mount Better Auth’s Node handler on `/api/auth/*splat` before the JSON parser. Keep liveness independent and keep the existing database readiness probe. Validate auth configuration with Zod, and use small shared Zod contracts for ProBu’s public capabilities and protected profile responses. An unconfigured local API can still serve health and previews, while live auth reports unavailable. [Express integration](https://better-auth.com/docs/integrations/express)
- Generate the user, session, account and verification schema with the pinned CLI and Drizzle PostgreSQL adapter. Export it from `apps/api/src/db/schema/index.ts`, then use `pnpm db:generate` to write SQL and metadata under `apps/api/drizzle/`. Review unique email and session token enforcement, provider identity uniqueness, foreign keys and their delete behavior, and lookup and expiry indexes. If the generator omits a constraint needed for correctness, record and review the exact additive change against the adapter. Apply the reviewed migration using `pnpm db:migrate` and `DATABASE_URL_DIRECT` on disposable PostgreSQL first. Use `DATABASE_URL` for runtime. [Drizzle migration generation](https://orm.drizzle.team/docs/drizzle-kit-generate)
- Validate each protected request against PostgreSQL using Better Auth. Expose a protected current profile endpoint that returns only the signed in human’s name, email, verification state and supported avatar information. Use generic 401 responses for missing, expired or revoked sessions and a retryable unavailable response for database failures. Keep project and agent access outside the human session middleware.
- Use persistent HttpOnly, host scoped, SameSite=Lax cookies and require Secure cookies over HTTPS in production. Propose a rolling 30 day expiry, renewed on use at most once per day. Disable Better Auth’s cookie session cache so the next lookup sees revocation. Sign-out ends the current device session. Other devices keep independent sessions, and a password reset revokes all sessions. Accept cookies as the browser credential. Use supported response customization or a narrow server response boundary to omit raw session tokens and other credential fields from browser JSON while preserving cookies, redirects and client behavior. Exclude account mutation APIs outside this slice and protect response caching with `Cache-Control: no-store`. [Session management](https://better-auth.com/docs/concepts/session-management) · [Better Auth options](https://better-auth.com/docs/reference/options)
- Use scoped in-memory `express-rate-limit` middleware from the approved stack. Start with 10 password sign-in attempts per minute and 5 registration, reset request or verification resend attempts per 15 minutes per client IP and operation. Rate-limit other auth traffic separately with a higher allowance, and test that session checks and the OAuth callback still work. Use the socket IP locally and trust only explicitly configured proxy addresses in a deployment. Keep Better Auth’s origin and CSRF checks enabled, disable cross-origin credential access by default, and suppress secrets, request bodies and sensitive URL queries from logs and error reports. [Better Auth rate limiting](https://better-auth.com/docs/concepts/rate-limit) · [Express rate limit configuration](https://express-rate-limit.mintlify.app/reference/configuration)

### Navigation and UI

- Reuse the existing auth and onboarding components, styles and [visual references](../docs/design/authentication/). Use React Hook Form and Zod for form input, Better Auth’s React client for auth operations, and React Router for guarded navigation. Use the Vite proxy for `/api` during development. The proposed public topology puts UI and API on one HTTPS origin, using an API proxy if they are hosted separately. [React client](https://better-auth.com/docs/concepts/client) · [Vite proxy](https://vite.dev/config/server-options.html#server-proxy) · [React Router data routes](https://reactrouter.com/start/data/route-object)
- Resolve server session state before rendering guest or protected screens. Route `/` to `/sign-in` or `/onboarding`, and redirect signed in visitors from sign-in and sign-up to onboarding. Show a pending state during checks and a retry state for service failures. Revalidate on protected navigation, focus, reconnect and a bounded visible-tab interval. Clear protected UI after a confirmed invalid session, 401 or logout, and replace history on auth redirects. A failed logout remains retryable and the UI never claims the session ended until confirmed.
- Allowlist internal return paths by exact route. The only protected destination available for restoration in this phase is `/onboarding`. Use a fixed onboard callback for sign-in and OAuth, fixed verification and reset callbacks, and discard other return parameters. A direct `/projects/*` visit prompts guests to sign in and sends authenticated visitors to onboarding. Move fixture workspace links, redirects and matchers under `/dev/workspace`, retain the auth and design previews under `/dev`, and exclude preview modules and fixture data from production builds.
- Onboarding displays the actual profile with an initials fallback and a real sign-out button. The Create, Join and Import controls remain unavailable and accept no project data or files. Add verification pending, confirmed, expired/error and resend states, and recovery unavailable, accepted, expired and reset states. Keep live forms independent of preview query switches and simulated submissions.

### Email and OAuth

- Enable email/password only when a delivery transport is configured. Require verified email for credential sign-in in every enabled environment. Disable automatic sign-in after registration and verification. Use Better Auth verification and reset hooks with one hour verification and 30 minute reset expiry. Keep duplicate registration, resend and recovery responses generic for existing and unknown addresses. Surface delivery outages only through account-independent availability messaging. Retain password reset controls only when recovery is available. Return the user to sign-in after a successful reset. Keep reset and verification links out of logs, analytics, JSON and referrers. Put the reset token in the private email link fragment, read it into memory, and replace the current browser URL immediately. Better Auth validates it on reset submission. Reloading after removal requires reopening the email link. [Email and password integration](https://better-auth.com/docs/authentication/email-password)
- Propose Nodemailer with a local Mailpit SMTP sink at `127.0.0.1:1025`, with Mailpit’s private inbox at `127.0.0.1:8025`. Bind both listeners to loopback, disable relay, and use disposable mailbox data. Run automated tests against an injected in-process mail capture. Production configuration must reject the local sink and keep email/password disabled until a real delivery service, verified sender and delivery checks are in place. The app will report unavailable delivery while no transport is configured. [Mailpit runtime options](https://mailpit.axllent.org/docs/configuration/runtime-options/)
- Enable Google and GitHub independently when each complete server-only credential pair is present. Publish booleans through the capabilities response. Request identity and email scopes only, require a verified provider email for initial registration, and encrypt OAuth tokens in the database. Identify returning OAuth users by provider and immutable account ID. Disable implicit and explicit account linking in this slice. A provider with an email matching an existing account must use the original sign-in method. Keep Better Auth’s state and provider-supported PKCE checks active. [Account linking](https://better-auth.com/docs/concepts/users-accounts) · [Google setup](https://better-auth.com/docs/authentication/google) · [GitHub setup](https://better-auth.com/docs/authentication/github)

## Dependencies and cost

Proposed additions for approval include Better Auth 1.7.30 in API and web, the matching generation CLI, Express Rate Limit 8.7.6, Nodemailer 10.6.7 and matching declarations, and Vitest 5.1.2 with Supertest 7.3.2 and declarations for focused HTTP integration tests. Use the Drizzle adapter supplied by the pinned Better Auth package if its documented export resolves. Use existing PostgreSQL and local test tools. Expected external cost is ₹0. Production email and hosted OAuth testing require separately configured services and accounts. No deployment is part of this plan.

## Implementation steps

- [x] 1. Mark the approved plan and index, pin dependencies, factor the Express app for tests, and add auth configuration in `apps/api/src/env.ts` and `apps/api/.env.example`. Generate and review the four tables and verify clean and repeated migration against disposable PostgreSQL.
- [x] 2. Add the Better Auth module, protected profile and public capabilities, cookie and rate limit configuration, and allowlisted auth operations. Run focused PostgreSQL tests for credentials, sessions, cross-account revocation denial, concurrency and failure states.
- [x] 3. Add the email transport and real OAuth configuration. Verify email delivery, confirmation and recovery with the private local sink. Verify unavailable providers and collision handling. Record live provider results separately when credentials are available.
- [x] 4. Wire `apps/web/src/main.tsx`, Vite, auth forms, onboarding and preview workspace paths. Verify real browser navigation and account display, responsive behavior and production preview isolation.
- [x] 5. Run final checks. Update the README, architecture documentation, roadmap, plan and plans index with actual outcomes, manual setup and remaining release prerequisites.

## Acceptance and verification

- When a guest opens `/`, `/onboarding` or an old project URL, the browser opens sign-in without rendering private profile data. When a valid session opens `/`, sign-in or sign-up, the browser opens onboarding and shows the account’s real identity. Unsafe return parameters are ignored. Production emits no fixture chunks or preview routes.
- Verify registration and stored records with disposable accounts. Test login with correct and incorrect passwords, duplicate and concurrent registration, unverified sign-in denial, generic recovery, invalid and expired links, reset token reuse, successful reset and revocation of every earlier session. Inspect hashes and checks without logging secrets. Verify that missing SMTP or provider credentials produce truthful unavailable states.
- Test persistent cookies after refresh and actual Chromium restart using a disposable browser profile. Exercise two independent sessions, rolling renewal with controlled timestamps, logout, reuse of a revoked cookie, expiry, direct route navigation, other-user revocation denial, API 401 versus 503 behavior, origin and CSRF checks, rate limits, and absence of secrets in client responses and logs.
- Compare screenshots at 1440 px and 390 px with Plan 07 references. Exercise keyboard navigation, focus, reduced motion, loading and recovery screens, and fixture navigation under `/dev/workspace`. Test Google and GitHub round trips, account collisions and denied consent when credentials are provided. Keep unchecked provider flows explicit at close-out.
- Run the API auth tests through the new focused Vitest script, followed by `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` and `git diff --check`. Check formatting on changed files and identify any baseline failures. Check `/health`, `/ready` and the reviewed migration. Close temporary services and verify their ports are free.

## Risks and open questions

- The user approved this plan and changed the password minimum to eight characters. The architecture keeps account deletion, identity retention, invitation policy and production email delivery as release decisions. The in-memory rate limiter is for a single API instance.
- `DATABASE_URL_DIRECT` was configured before implementation verification. To configure another environment, in the Neon console select **ProBu-dev → Connect**, choose the same branch, database and role used by the runtime connection, and turn connection pooling off. Set `DATABASE_URL_DIRECT=<copied direct PostgreSQL connection string>` in the Git-ignored `apps/api/.env`. Preserve the TLS parameters Neon supplies. Leave the pooled connection in `DATABASE_URL`. For disposable local PostgreSQL, both variables can use the same loopback URL. Keep both values out of chat and Git. [Neon connection setup](https://neon.com/docs/connect/connect-from-any-app)
- Generate a high entropy `BETTER_AUTH_SECRET` locally with `openssl rand -base64 32` and store it in the server environment. Use `BETTER_AUTH_URL=http://localhost:5173` for local OAuth and browse the exact configured origin. Google Cloud requires an OAuth Web application, a configured consent screen and test users while the app is in testing. Register `http://localhost:5173/api/auth/callback/google` and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the API environment. In GitHub Developer settings create an OAuth App, set its homepage to the configured origin and its callback to `http://localhost:5173/api/auth/callback/github`. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. For a later HTTPS deployment use that public origin with the same callback paths and a separate GitHub OAuth App for the deployment. [Google setup](https://better-auth.com/docs/authentication/google) · [GitHub setup](https://better-auth.com/docs/authentication/github)
- Real GitHub OAuth verification depends on completing provider consent and the callback with real credentials. Production email delivery and final hosting remain open. Development email was verified independently with loopback Mailpit.

## Result (close-out)

Approved and implemented on 2026-12-17 with an 8–128 character password policy. Added the Better Auth service and HTTP boundary, reviewed Drizzle migration, protected profile endpoint, live React Router and auth-client flow, disposable PostgreSQL integration suite, and deployment and local configuration notes.

- **Pass** Reviewed generated SQL for the four Better Auth tables. Added provider identity uniqueness and expiry indexes to the CLI baseline. The migration applied twice against disposable PostgreSQL without duplicate changes. A later schema generation run found no changes. Applied the same migration to the configured Neon development database after retrying the first failed attempt with a longer connection timeout. Both the pooled and direct URLs returned the four expected tables and the matching Drizzle migration hash. No test users were created in Neon.
- **Pass** Seven Vitest and Supertest cases ran against disposable PostgreSQL. They covered verification, duplicate and concurrent registration, credential bounds, hash persistence, auth response filtering, 30-day cookie renewal, expiry, current-device logout, revoked cookie rejection, reset expiry and concurrent consumption, all-device reset revocation, secure HTTPS cookie flags, database failures, unavailable providers, blocked account linking, foreign origins, unsafe callbacks and per-IP throttling.
- **Pass** Chromium at 1440 px and 390 px with real Mailpit SMTP delivery checked guest redirects, real registration and verification, invalid and valid login, actual profile and disabled project actions, refresh and full browser restart, protected direct navigation, preview isolation, logout and reset. Compared screenshots with the Plan 07 references and preserved the later mobile auth order from commit `9e3dcd0`. Tested keyboard focus and reduced-motion rendering. A production build served with a local same-origin API proxy rejected all three development preview entries. Built JavaScript contained no workspace fixture markers. API liveness and readiness returned HTTP 200. An offline API proxy check returned HTTP 502 and logged a fixed message without the synthetic verification token.
- **Pass** `pnpm lint`, `pnpm typecheck`, `pnpm build`, changed-file Prettier and `git diff --check`. Root `pnpm format:check` reported the same 88 unchanged files as a clean HEAD copy. Vite reported an auth-route chunk size warning.
- **Cleanup** Stopped temporary API, Vite, Mailpit and disposable PostgreSQL listeners and closed Chromium. Verified ports 1025, 8025, 53000, 53001, 55173, 55174 and 55431 were free. Removed disposable browser profiles.
- **Remaining** Real GitHub OAuth verification and production email delivery are pending. Azure PostgreSQL and deployed HTTPS were outside verification. The API uses standard PostgreSQL without Neon Auth. No external spend. Implementation is complete.

### Onboarding design follow-up

The signed-in route now reuses the existing preview’s project form and archive card presentation. The live route renders the project name and invite fields, buttons and archive drop area in their unavailable state. The development preview retains its independent form and file selection feedback. Chromium checked the signed-in layout at 1440 px and 390 px using an injected session and exercised the development preview at 1440 px. Preview create, join and archive interactions passed. Lint, web typecheck, web build and changed-file formatting passed.

The next visual pass matched the preview’s card dimensions, field and button styles, and spacing at 1866 px, 1440 px, and 390 px. The live account header remains personalized, and the availability note follows the cards. Chromium verified disabled live project controls and working development preview feedback.

### Local OAuth follow-up

Reproduced HTTP 403 when starting OAuth through `localhost` while the API was configured for `127.0.0.1`. Vite now redirects local auth page visits to the configured origin. The API still enforces the configured origin. Callback failures now show allowlisted feedback for cancellation, invalid state, code exchange, and missing or unverified provider email. Provider descriptions remain private, and account collisions retain generic feedback.

Nine authentication tests passed against disposable PostgreSQL, including both provider callbacks with simulated identities, state checks, and session creation. Chromium verified local origin redirects and simulated cancellation feedback at 1440 px and 390 px. Lint, typecheck, and build passed.

- **Pass, manual** A real Google OAuth sign-in completed successfully and opened authenticated onboarding. A Google sign-in with the same verified email as an existing password account was blocked. The existing account must use its original sign-in method. Plan 10 disables both implicit and explicit account linking.
- **Pending, real GitHub OAuth** Complete consent and verify the live callback and session creation using real GitHub credentials. The automated callback checks used simulated identities.
- **Pending, production email** Configure a verified sender and transactional SMTP transport, then verify delivery of registration and recovery messages. Local Mailpit verification is complete.

## What we learned

The pinned Better Auth CLI generated a reusable PostgreSQL baseline without opening a connection. The Better Auth client can revalidate a signed-out session after successful registration. Keeping the authentication screen mounted during a background guest refresh preserves verification feedback. An email link fragment keeps reset tokens out of frontend request URLs and allows the supported Better Auth reset endpoint to validate the submitted token.
