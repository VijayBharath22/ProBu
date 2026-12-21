# 24 · Split Frontend and Backend Deployment, Custom Domain Integration and Authentication Reliability

Status: approved

**Stage 1: done and manually accepted on 2026-12-21. Stage 2 is deployed on Render with release verification pending. The Cloudflare Pages cutover is paused at the user's request.** See the [resume checkpoint](#paused-release-checkpoint).

**Request:** “Prepare Plan 23 — Split Frontend and Backend Deployment, Custom Domain Integration and Authentication Reliability.” The existing [Plan 23](23-live-chat-threads.md) is complete and already indexed. This deployment plan uses the next available number, 24.

<details>
<summary>Original request and local review follow-up</summary>

> Prepare Plan 23 — Split Frontend and Backend Deployment, Custom Domain Integration and Authentication Reliability.
>
> ### Context
>
> ProBu's current local application running through pnpm dev is satisfactory. Plans 20–22 cover the accepted frontend refinements. I want to deploy that exact application, with its existing functionality and design.
>
> I have registered probu.dev through Name.com.
>
> The application is intended to be accessible through my resume and portfolio. Recruiters should be able to open it immediately without seeing Render's cold-start loading page.
>
> ### Final deployment architecture
>
> - Frontend: Netlify static hosting at https://probu.dev
> - Backend: Existing Render web service at https://api.probu.dev
> - Database: Existing Neon PostgreSQL
> - Authentication: Existing Better Auth
> - Realtime: Existing Socket.IO and Hocuspocus
> - External agent integration: Existing MCP server
>
> Do not introduce a separate landing page or replace the actual application with a static showcase.
>
> ### 1. Repository and production build audit
>
> - Read AGENTS.md, architecture documentation, roadmap and relevant completed plans.
> - Identify the exact version currently running successfully through pnpm dev.
> - Verify the accepted changes are committed and pushed.
> - Verify production frontend and backend builds.
> - Preserve all existing functionality and visuals.
>
> ### 2. Netlify frontend deployment
>
> - Configure the Vite React frontend as a static site.
> - Establish correct monorepo build commands and publish directory.
> - Configure SPA route fallback for direct navigation and refresh.
> - Configure the production API origin through validated environment configuration.
> - Preserve local pnpm dev behaviour.
> - Ensure the frontend renders without waiting for the backend session request.
>
> ### 3. Render backend
>
> - Reuse our existing Render service.
> - Configure the backend to use api.probu.dev.
> - Verify environment variables, database connectivity, health endpoints, startup and graceful shutdown.
> - Preserve MCP and WebSocket functionality.
> - Avoid unnecessary new services.
>
> ### 4. Authentication reliability
>
> Previously, email/password authentication did not work correctly on the hosted application.
>
> Investigate the actual root cause using available logs, API responses, configuration and database state.
>
> Verify all of the following:
>
> - Email/password registration and login.
> - Email verification and password reset where supported.
> - Google OAuth.
> - GitHub OAuth.
> - Session persistence after refresh.
> - Logout and protected routes.
> - Secure cookie handling between probu.dev and api.probu.dev.
> - Better Auth public base URL and trusted origins.
> - Credentialed CORS requests and CSRF protection.
> - Correct OAuth callback and frontend redirect URLs.
>
> Prefer narrowly scoped secure cookies. Do not disable security features or allow wildcard origins merely to make cross-origin authentication work.
>
> Provide the exact OAuth callback URLs I need to register in the Google and GitHub developer consoles.
>
> ### 5. Cold-start experience
>
> The frontend must load immediately from Netlify.
>
> - Display the actual ProBu sign-in interface immediately.
> - Initiate a bounded backend readiness check in the background.
> - If Render is sleeping, display a subtle Looseleaf-style connection indicator.
> - Handle timeouts, retries and temporary failures gracefully.
> - Do not treat an unavailable backend as an invalid login or expired session.
> - Never expose Render's loading HTML as an application error page.
> - Do not introduce continuous artificial keep-alive traffic.
>
> ### 6. Realtime and MCP
>
> Verify that the separated frontend and backend origins support:
>
> - Socket.IO authentication and reconnection.
> - Hocuspocus collaborative documents over secure WebSockets.
> - Canvas realtime synchronization.
> - Authenticated attachments and previews.
> - MCP connections from external agents at the backend domain.
>
> Review all relative API URLs, WebSocket endpoints and generated resource links. Preserve project isolation and agent permission boundaries.
>
> ### 7. Domain configuration
>
> Prepare the exact Name.com DNS records needed for:
>
> - probu.dev → Netlify
> - www.probu.dev → canonical frontend domain
> - api.probu.dev → Render
>
> Verify HTTPS requirements for .dev domains and automatic certificate provisioning.
>
> ### 8. Persistence and security
>
> - Inspect existing migration history and hosted Neon schema.
> - Audit private file storage, attachments, Canvas images and Vault key persistence.
> - Account for Render's ephemeral filesystem.
> - Do not deploy a configuration that silently loses uploaded files or encryption keys.
> - Keep development fixtures and secrets out of production.
> - Preserve all human-only and private data boundaries.
>
> ### 9. Verification
>
> Prepare a test matrix for desktop and mobile covering registration, all authentication methods, project creation, Tasks, Chat, Documents, Canvas, Vault, MCP, project switching and page refresh.
>
> Include cold-start verification and actual HTTPS domain verification.
>
> ### Deliverable
>
> Create Plan 23 using our established plan format, with:
>
> - Findings from the existing implementation.
> - Required changes and their reasoning.
> - Exact DNS and environment configuration.
> - Exact OAuth callback URLs.
> - Authentication failure diagnosis.
> - Hosting limitations and proposed resolutions.
> - Implementation steps.
> - Verification and rollback strategy.
>
> Use current official documentation and preserve the existing architecture wherever possible.
>
> No paid services without approval. Do not change live DNS, deploy, apply database migrations or start implementation until I approve the plan.
> Automate the entire deployment and configuration process wherever possible using CLI tools, official APIs or browser automation. Reuse my existing authenticated accounts for Name.com, Render, Netlify, GitHub and Google.
>
> Do not ask me to perform manual configuration that you can safely perform yourself. Once I approve the plan, execute the deployment end-to-end.
>
> Ask me only when human authentication, OTP, account authorization, payment or a substantial security decision is required.
>
> Verify the complete application at https://probu.dev before reporting completion.

> before deploying , once give me the correct local site ur deploying
> ill reveiw it and then u can deploy

</details>

## Goal and scope

Serve the existing ProBu Vite app, including the accepted Looseleaf design and current Chat threads, from Netlify at [probu.dev](https://probu.dev). Reuse the existing Render API at `https://api.probu.dev` with Neon PostgreSQL, Better Auth, Socket.IO, Hocuspocus and MCP. A new visitor can see and use the real sign-in interface as soon as the static app loads. Collaboration, private files and Vault remain available once the API is ready. This advances [Deployment and recovery](../docs/product/roadmap.md#deployment-and-recovery-can-move-earlier) and Phase E of the [product requirements](../docs/product/requirements.md).

The user approved implementation, merging into main, publishing and deploying the verified release. They reviewed the app running through local development and waived another manual local review. Complete automated and operator verification before cutover. Human authentication, production data changes, provider approval and spending decisions remain separate gates where required. There is no landing page, simulated production data, AI provider requirement, ongoing wake traffic, or redesign.

### Staged release authorization

The user authorized a public Stage 1 on Netlify and the existing Render service, with the current demo protections if email, durable private storage or the Vault key is unavailable. Set `PROBU_DEPLOYMENT_MODE=split` and `PROBU_PUBLIC_DEMO=1` for that release. The API requires both OAuth providers, collaboration and a compatible database. It does not serve a web bundle. Email/password, attachments and Vault remain disabled. Stage 2 removes the demo flag only after Brevo delivery, R2 persistence and the Vault key are verified. Neither stage authorizes paid services or production data changes without separate approval. The user requested provider APIs or CLIs first and consolidated account authorization.

## Context and decisions

### Audit evidence

| Area | Observation on 2026-12-21 |
| --- | --- |
| Committed application baseline | Commit [`928f82752b2223baf3f751825c5740d9832629c3`](https://github.com/VijayBharath22/ProBu/commit/928f82752b2223baf3f751825c5740d9832629c3) on [`review/plan-24`](https://github.com/VijayBharath22/ProBu/tree/review/plan-24) contains the previously uncommitted sign-in, Overview and workspace changes, plus the design records. GitHub `main` still points to `c4a0f037868a9670cc426f705f2b8b8c16a49688` (persistent Chat threads). Use the review branch’s application baseline when implementation is approved. The deployment candidate will be the later pinned commit approved in the user’s local review. |
| Local runtime | Chromium on the existing workspace Vite listener at `127.0.0.1:5300` rendered the live sign-in credential form at 1440 px and 390 px. The development Overview rendered the shared desktop sidebar and opened the shared mobile drawer. Its API proxy returned ready with email-only capabilities. These were local UI smoke checks. Hosted authentication, signed-in regression on real data and the split review profile are pending. |
| Production build | `pnpm lint`, `pnpm typecheck` and `pnpm build` passed with Node 26.13.1 and pnpm 12.29.0 on the application tree captured in `928f827`. Both scoped builds also passed in the first audit. Vite emitted large-chunk and React compiler directive warnings. Confirm provider support for the pinned tools and repeat both release builds from the exact candidate commit. [Node release schedule](https://nodejs.org/en/about/previous-releases) |
| Installed interfaces | Vite 8.4.4, React 19.3.1, Express 5.3.0, Better Auth 1.7.30 on both sides, Socket.IO 4.8.3, Hocuspocus 4.11.0, Drizzle 0.45.4, pg 8.23.1 and Sharp 0.35.6. MCP uses the installed official Node/server packages at 2.1.3 and 2.6.0. The installed Better Auth types and implementation govern the exact option signatures. |
| Neon | Metadata-only read-only queries through the configured direct and pooled Neon URLs matched all committed Drizzle migration hashes from `0000` through `0009_chat_threads`. The public schema included Better Auth, attachment bindings, Canvas, Documents, Vault and agent relations. [Plan 23](23-live-chat-threads.md#neon-development-rollout) identifies that target as Neon development. Render’s connection target still needs an account-side check. Deploying this revision to a matching target needs no new migration. |
| Public DNS and hosting | Public DNS returned Name.com nameservers, an apex A record of `91.195.240.94`, and no explicit `www` or `api` CNAME or apex CAA in the lookup. All three HTTPS probes failed TLS. GitHub CLI authentication and remote read access worked. GitHub listed no repository webhooks, workflows or deployments during re-audit. Provider-side auto-deploy rules still require confirmation. The checkpoint went to a new review branch with documented Render and Netlify deploy-skip flags. [Render skip rules](https://render.com/docs/deploys#skipping-an-auto-deploy) · [Netlify skip rules](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/#skip-a-deploy) The authenticated Render service ID, deployed SHA, raw log history, production environment, Netlify site name and OAuth console state were unavailable in this audit session. No hostnames are inferred from the repo name. |
| Earlier work | [Plan 10](10-real-authentication-and-navigation.md) shipped verified password auth and local mail delivery with hosted mail and real GitHub OAuth outstanding. [Plans 15](15-file-storage-and-attachments.md), [16](16-collaborative-documents.md), [17](17-persistent-collaborative-canvas.md), [18](18-encrypted-project-vault.md) and [19](19-mcp-server-and-agent-integration.md) establish the storage, persistence, authorization and MCP constraints. [Plans 20](20-frontend-refinement-and-portfolio-readiness.md), [21](21-notebook-overview.md) and [22](22-live-project-visual-rollout.md) establish the accepted visual baseline. The current hosting direction follows the [technology specification](../docs/architecture/tech-stack.md#cloud-deployment) with the newly registered custom domain and chosen hosts. |

The checkpoint changes no API, shared contract, Vite config, dependency lockfile or migration files. The hosted mail, auth origin, WebSocket and persistence findings still apply. The production sign-in illustration is already implemented and labeled fictional. Its loading and error layouts currently wait for session or capability resolution before showing the form. Preserve the illustration on the immediate sign-in screen and keep the Overview’s shared navigation. The HTML concepts under `docs/design/verification/overview-concepts` are design history with local font paths. Publish only `apps/web/dist` and check that fixture routes and design evidence files are absent from the Netlify artifact.

### Hosted password authentication diagnosis

**Confirmed in code.** [readAuthEnv](../apps/api/src/env.ts) only builds production mail configuration for `AUTH_EMAIL_MODE=smtp` with valid credentials. [createHumanAuth](../apps/api/src/auth/service.ts) enables password auth only when a mailer exists and requires verified email. [The HTTP boundary](../apps/api/src/app.ts) returns HTTP 503 `AUTH_UNAVAILABLE` for email routes when mail is absent. With SMTP configured, the default delivery ports are 587 or 465. A Render Free service blocks both, as well as port 25. A delivery failure can leave a credential unverified while the app returns a generic verification or reset response to protect against account enumeration. Either mechanism can explain a previous report of broken email sign-in. [Mailer](../apps/api/src/auth/email.ts) · [Render port restrictions](https://render.com/docs/outbound-connections) · [Better Auth password policy](https://better-auth.com/docs/authentication/email-password)

**Historical cause remains unconfirmed.** On authorized account access, correlate the reported attempt window with the previous deploy SHA, plan and startup/route/mail logs. First capture GET `/api/auth-capabilities`, `/health`, `/ready`, and `/api/auth/get-session` on the actual service. Compare environment mode and SMTP port without exposing values. With a read-only transaction on the actual Render-connected DB, validate migration hashes and relation shape. Only inspect verification/account state for a consenting affected account or an approved isolated test identity. Use status, structured code and redacted failure stage to distinguish mail disabled (503), mail attempted but blocked/rejected (mail failure with an unverified credential), invalid origin (403), unready DB/schema drift (503 or server error), rejected credentials, and successful sign-in followed by cookie loss. If logs have expired, record what can be reproduced from the preserved configuration and leave the original incident unresolved where evidence is missing.

## Design

### Netlify static application and cold start

- Link the existing GitHub repo to the account’s ProBu Netlify site, or create one in that account if missing. Keep the repository root as base, with the proposed root `netlify.toml` build command `pnpm --filter @probu/web... build` and publish directory `apps/web/dist`. Verify the root frozen-lockfile install and pnpm pin from `packageManager` in the build log. Put the unforced SPA rewrite `/* /index.html 200` last, allowing actual assets to resolve first. `probu.dev` is primary. Netlify serves and redirects `www` to the apex with path and safe query handling. Disable deploy previews with production credentials or give them isolated services. [Netlify monorepos](https://docs.netlify.com/build/configure-builds/monorepos/) · [Build dependencies](https://docs.netlify.com/build/configure-builds/manage-dependencies/) · [SPA rewrites](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/)
- Add a shared web URL configuration used by Vite validation and runtime consumers. A split build requires an HTTPS origin without a path, query, fragment or credentials. The deployment build checks for `https://api.probu.dev`. Local `pnpm dev` keeps the relative Vite proxy for APIs, readiness and sockets. Preserve existing same-origin self-host/Funnel builds. Keep secrets out of `VITE_*`. [Vite environment modes](https://vite.dev/guide/env-and-mode)
- Render the public auth forms independently of both the session and capabilities gates in `SessionBoundary` and `CredentialScreen`. Preserve the approved illustration in each sign-in state. The root paints the existing sign-in panel while identity is unknown and resumes the signed-in destination when a valid session arrives. A protected deep link shows only the existing app shell or progress state until session confirmation, and resumes the intended route or requests sign-in after a definitive anonymous response. Keep the sign-in/sign-up forms and visual tokens. Gate submission and provider navigation until the API is ready and capabilities are known, with useful status text and no lost input. Keep account callbacks and recovery screens reachable while session state is unknown.
- Run one single-flight, credential-free `GET https://api.probu.dev/ready` sequence during session initialization, with per-attempt timeouts of at most 10 seconds, jittered backoff capped at 10 seconds, and a 90-second total deadline. Stop on a validated 200 JSON `{ "status": "ready" }`, unmount, or deadline. After about one second show a quiet Looseleaf connection status using an accessible live region, with a usable retry control after failure. Abort superseded attempts. Treat timeouts, invalid JSON, upstream HTML, failed CORS and non-ready responses as unavailable. Never render the response body or use it to clear a session. After readiness, load capabilities and confirm the session. Keep confirmed identity during transient failures without exposing protected data to a fresh or changed identity. Reconcile on reconnect and verified auth outcomes. Preserve real app traffic and revocation checks. Remove unconditional 60-second session polling in the production split profile and use focus, relevant activity, expiry and server revalidation. A failed mutation is never replayed on an ambiguous response unless it already has a safe idempotency contract. [Render Free idle behavior](https://render.com/docs/free)

### Render configuration and lifecycle

Reuse the existing Node web service as one instance, root directory at the repo root. Build with `pnpm install --frozen-lockfile --prod=false && pnpm --filter @probu/api... build`. Start with `cd apps/api && exec node dist/index.js` so the process receives SIGTERM. Add an explicitly validated split mode that listens on `0.0.0.0:$PORT` without requiring a web bundle or turning off Files/Vault. Keep local loopback and existing self-host deployment paths. Use `/health` for liveness and Render’s `/ready` health check for traffic admission. Require correct schema, configured persistence and key compatibility at startup without running migrations. Bound the live Neon connectivity check and avoid external mail or object provider calls on every probe. Probe platform thresholds against Neon wake time. Keep HTTP, collab, file cleanup and database shutdown inside the Render drain budget, and verify actual SIGTERM plus client reconnection. Render can overlap old and new instances during rollout, so test with real sockets and flush pending collaboration writes. If the overlap cannot preserve in-flight collaboration and storage semantics, use a controlled drain window for cutover. Pin the tested SHA and guard Git pushes from automatic deploy before approval. [Render Node versions](https://render.com/docs/node-version) · [Health checks](https://render.com/docs/health-checks) · [Deploy and SIGTERM](https://render.com/docs/deploys)

| Target | Proposed exact variables or value source |
| --- | --- |
| Netlify production build | `NODE_VERSION=26.13.1` subject to the supported patch check above. `VITE_API_ORIGIN=https://api.probu.dev`. pnpm `12.29.0` from the root package manager pin. Use the same Node patch on both platforms. |
| Render runtime | `NODE_ENV=production`, `NODE_VERSION=26.13.1`, `PROBU_DEPLOYMENT_MODE=split` (new), `BETTER_AUTH_URL=https://api.probu.dev`, `PROBU_WEB_ORIGIN=https://probu.dev` (new), `COLLAB_ENABLED=true`. Use Render’s injected `PORT` (normally `10000`). Leave `PROBU_REMOTE_TEST` and `PROBU_PUBLIC_DEMO` unset. |
| Neon | `DATABASE_URL` is the verified pooled production Neon URL with certificate verification. Keep the matching direct `DATABASE_URL_DIRECT` in the authorized operator environment for metadata, backups and approved migrations only. Reuse the runtime defaults initially, including `DB_POOL_MAX=5`. Keep development pointing at its separate target. |
| Auth | `BETTER_AUTH_SECRET` is supplied through Render’s secret configuration. Preserve the deployed secret for an existing auth database, because it also protects stored OAuth tokens. Use an independent secret only for a new environment. Set the production `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` from the authorized OAuth accounts. Leave `AUTH_TRUSTED_PROXY` unset until Render’s forwarding chain and real-IP behavior are verified. Apply the narrowest documented proxy trust and test throttling through Render. |
| Email | Proposed `AUTH_EMAIL_MODE=brevo-api` (new), `AUTH_EMAIL_API_KEY` from the chosen account and `AUTH_EMAIL_FROM=no-reply@probu.dev` after sender authentication. Node HTTPS transport over port 443, with bounded timeouts and existing quiet error handling. Preserve local Mailpit and SMTP support. Add sender DNS records generated by the provider only after approval. |
| Files | Proposed `FILE_STORAGE_DRIVER=r2`, `FILE_R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `FILE_R2_BUCKET=probu-production-private` (or the verified existing production bucket), `FILE_R2_ACCESS_KEY_ID`, and `FILE_R2_SECRET_ACCESS_KEY`. Use bucket-scoped credentials and the R2 S3 signing region `auto`. `FILE_STORAGE_ROOT` stays local only under this configuration. |
| Vault | Proposed secret `PROBU_VAULT_KEY_BASE64` available only to the Render runtime if using boot-time materialization or an equivalent validated secret loader. Decode exactly 32 bytes and preserve the existing key identity. If using the current loader, materialize `/tmp/probu-private/vault.key` under a process-owned 0700 directory, set file mode 0600, and set `PROBU_VAULT_KEY_FILE=/tmp/probu-private/vault.key`. The durable value is the protected Render secret and a separately protected backup. |

No secret values go in `netlify.toml`, deploy scripts, browser bundles, config diffs, screenshots or logs. Render’s provider-hosted domain must not act as an alternate auth origin. Preserve it during rollback validation, then disable it or restrict public application traffic to the canonical API host after confirming platform health probe behavior.

### Authentication, cross-origin requests and redirects

- Set Better Auth’s public base URL to the API origin, with exact trusted origins `https://probu.dev` and `https://api.probu.dev`. Configure the auth client with the API origin and verify that the installed client’s default `credentials: "include"` applies. Set credentials explicitly on the separate fetch and Axios clients. Preserve 30-day renewable DB sessions, authoritative lookup, OAuth state safeguards, explicit same-email linking and required email verification. Use API host-only `Secure; HttpOnly; SameSite=Lax` cookies and no `Domain` attribute. The two HTTPS origins are same-site, and credentialed browser requests target the host that sets the cookie. Confirm browser acceptance, refresh and logout. [Better Auth security](https://better-auth.com/docs/reference/security)
- Add exact credentialed CORS for the apex frontend on human HTTP endpoints. Preflight permits only the methods and headers in use and runs before auth and limiters. Include `Vary: Origin` and CORS on structured API errors. Readiness may use exact-origin credential-free CORS. Keep explicit server Origin checks on password, account, project, file and Vault writes, including rejection of cross-site/missing origins where already required. Keep the Better Auth CSRF checks and protect OAuth callbacks through the existing state flow. Account and project guards currently compare to one shared origin. Give them the explicit browser origin for the split deployment and check the API host independently. CORS does not replace authorization.
- Update all redirect producers and exact destination guards in [auth service](../apps/api/src/auth/service.ts), [account settings](../apps/api/src/auth/account-settings.ts), web auth and Vault. Build frontend returns against a fixed validated origin: `https://probu.dev/onboarding`, `https://probu.dev/sign-in?error=oauth`, `https://probu.dev/verify-email?checked=1`, `https://probu.dev/set-new-password` (reset token in the existing fragment), `https://probu.dev/account/settings` with the existing outcome query or password confirmation fragment, and `https://probu.dev/vault-reauthenticated` with the existing result. Verification’s token endpoint stays on the API host. Preserve allowed redirect shapes, session/user binding for link and Vault intents, and same-origin checks for the Vault popup message. Keep auth/token pages and responses out of persistent caches and redact URL queries in telemetry. Test redirects from verification and reset email on desktop and mobile.
- Keep auth mode and delivery status distinct. An HTTPS mailing adapter sends existing account messages through Brevo’s `POST https://api.brevo.com/v3/smtp/email`. Validate response shape and capture sanitized operational outcomes. Require verified sender, delivery and bounce observability, quota checks and real inbox results before launch. Keep reset and resend responses neutral and retain cooldowns. Reuse an existing suitable HTTPS transactional provider if the account already has one, with the same verification and cost gates. [Brevo send API](https://developers.brevo.com/reference/send-transac-email) · [Sender domain authentication](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC)

| Console | Exact callback | Other settings |
| --- | --- | --- |
| Google Auth Platform, Web application client | `https://api.probu.dev/api/auth/callback/google` | Add the URI under authorized redirects on the verified production client. Configure `probu.dev` as the app domain where required. Use an external audience available to intended visitors and check the consent screen, publishing status, testing restrictions and minimal scopes before release. Preserve local callbacks separately. [Google OAuth Web server flow](https://developers.google.com/identity/protocols/oauth2/web-server) · [Better Auth Google](https://better-auth.com/docs/authentication/google) |
| GitHub Developer settings, OAuth App | `https://api.probu.dev/api/auth/callback/github` | Homepage `https://probu.dev`. A GitHub OAuth App supports one callback. Reuse its existing production app where compatible, or use a separate production app from the existing GitHub account. Verify private verified email handling and the required email scope. [GitHub OAuth App setup](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) · [Better Auth GitHub](https://better-auth.com/docs/authentication/github) |

### Realtime, media and MCP

- Route Socket.IO polling and upgrade to `https://api.probu.dev` at `/api/realtime`. Configure credentialed polling CORS on Socket.IO itself and independently enforce the exact frontend Origin on admission, including WebSocket upgrades. Use `wss://api.probu.dev/api/collab` for Hocuspocus, matching the frontend Origin and API destination while preserving existing cookie, authorization, save and revocation checks. Preserve Canvas invalidation/edit synchronization through Socket.IO. Test both transports, stale connection eviction, project switching and reconnect. [Socket.IO CORS](https://socket.io/docs/v4/handling-cors/) · [Render WebSockets](https://render.com/docs/websocket)
- Inventory API fetches beyond Axios, including auth capabilities, account password routes, Vault export and every upload/download. Resolve Chat previews, Tiptap file nodes, Canvas images and attachments to the fixed backend, while UI navigation, invites and resource deep links point to `probu.dev`. Use credentialed fetch or direct authorized same-site resources according to each existing path. Preserve download disposition, content type, no-store, and current authorized checks. Never attach credentials to arbitrary URLs in user content. Check any frontend content security directives against both HTTPS and WSS origins.
- Generate client instructions with `https://api.probu.dev/api/mcp`. Maintain the strict Host/Origin admission rule, bearer-only credentials, no cookies or query tokens, no frontend CORS grant for MCP, project-scoped roles and revocation. Test Streamable HTTP negotiation, tool results and disconnect recovery from an actual external coding client. Document the observed client timeout and safe manual retry on a cold connection. [Existing MCP transport](19-mcp-server-and-agent-integration.md#transport-and-endpoint-appsapisrcmcp)

### Persistence and recovery

- The current [storage adapter](../apps/api/src/files/storage.ts) stores bytes locally, and [file service](../apps/api/src/files/service.ts) relies on local staging and reconciliation beyond its object interface. Neon holds metadata and bindings. Canvas JSON and document state persist in Neon, while their image originals and previews use the same private file system as Chat. Render Free removes local files on restart, redeploy and spin-down, and its public-demo flag deliberately disables storage and Vault. Implement private S3-compatible R2 backing behind the current server file service. Keep ephemeral scratch only for bounded staging and image processing. Preserve provisional uploads, quotas, expiry, object/DB ordering, deduplication or no-overwrite semantics, bounded streaming, and membership checks before and during transfer. Keep provider calls outside DB transactions. Reconcile missing/unreferenced bytes after interruption without deleting any referenced object. Disable public bucket access, public URLs and cache. [Render Free storage limits](https://render.com/docs/free) · [R2 access tokens](https://developers.cloudflare.com/r2/api/tokens/)
- Before activating the new storage driver, inventory actual stored metadata versus bytes and record a protected count/checksum manifest. Where hosting already has files, copy originals and previews from the authoritative volume or backup to the corresponding object keys under a write drain, and compare both inventory and sampled authorized reads. Missing bytes require recovery or an explicit data decision. A fresh production DB is only appropriate if the hosted DB is empty/disposable or the user approves moving to a separate isolated target. Never expose a Neon development branch containing private data, test identities or fixtures as a public release by default. Do not reseed or reset a hosted DB. Use compatible reviewed migrations only if the target is behind and after backup and authorization. Keep the [database model](../docs/architecture/data-model.md) current if database architecture changes.
- Reuse the exact matching Vault key for existing ciphertext and verify correspondence with `vault_key_state` without revealing any values. Validate it before accepting traffic and confirm a restart can decrypt the same synthetic fixture. For a genuinely fresh Vault, generate and securely back up its key once outside the repo. Preserve nonce bookkeeping across restore, documented in [Vault setup](../docs/setup.md#encrypted-project-vault). An unreadable key or unavailable private storage blocks a full-feature launch.
- Take a coordinated encrypted DB backup, private object manifest/backup and separately protected key/config backup. Rehearse restore to an isolated environment and verify files, Canvas and collaborative changes, human-only data and Vault decrypt. An archive is not a backup. Preserve the single authoritative application per environment.

### Name.com records, certificates and automation

Keep Name.com nameservers. Read existing DNS IDs and routing state before writing and save the exact previous values for rollback. Proposed routing records on the standard Netlify network:

| Type | Name.com host | Answer | TTL |
| --- | --- | --- | --- |
| A | apex, blank host in API if required (`@` in DNS notation) | `75.2.60.5` | 300 seconds if supported |
| CNAME | `www` | `<verified-netlify-site-name>.netlify.app` | 300 seconds if supported |
| CNAME | `api` | `<verified-existing-render-service>.onrender.com` | 300 seconds if supported |

The two CNAME answers are the exact provider-assigned default hostnames shown after authenticated site/service lookup. The plan leaves these account-specific values unfilled until verified and requires recording them in the proposed live diff before applying it. Use the apex target from Netlify’s production domain panel if it assigns a different network target. Remove only conflicting routing records for the same hostnames, including parking/forwarding and incompatible A/AAAA entries. Preserve unrelated MX/TXT/DNSSEC and check any CAA requirements for both providers. Domain ownership or email sender challenges use only values issued by the authorized dashboards. Add and verify custom domains at both hosts, wait for automatic certificates, then test DNS from authoritative and independent recursive resolvers plus valid SNI chains for all three hosts. `.dev` is HTTPS-required in browsers, including aliases. Confirm `www` reaches the apex through Netlify and no HTTPS flow depends on a certificate exception. [Netlify external DNS](https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/) · [Netlify certificates](https://docs.netlify.com/manage/domains/secure-domains-with-https/https-ssl/) · [Render custom domains and CAA](https://render.com/docs/custom-domains) · [Google Registry .dev](https://www.registry.google/domains/dev/)

Use authenticated GitHub CLI, [Render API](https://api-docs.render.com/reference/list-services), [Netlify API or CLI](https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api/) and [Name.com API](https://www.name.com/api-resources) where account access supports the operations. Use the authenticated browser for dashboard-only steps including Google/GitHub OAuth configuration and certificate confirmation as needed. Match returned resource IDs to the account, repo and domain before any write. Produce a redacted read/compare/apply diff, skip already-correct state, poll deploy/certificate status with a deadline, verify readback, and persist only safe metadata in the rollout record. Reuse existing sessions where possible. Hand off only sign-in, OTP, explicit account consent, payment or a consequential security/data decision. Avoid storing API tokens in scripts or asking for them in chat.

## Dependencies and cost

Existing GitHub, Name.com, Netlify, Render and Neon accounts. Proposed additions are a pinned AWS SDK v3 S3 client for the R2 adapter, a private R2 Standard bucket and an HTTPS transactional sender. Verify the relevant plans, quotas, data handling and spending controls before provisioning. R2 includes a free allowance but requires subscription checkout and can charge for usage beyond it. Any paid upgrade, billable activation or payment authorization requires separate approval. If there is no approved durable private storage option, hold the full launch. Apply the same gate if reliable verification/reset email cannot be delivered within the authorized budget. Render’s Free compute wake and Neon’s potential suspend remain visible as connection latency rather than a page-level outage. No spend was incurred for the plan audit. [R2 setup](https://developers.cloudflare.com/r2/get-started/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [Render Free](https://render.com/docs/free) · [Neon pooling](https://neon.com/docs/connect/connection-pooling)

## Implementation steps

This checklist covers the full deployment. The [Stage 1 close-out](#stage-1-close-out-and-handoff) records the accepted demo scope and its verification.

- [ ] 1. After plan approval, start from the pushed application baseline `928f827` on `review/plan-24`. Reconcile any later target-branch changes with that baseline before freezing a candidate. Hold a merge that can deploy until the regression and production safety gates pass. Confirm and record the existing provider identities, last deployed SHA, auto-deploy triggers, service plan and logs, and the authoritative data target. Close or qualify the password incident with the diagnostic matrix above.
- [x] 2. Add the split web settings and API startup profile in Vite, web client configuration, API env/startup and Express boundaries. Add root `netlify.toml`. Build both workspace slices from the frozen lockfile. Verify normal local startup and the split config with two distinct same-site HTTPS origins using isolated accounts and PostgreSQL.
- [ ] 3. Adapt auth origins, CORS and redirects; implement the authorized production email transport and the existing sign-in shell’s connection states in the auth route/client modules. Exercise success and failure cases with capture-only email locally, then test the provider after cutover authorization. Run auth and project suites.
- [ ] 4. Route realtime and file traffic through the backend, update MCP endpoint generation, implement the approved durable storage driver and protected Vault key injection, and validate data/restore and restart behavior. Keep authorization and collision/idempotency behavior in existing application services. Run Files, Tasks, Chat, Documents, Collab, Canvas, Vault and Agents tests.
- [ ] 5. Freeze the verified release candidate. Record the commit SHA, build profile and verification evidence. Check the split HTTPS profile from the same SHA using an isolated environment. The completed user review of the local app satisfies the manual visual checkpoint.
- [ ] 6. After regression and production safety checks, snapshot existing deployment, DNS and protected configuration. Verify the Render database target, storage/key and mail gates. Prepare the production environment, apply only specifically authorized required migrations, configure both OAuth consoles and provider domains, and publish the pinned SHA to the existing Render service and Netlify site. Apply the verified Name.com routing diff, wait for both providers’ certificates and hold resume/portfolio promotion until the matrix passes.
- [ ] 7. Run HTTPS and cold-start checks plus the full public application matrix. Capture redacted results, screenshots, deploy IDs, Git SHA, DNS/cert evidence, and restore/rollback outcomes. Update [setup](../docs/setup.md), the roadmap milestone, and the plan/index at close-out. Keep any unverified real-client or previously reported incident evidence explicitly marked.

## Acceptance and verification

Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, both scoped release builds and relevant root `pnpm test:*` scripts using their disposable PostgreSQL configuration. Cover auth, projects, overview, tasks, chat, files, documents, collab, canvas, vault and agents. Provider-facing smoke checks use consenting test accounts and a clearly named isolated test project with synthetic content. Run Chromium plus a WebKit/mobile browser where available. Record screenshots at 1440 px and 390 px and check keyboard focus, contrast and reduced motion for the connection indicator.

| Journey | Desktop and mobile evidence |
| --- | --- |
| Initial load and cold start | Measure first actual sign-in paint with warm, delayed, fully sleeping and blocked API. Aim for form paint within 2 seconds on a warm static deploy over a representative broadband connection, record a throttled mobile result, and show it before any readiness response in every case. Confirm there is no provider loading markup, input loss or forced logout. Observe natural Render idle from a closed test browser and confirm wake in logs, then exercise timeout and retry with no continuing probes after the budget. |
| Password lifecycle | Register, receive verification, verify, sign in, refresh, logout and open a protected deep link. Test wrong password, unverified account, expired/already-used verification, resend, reset, revoked previous sessions, and graceful mail outage. Compare status codes and real inbox delivery. |
| Google and GitHub | Run separate genuine OAuth flows, cancellation, session refresh, account linking, and Vault reauthentication. Inspect actual redirect destinations and cookie attributes with third-party cookies blocked. Confirm duplicate email handling follows existing explicit linking policy. |
| Projects and Tasks | Create project, invite a second human, switch projects with separate view state, create and move Tasks, and verify peer updates after reconnect and reload. Deny a nonmember and verify the UI never shows the previous project during switching or logout. |
| Chat and files | Send messages, reply in threads, attach a real synthetic image/document, open preview/download, refresh and repeat after Render restart. Check upload retry/failure and denied downloads for outside-project accounts, nonparticipants in DMs and agents for human-only resources. Inspect no-store and no public object URL. |
| Documents and Canvas | Two humans edit simultaneously and reload persisted Documents and Canvas, including an authorized image. Capture a secure Hocuspocus upgrade, Socket.IO polling/upgrade, Canvas updates, loss/reconnect, project/membership revocation and post-redeploy content convergence. |
| Vault | Add and reveal a synthetic secret, verify password and linked-provider reauthentication and export from the real frontend, then confirm persistence after restart and isolated restore. Verify denied agent/nonmember access and fail-closed behavior for missing or mismatched key. |
| MCP | Use the official client and at least one real external coding client with a short-lived test credential. Run initialize, list tools and a permitted read/mutation/readback; test wrong scope, revoked credential, human cookie rejection, protected content denial and cold reconnect behavior. |
| HTTPS and isolation | Validate apex, www and API DNS, redirect destination, TLS issuer/hostname, deep-link refresh, secure WSS and structured health responses. Check exact-origin CORS, preflights and CSRF denial from a controlled unrelated origin and sibling origin, plus auth and socket rejection for invalid origin. Verify direct API permission checks independent of browser CORS and no secrets or fixtures in public artifacts. |

### Rollback

Record before/after deploy IDs, build settings, OAuth callbacks, DNS record IDs, runtime config revisions and database schema state. Keep a tested, compatible API/frontend pair and retain old OAuth configuration until acceptance. On unacceptable auth failure, loss of realtime writes, privacy regression or failed persistence, stop public promotion and pause affected writes. Restore the compatible Netlify deploy and Render revision plus the corresponding environment/domain settings. If cutover DNS caused the failure, restore the previous records through Name.com after rechecking their intended destination and TTL. The previous parked apex offers no working ProBu service, so this is a DNS reversal and not an availability recovery. Preserve any newly written data and check compatibility before reverting API versions. Leave additive migrations in place when compatible. Any destructive restore requires explicit approval, current backup, documented impact and a coordinated DB/media/key restore. Verify the restored service and check expiry, redacted errors, and authorization again.

## Risks and open questions

- The exact Render/Netlify hostnames, provider plan details and historical auth failure require account access. The deployment steps obtain those values through authenticated reads before proposing the DNS diff.
- The release needs an approved private storage and mail setup. R2 subscription checkout or billable provider limits can block deployment under the ₹0 requirement. Reuse equivalent existing approved capacity when it is available and verifiable.
- If Render and local development use the same Neon data, or if the hosted service lost bytes or the matching Vault key, confirm retention and isolation before migration or cutover. Keep the existing environment recoverable.
- Browser cold starts can expose an API delay even though Netlify renders immediately. Keep the measured delay, auth provider audience constraints, and any remaining client limits in the launch record.

## Result (close-out)

Initial planning and repository review only. The pre-existing local refinements and design evidence were committed and pushed to the GitHub review branch before re-auditing. Lint, typecheck, production build, browser UI smoke checks, and documentation checks ran. The first audit’s Neon metadata and public DNS/TLS findings are unchanged by the checkpoint. Hosted login, OAuth, real-domain collaboration and production persistence remain pending. No deployment implementation, provider changes, live DNS updates or migrations were performed.

### Historical implementation checkpoint before Stage 1

- Continued from `review/plan-24` at `86ea4fb`. The approved frontend baseline remains in the branch history. The split deployment edits are saved in the local working tree and have not been committed or pushed.
- Added split frontend/API URL and origin plumbing in the web and API, credentialed browser requests, readiness and sign-in form gating, Netlify build configuration, a Brevo transport, a private R2 adapter, and startup checks for migration history and the Vault key. The end to end split deployment is unverified.
- Confirmed the existing [Render service](https://probu-vijay.onrender.com) is Render Free and deploys GitHub `main`. The live capability response reports `email: false`, `publicDemo: true`, and both OAuth providers enabled. The deployed app currently returns authentication unavailable for email routes under that configuration. Older incident logs and successful provider sign-ins remain unverified.
- Auth (16), Projects (5), Tasks (2), Overview (1), Chat (3), Files (15), and Documents (4) test assertions passed on disposable PostgreSQL. The Collab suite stopped at its fixture guard because the runner used `probu_plan16_test` instead of `probu_collab_test`. Use a separately migrated DB with that name on a fresh disposable instance. Canvas, Vault, Agents/MCP, the final combined checks and the hosted matrix remain pending.
- Stopped the development process started for the port 5173 review and the disposable Plan 24 PostgreSQL container. Verified ports 5173, 3000 and the disposable DB port were free. The pre-existing 5300 instance remains running. No live settings, DNS records or migrations were changed, and the work did not merge into `main` or deploy.

### Stage 1 local verification

- Enabled `PROBU_DEPLOYMENT_MODE=split` with `PROBU_PUBLIC_DEMO=1`. Verified the real split API started on an isolated database without an email transport, R2 credentials or a Vault key. Both OAuth providers and collaboration remained enabled.
- Lint, typecheck and the production build with the Netlify API origin passed. Outstanding suites passed on disposable PostgreSQL or local web fixtures: Collab (8), Canvas (2 API and 6 web), Vault (7) and Agents/MCP (16). The Vault rerun used a disposable private key file. The previous 46 test passes were retained.
- A Chromium smoke test used a production web artifact, the split Node entry point, separate local HTTPS origins and a disposable database. Sign-in rendered at 1440 and 390 px before simulated readiness, handled provider HTML and stopped polling after readiness. Checked exact CORS and denied-origin preflight, disabled password auth and Vault, unauthenticated MCP denial and both generated OAuth callback URLs. An isolated host-only secure session persisted through protected project navigation and document refresh. Credentialed Socket.IO polling and both secure WebSocket upgrades succeeded.
- The hosted release below records the subsequent domain, OAuth and database checks.

### Stage 1 hosted release

- Git candidate `8169dd140f491447fd45a10b789ff88a001c930b`. Render service `probu-vijay` deploy `dep-dck9jk59el5s73bvle10` is live on that commit, with automatic deploy paused for the controlled cutover and restored after the verified commit was fast-forwarded to GitHub `main`. Netlify published the same commit’s locally built static bundle as deploy `6b2899eea46b3982eb824bf1`. The ZIP API published the bundle directly even though preview was requested. It replaced deploy `6b260ef8fbb832c7f5e7d23e`. Verified the Netlify provider URL and SPA deep links.
- Confirmed Render's actual Neon target through read-only migration metadata. It matched `0000` through `0007`. Verified creation and full archive readability of an encrypted operator backup kept outside Git. The operator keeps the encryption credential separately. After user authorization, applied only `0008` and `0009`, and confirmed exact hashes and expected relations on both direct and pooled connections.
- Name.com records now point the apex and www to Netlify and the API subdomain to Render. Render verified the API domain and serves HTTPS. Live smoke checks passed for liveness/readiness, credentialed CORS and untrusted-origin rejection, anonymous protected API and MCP rejection, exact OAuth callback URLs and host-only secure OAuth state cookies. The user confirmed saving both callbacks in the OAuth consoles. Signed-in hosted collaboration was not exercised by automation.
- Netlify issued a valid certificate for `probu.dev` and `www.probu.dev`. Both force HTTPS, and `www` redirects to the canonical apex with the path and query preserved. Chromium verified the hosted sign-in page at 1440 px and 390 px, available Google and GitHub controls, and safe redirect from a protected SPA deep link. Live checks also verified allowed-origin Socket.IO polling and rejection of untrusted Socket.IO and Hocuspocus upgrades. The user confirmed that Google and GitHub sign-ins worked. The hosted MCP endpoint was verified with an anonymous rejection, and authenticated MCP and collaboration passed against isolated PostgreSQL in local verification. No production MCP credential or synthetic project was created. Stage 2 is deferred at the user’s request. Demo mode keeps email/password, private files and Vault disabled. Read-only inventory found no existing Vault key state, Vault ciphertext or attachment object references on hosted Neon. No paid plan, storage subscription or email provider was enabled.

### Stage 1 close-out and handoff

The user confirmed manual testing and accepted the hosted OAuth demo on 2026-12-21. The deployed application SHA is `8169dd140f491447fd45a10b789ff88a001c930b`. The GitHub main close-out adds documentation to that application baseline.

| Provider | Stage 1 configuration |
| --- | --- |
| Netlify | `probu-vijay` serves [probu.dev](https://probu.dev). Production deploy `6b2899eea46b3982eb824bf1` is ready with HTTPS enforced. The release record ties the uploaded static bundle to the application SHA. The manual ZIP deploy has no provider Git commit metadata. The checked-in [build profile](../netlify.toml) uses Node `26.13.1`, `PROBU_BUILD_PROFILE=split`, `VITE_API_ORIGIN=https://api.probu.dev`, the root pinned pnpm `12.29.0`, and `apps/web/dist` with an SPA fallback. |
| Render | Free native Node service `probu-vijay`, one instance in Singapore, tracks GitHub `main` with auto-deploy on commit. Live deploy `dep-dck9jk59el5s73bvle10` reports the application SHA. The build runs from the repo root with `npm exec --yes --package=pnpm@12.29.0 -- sh -c 'pnpm install --frozen-lockfile --prod=false && pnpm --filter @probu/api... build'`. Start runs `cd apps/api && exec node dist/index.js`. Render probes `/ready`. |
| Render runtime and Better Auth | `NODE_VERSION=26.13.1`, `NODE_ENV=production`, `PROBU_DEPLOYMENT_MODE=split`, `PROBU_PUBLIC_DEMO=1`, `PROBU_WEB_ORIGIN=https://probu.dev`, `BETTER_AUTH_URL=https://api.probu.dev`, `COLLAB_ENABLED=true`. The API uses Render's injected port. Render holds the database and auth credentials. OAuth callbacks are `https://api.probu.dev/api/auth/callback/google` and `https://api.probu.dev/api/auth/callback/github`. |
| Name.com | TTL 300 seconds for all three records. Apex `A 75.2.60.5`, `www CNAME probu-vijay.netlify.app`, `api CNAME probu-vijay.onrender.com`. Netlify redirects `www` to the apex, preserving the path and query. Render serves the canonical API origin and rejects application routes on the provider hostname. |
| Neon | Render uses its existing pooled hosted target. The direct connection is for authorized operator tasks. Both connections verified the migration ledger through `0009` at cutover. The operator holds the encrypted pre-migration backup and separate recovery credential outside the repository. |

**Verification.** The earlier local and hosted rollout results are recorded above. At close-out, read-only Render, Netlify and Name.com checks confirmed the recorded deployment IDs and routing. Public HTTPS checks passed for the sign-in shell and SPA fallback, the `www` redirect, API liveness and readiness, demo capabilities, credentialed CORS for the frontend, rejection of an unrelated preflight, anonymous protected API and MCP denial, and canonical API host enforcement. The user separately confirmed that Google and GitHub sign-in worked and accepted Stage 1 after manual testing.

**Outstanding limits.** The hosted demo supports Google and GitHub sign-in. Email/password and recovery mail, private uploads and previews, and Vault are disabled. Hosted authenticated MCP with a real client, automated signed-in collaboration and restart checks, and the natural cold-start timing matrix remain open. The backup was checked for readability. A hosted recovery drill covering DB, private objects and the Vault key remains pending. The historical email incident remains qualified by the demo configuration, with older incident logs unverified.

**Next Codex session.**

1. Fetch GitHub `main`, confirm the working tree and compare the live Render commit and Netlify production deploy against this checkpoint before replacing any artifact. Use the documented public smoke checks from [setup](../docs/setup.md#hosted-stage-1-demo).
2. Wait for the user to request Stage 2. Review the open full-plan checklist, agree on email delivery, durable private storage, Vault key custody, costs and recovery criteria, and verify the data target before changing provider settings or schema. Keep `PROBU_PUBLIC_DEMO=1` on the live service until those gates pass and the user authorizes cutover.
3. Start future Stage 2 work on an isolated branch with disposable or synthetic data. The accepted baseline already contains dormant mail, R2 and Vault startup support. Review it before extending it. Keep credentials, keys and backups in protected operator storage.

## What we learned

The deployed commit, accepted local visual state and Render-connected database are separate facts to verify. A working build can still lack password delivery, durable attachments and the correct Vault key. Keep those checks in the launch record and promote this guidance to setup documentation after verification.

## Stage 2 and Cloudflare Pages release checklist

The user approved replacing Brevo with Resend and moving the frontend to
Cloudflare Pages Free. Keep Name.com as registrar, Render as the API and MCP
host, Neon as PostgreSQL, and R2 as private storage. Stage 2 runs first with
the canonical frontend still on Netlify. The user approved synthetic hosted
fixtures and their cleanup, and reserved approval of production DNS and
authoritative nameserver changes.

1. [x] Verify the current deployment and data target. GitHub `main` was
   `541d41b`, with application code matching Render's `8169dd1`. Netlify deploy
   `6b2899eea46b3982eb824bf1` was ready. Hosted Neon matched the committed
   migration ledger and had zero Vault key records, secret versions, nonce
   reservations and attachment object references. The public API was ready,
   both OAuth providers were enabled and anonymous MCP initialization returned
   HTTP 401. The Stage 1 baseline passed 82 API and 6 web tests on disposable
   PostgreSQL, plus lint, typecheck and split production build.
2. [x] Finish Resend and confirm delivery. The adapter uses Resend's HTTPS
   endpoint and a sending key. The Stage 2 candidate passed 85 API tests
   and 6 web tests, lint, typecheck and a split production build. The Resend
   key reports restricted access on `GET /domains`. The user approved the
   additive Name.com changes. Published the DKIM TXT, the `rsend` and
   `send` CNAMEs and the monitoring DMARC TXT at TTL 300. All four records
   resolved on Name.com's authoritative servers and independent recursive
   resolvers. Rollback record IDs are `296838711`, `296838712`, `296838714`
   and `296838715`. After dashboard verification, Resend accepted the live
   sender check from `no-reply@probu.dev`. Two synthetic users received
   verification email and verified via their links. The hosted API denied
   sign-in before verification. Password sessions, secure host-only cookies
   and logout passed afterward. The delivered reset link for synthetic
   account B completed a hosted password reset. Replaying the link returned
   HTTP 400. The old password and pre-reset session returned HTTP 401. The
   new password created a secure, host-only session, and logout revoked it.
   Keep link tracking disabled for the auth sender.
3. [x] Verify private media and Vault on the hosted API. The supplied R2
   credentials passed the adapter's bucket and list checks. Synthetic
   original and preview objects survived a fresh adapter, rejected anonymous
   reads and duplicate writes, and were deleted and checked for absence.
   Rechecked the hosted Vault state and prepared an independent production key
   outside Git. Decrypted the protected recovery copy and verified matching
   key identity. The encrypted pre-release Render environment snapshot and
   Neon backup also decrypted successfully, and `pg_restore --list` read the
   archive catalog. A hosted restore drill is still pending. Render now
   holds the persistent key and private R2 credentials. Render deploy
   `dep-dckaualbedkc73a3mbp0` runs `32dcd5c` with the demo flag removed.
   Hosted synthetic checks passed for Tasks, Chat, Canvas, Vault history and
   dotenv import/export, two-session Socket.IO and Hocuspocus, and MCP
   initialization, tool listing and revocation. Render replaced the running
   instance on restart. The same Chat, Document and Canvas images were still
   readable, Vault decrypted an existing version, and Hocuspocus restored
   both peer edits and the document image. Redeploy
   `dep-dckb1nt9el5s73c4c5m0` ran the same `32dcd5c` code and the stored
   media and prior Vault version remained readable. Application deletion
   checks denied reads of the deleted attachments. The synthetic project
   and agent principal were removed, and all six synthetic R2 originals
   and previews returned HTTP 404. The two synthetic human accounts are
   retained for browser verification. Missing and mismatched
   Vault keys both prevented startup against isolated PostgreSQL. Keep
   the previous deploy and protected configuration available for rollback.
4. [ ] Build the same frontend through GitHub integration on Cloudflare Pages
   Free. Use the root workspace build in [setup](../docs/setup.md#cloudflare-pages).
   After GitHub authorization, created the Git-connected `probu-app`
   project with production branch `main` and the Stage 2 preview branch.
   The assigned Pages hostname is `probu-app.pages.dev`. Git-triggered
   preview `d8d10ba4-599b-4988-8872-208dbd02808f` built `2d29b07` and
   passed HTTPS, SPA deep links, versioned assets, security headers and
   Chromium checks at 1440 px and 390 px without Netlify branding. The
   preview used the production API URL and the API withheld CORS access
   from the preview origin. The production Pages build from `main` is
   pending.
5. [ ] Prepare the Cloudflare zone and present the exact nameserver and DNS
   diff for approval. Name.com's current records use TTL 300 seconds: the
   apex A is `75.2.60.5`, `www` CNAME is `probu-vijay.netlify.app`, and
   `api` CNAME is `probu-vijay.onrender.com`. The four Resend additions
   described in step 2 are live. Public checks found no DS conflict or
   apex MX/TXT/CAA records. The existing nameservers are
   `ns1fkl.name.com`, `ns2dhj.name.com`, `ns3flt.name.com` and
   `ns4dfh.name.com`. Refresh the inventory before changing delegation.
   The user added the Free zone. Cloudflare assigned
   `fay.ns.cloudflare.com` and `odin.ns.cloudflare.com`. All seven current
   Name.com records match the inactive zone at TTL 300, including the
   DNS-only Render and Resend CNAMEs. Name.com is still authoritative. The
   user approved the reported two-step cutover, conditional on Stage 2
   completion and the Pages production build, and then paused all DNS and
   deployment changes. The redirect API initially returned HTTP 403.
   See the checkpoint for the permission update, cutover and rollback.
6. [ ] After DNS approval, cut over and verify the canonical site over HTTPS
   from independent resolvers. Exercise password and OAuth security, Teams
   workflows, private media, Vault, two-session Socket.IO and Hocuspocus,
   external MCP, and desktop and mobile layouts. Record commits, deploy IDs,
   costs and any remaining limitations.

### Release checkpoint

The user paused and later resumed the approved Cloudflare cutover. The
approved four Resend DNS additions and the inactive Cloudflare zone mirror
were completed before the pause. On resumption, both inventories matched
across all seven records. Cloudflare and Google resolvers showed the four
Name.com nameservers and no DS record. The live API and both Netlify
frontend URLs responded successfully. No subscription or billing change
was made.

| Area | State at pause |
| --- | --- |
| GitHub | `main` is `541d41bb8a3db8cbbc4e2fb731e21cea32af8628`. The pushed Stage 2 branch `feat/plan-24-stage-2` is `2d29b07936b66b80cc95a0606646e595b3d384be`. Resend and Pages headers were implemented in `d9244b9`. This checkpoint is a local documentation edit. |
| Canonical frontend | [probu.dev](https://probu.dev) still uses Netlify deploy `6b2899eea46b3982eb824bf1`. Real Chromium sign-in on desktop, a mobile reload with the same live session, secure API-host cookies, logout and protected-route denial passed. |
| Backend and MCP | [api.probu.dev](https://api.probu.dev/ready) is ready on Render Free deploy `dep-dckb1nt9el5s73c4c5m0`, Git SHA `32dcd5cb6e0e2a254fba4408692fc90cc46a4209`. Email, both OAuth providers, private R2 and Vault are enabled. Both OAuth initiations returned the correct provider and canonical API callback. Fresh full OAuth sign-ins after migration remain pending. [MCP](https://api.probu.dev/api/mcp) passed anonymous denial, SDK initialization, tool listing and synthetic credential revocation. |
| Pages | [Verified preview](https://d8d10ba4.probu-app.pages.dev/sign-in) is Git-built. `probu-app` tracks `main` for production and the Stage 2 branch for preview. The production artifact and custom domain are pending. |
| DNS and TLS | Name.com is authoritative. The inactive Free Cloudflare zone mirrors all seven live records at TTL 300. No parent DS record was observed. The production alias and Cloudflare certificates have not been activated. |
| Recovery | Pre-release Render configuration and Neon backup were encrypted and checked for readability. The new Vault key's recovery copy was decrypted and its identity matched. A full isolated restore of the hosted database and media remains pending. Recovery material is kept outside the repo in the private ProBu operator configuration. |

Resume in this order:

1. Password recovery for synthetic account B passed on December 21, 2026,
   during the pause. The saved link matched an active token for that account.
   The temporary link file was removed after use. The two synthetic
   accounts are available for final browser verification and can be
   removed after that check.
2. The token in `~/.config/probu/hosting.env` has Pages and scoped DNS
   access. The user granted **Zone → Dynamic URL Redirects → Edit** for
   `probu.dev`. The read-only API check reached the pending zone and
   returned HTTP 404 (Cloudflare code 10003) for the missing redirect
   ruleset. Write access was verified after resumption by creating the
   disabled exact-host `www` redirect and reading back its configuration.
3. After Stage 2 checks pass, publish the verified application to GitHub
   `main` and verify the resulting **production** Pages build and its
   temporary HTTPS hostname. Check the Git SHA, split API origin, SPA
   deep links, assets, security headers and desktop/mobile shell before
   touching delegation. Keep the Netlify deployment available.
4. Re-read all Name.com and Cloudflare records, confirm no DS conflict, and
   use the approved nameserver change to replace Name.com's four current
   servers with `fay.ns.cloudflare.com` and `odin.ns.cloudflare.com`.
   Preserve the Netlify apex and `www` records during this step. Wait until
   Cloudflare reports active and independent DNS resolvers confirm
   delegation, Render API routing and Resend records.
5. Attach `probu.dev` as the Pages custom domain. Set the apex to the
   Pages CNAME `probu-app.pages.dev` and verify certificate provisioning.
   Set `www` to a proxied CNAME to `probu.dev` and enable the exact-host
   redirect to `https://probu.dev`, preserving path and query. Keep the
   Render API CNAME DNS-only and preserve all four Resend records. Retest
   the actual production frontend on desktop and mobile, including
   completed Google and GitHub OAuth sign-ins, password auth and mail,
   sessions and CORS, authenticated attachments and Vault, realtime
   collaboration, Tasks, Chat, Documents, Canvas and external MCP.
6. Roll back on critical failure. Disable the Cloudflare `www` redirect
   and restore the DNS-only apex A `75.2.60.5` and `www` CNAME
   `probu-vijay.netlify.app` if the frontend cutover fails. For
   delegation failure restore the four Name.com nameservers listed
   above. Preserve API and Resend records and confirm public HTTPS after
   rollback. Once verification passes, update the plan, index, operations
   guide and roadmap with the production deploy IDs, commit, checked
   URLs, actual costs and remaining limitations.
