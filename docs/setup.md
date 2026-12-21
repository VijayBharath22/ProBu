# ProBu setup, operations and testing guide

ProBu (Project Buddy) is a project workspace for small developer teams and their
coding agents. The application includes human authentication, project
management and membership.
Development also includes a workspace preview with fixture projects and a design
system gallery. The Express API provides liveness and database readiness.

## Get started

Use Node.js 26 LTS and pnpm `12.29.0`, as specified in
[`.node-version`](../.node-version) and [`package.json`](../package.json).
Use the latest available Node 26 release for security fixes.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

- Open <http://127.0.0.1:5173>. ProBu checks your session and opens sign-in,
  invitation confirmation, onboarding or your last accessible project. Development fixtures are at <http://127.0.0.1:5173/dev/workspace>.
- Check the API with `curl -fsS http://127.0.0.1:3000/health`. It returns
  `{"status":"ok"}`.
- Check the frontend's development proxy with
  `curl -fsS http://127.0.0.1:5173/health`. It forwards to the API and returns
  the same response.
- Restart `pnpm dev` after editing the shared contracts so their output is rebuilt.

If Vite reports an existing dev process, open <http://127.0.0.1:5173> to reuse
it. If you need to restart the full stack, stop the existing dev process with
`Ctrl+C` in the terminal that started it, then run `pnpm dev` again.

The API works with the default port of `3000`. To override it, set `PORT` in the
shell or copy [`apps/api/.env.example`](../apps/api/.env.example) to `apps/api/.env` and
edit it. Shell values take precedence. Both development servers listen on
loopback. Local env files are ignored by Git.

## Hosted production site

[probu.dev](https://probu.dev) serves the ProBu web app on Cloudflare Pages
Free. The API and [MCP endpoint](https://api.probu.dev/api/mcp) run on Render
with Neon PostgreSQL. Email/password, Google and GitHub sign-in are enabled.
Resend delivers verification and reset email, attachments use private R2,
and Vault uses a persistent instance key. The sign-in page can render
while the API wakes.

Run these read-only public checks to confirm the frontend and API:

```sh
curl -fsS -o /dev/null https://probu.dev/sign-in
curl -fsS https://api.probu.dev/health
curl -fsS https://api.probu.dev/ready
curl -fsS https://api.probu.dev/api/auth-capabilities
```

Expect the frontend to return HTTP 200, the health and readiness endpoints to
return `{"status":"ok"}` and `{"status":"ready"}`, and the capability response
to report `email`, `google` and `github` as true.
See the [Plan 24 close-out](../prompts/24-split-deployment-and-authentication-reliability.md#production-release)
for the live deploy IDs, provider configuration and remaining verification.

## Hosted Stage 2 configuration

On Render, configure `AUTH_EMAIL_MODE=resend-api`, `AUTH_RESEND_API_KEY`
with a domain-scoped sending key, and `AUTH_EMAIL_FROM` with a verified
sender address. Publish the exact DNS records from Resend and keep click
tracking off for confirmation and recovery links. Verify delivery to an
operator-controlled inbox before enabling public registration.

Set `FILE_STORAGE_DRIVER=r2`, `FILE_R2_ENDPOINT`, `FILE_R2_BUCKET`,
`FILE_R2_ACCESS_KEY_ID` and `FILE_R2_SECRET_ACCESS_KEY`. Use bucket-scoped
Object Read & Write credentials and disable public bucket access. The API
performs membership and resource checks before serving attachment bytes.

Use a matching Vault key if the database already has key state. For a fresh
hosted Vault, provision one independent 32-byte key and keep a separate
protected recovery copy before using it. Render can persist the canonical
base64 encoding in the secret environment variable
`PROBU_VAULT_KEY_BASE64`. Keep only one key source configured. Restore the
same key together with the database and private object backups in an isolated
environment, and verify reveal before reopening Vault for writes.

Keep `PROBU_PUBLIC_DEMO=1` until the hosted prerequisites and rollback
configuration are ready. Full split mode requires both OAuth providers,
collaboration, email, R2, a matching schema and a valid Vault key.

### Cloudflare Pages

Connect the existing GitHub repository to a Cloudflare Pages Free project,
with `main` as the production branch and the repository root as the build
root. Use the v3 build image and configure these public build variables:

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `26.13.1` |
| `SKIP_DEPENDENCY_INSTALL` | `1` |
| `PROBU_BUILD_PROFILE` | `split` |
| `VITE_API_ORIGIN` | `https://api.probu.dev` |

Build with `npm exec --yes --package=pnpm@12.29.0 -- sh -c 'pnpm install --frozen-lockfile --prod=false && pnpm --filter @probu/web... build'`
and publish `apps/web/dist`. Pages supplies the SPA fallback when there is
no top-level `404.html`. Vite copies `apps/web/public/_headers` into the
artifact. Keep all provider credentials on the API or in operator storage.

Verify the HTTPS Pages URL, client-side routes, static assets, response
headers and absence of platform branding before cutover. The temporary Pages
origin is outside the production API's browser allowlist. Keep the API
allowlist and OAuth callbacks on the canonical origins.

Name.com is the registrar and Cloudflare is authoritative for `probu.dev`.
The proxied apex CNAME points to `probu-app.pages.dev`. The proxied `www`
CNAME points to `probu.dev`, and its exact-host redirect preserves paths
and query strings. Keep the Render API CNAME and mail records DNS-only.
The [Plan 24 close-out](../prompts/24-split-deployment-and-authentication-reliability.md#production-release)
records the live deployment and the exact DNS values for rollback.
During propagation, a resolver with the former Netlify address can still
serve the branded fallback. Compare fresh DNS answers and HTTPS response
headers before changing production records again.

## Database setup

1. Use the existing **ProBu-dev** project in Neon’s **AWS Singapore** region.
   Put its pooled connection string in `DATABASE_URL` in `apps/api/.env`.
   Use the existing file if it is already configured. Preview development also
   works with this variable unset.
2. To apply reviewed migrations or open Studio, set `DATABASE_URL_DIRECT` in
   the same file using the connection string with pooling turned off. For a
   local PostgreSQL instance, including Docker, both variables can use the same
   loopback connection string.
3. Run `pnpm dev` and check `curl -i http://127.0.0.1:3000/ready`.
   HTTP 200 means the API can query PostgreSQL. HTTP 503 means the database is
   unconfigured or temporarily unavailable. The first request can wake Neon.
   Retry after a few seconds if it times out. Frequent probes can keep Neon
   active. Use `/health` for process liveness.

Use the provider’s PostgreSQL URL and keep it in the ignored API environment
file or server environment. The API uses certificate and hostname verification
for remote connections, including provider URLs with `sslmode=require`.
Loopback PostgreSQL can use `sslmode=disable`. For a private CA, use a trusted
root certificate through Node’s `NODE_EXTRA_CA_CERTS` or the PostgreSQL URL’s
`sslrootcert` setting. Keep certificate verification enabled.

The API defaults to five pooled connections, a five second connection timeout,
a three second query timeout and 30 seconds of idle connection retention. Adjust
`DB_POOL_MAX`, `DB_CONNECT_TIMEOUT_MS`, `DB_QUERY_TIMEOUT_MS` and
`DB_IDLE_TIMEOUT_MS` in [the API environment file](../apps/api/.env.example).

Generate migrations offline with `pnpm db:generate`. Review and commit the SQL
and Drizzle metadata together. Confirm the direct target and apply reviewed
migrations with `pnpm db:migrate` from one terminal at a time. An empty migration
journal exits without a connection. Run `pnpm db:studio` for the local Studio
server, open the URL it prints and stop it with `Ctrl+C` when finished. Use
Studio only with a database you intend to inspect or edit.

## Human authentication

### Local setup

1. Configure PostgreSQL and run the reviewed migration as described above.
2. Set `BETTER_AUTH_URL=http://127.0.0.1:5173` in `apps/api/.env`. Generate a
   secret with `openssl rand -base64 32` and save the output as
   `BETTER_AUTH_SECRET` in the same ignored file. Keep the browser origin and
   environment value identical, including the port.
3. To enable email/password locally, install Mailpit and start it with
   `mailpit --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025`. Keep relay disabled
   and both ports private. Add `AUTH_EMAIL_MODE=mailpit` to the API environment,
   then restart `pnpm dev`. Use a disposable address ending in `example.test`
   and open the verification and reset messages in the local Mailpit inbox at
   <http://127.0.0.1:8025>. Stop the inbox when finished. No domain is needed.
4. Register, follow the verification link, and sign in. New and reset passwords
   accept 8–128 characters including spaces. Pasting and password managers are
   supported. Onboarding shows the account you signed in with and offers project
   creation and joining. Archive import is unavailable.

Sessions persist in PostgreSQL for 30 days, rolling forward on use after a day.
Sign-out revokes the current browser session. A password reset revokes all
sessions. A signed-out root visit opens sign-in. A signed-in root visit resumes an invitation, restores an accessible
project or opens onboarding.

### Optional Google and GitHub sign-in

Configure either provider independently. Use the same origin for the browser,
`BETTER_AUTH_URL` and provider callbacks. The local examples use
`http://127.0.0.1:5173`, which is a different origin from `http://localhost:5173`.
The development server redirects sign-in, sign-up and Account Settings pages
to the configured origin when you open them using the other local address.
Keep provider secrets in `apps/api/.env` or the server secret store.

| Provider | Developer setup                                                                                                                                                                                          | Server variables                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Google   | In Google Cloud, configure the consent screen and test users. Create a Web application OAuth client and register `http://127.0.0.1:5173/api/auth/callback/google` as an authorized redirect URI.         | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| GitHub   | In GitHub → Settings → Developer settings → OAuth Apps, create an OAuth App. Set its homepage to `http://127.0.0.1:5173` and authorization callback to `http://127.0.0.1:5173/api/auth/callback/github`. | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |

For the hosted demo, use `https://api.probu.dev/api/auth/callback/google`
and `https://api.probu.dev/api/auth/callback/github` in the provider consoles.
Use a separate GitHub OAuth App for the deployment. A provider becomes available
after both credentials are configured and the API is restarted. Initial OAuth
sign-in requires a verified provider email.

### Add a sign-in method to an existing account

1. Sign in with your existing method and open **Account settings** from onboarding.
2. Choose **Connect Google** or **Connect GitHub** and authorize ProBu with an
   account whose verified email matches your ProBu email. If your session is
   more than ten minutes old, sign in again and reopen settings. GitHub uses the
   email returned by its profile, or its primary address when the profile email
   is private.
3. If you signed up with a provider, choose **Set password** when email delivery
   is available. Open the confirmation email in the same signed-in browser
   before the recent sign-in window ends, then set an 8–128 character password.
   For local Mailpit testing, open a message for a disposable address in the
   Mailpit inbox.

All connected methods sign in to the same ProBu account. Linking requires an
explicit action in settings. The app currently offers no way to remove a method
or merge accounts.

Failed OAuth callbacks log the provider, an allowlisted error code, and the
HTTP status on the API server. The log omits emails, identifiers, credentials,
authorization codes, and cookie values. Cancelled consent is excluded.

### Deployment requirements

- Serve the web application and proxy `/api/` under one public HTTPS origin.
  Forward SPA page URLs to `index.html` and API URLs to Express. Set
  `NODE_ENV=production`, `BETTER_AUTH_URL` to the public origin, and keep all
  database, OAuth and authentication secrets on the server. When a trusted
  reverse proxy supplies the client address, set `AUTH_TRUSTED_PROXY` to its IP
  and configure that proxy to replace incoming forwarded address headers.
- Keep email/password disabled until a verified sender and transactional
  delivery are ready. The hosted split profile uses Resend. Other production
  installations can use `AUTH_EMAIL_MODE=smtp` with an authenticated
  `AUTH_SMTP_URL` accepting TLS and the verified sender in `AUTH_EMAIL_FROM`.
  Confirm real verification and recovery delivery before opening registration.
  Mailpit is a development inbox only.
- Keep cookies, auth request bodies, and sensitive URL queries out of API,
  reverse proxy, frontend hosting and analytics logs. Serve auth pages, API
  responses and callback URLs without shared cache storage or referrer capture.
  The current rate limiter is scoped to one API process.

### Authentication tests

Create an isolated loopback PostgreSQL database named `probu_plan10_test`.
Set `DATABASE_URL_DIRECT` to that database for the migration, then run
`pnpm test:auth` with `PROBU_AUTH_TEST_DATABASE_URL` set to the same disposable
database URL. The focused suite checks credentials, sessions, recovery,
authorization and throttling using captured email in memory.

## Live projects

Sign in to create a project or join from an invitation. Use the workspace
switcher to open another project or create and join more projects. ProBu
remembers the last accessible project for each account.

Open **Members** to create a shareable link, copy it and send it to your team.
The link works for seven days or until a member revokes it. Each teammate must
sign in and confirm the join. If you create an account from an invitation,
return to the original tab to sign in after verifying your email.

Any current member can edit shared project details in **Settings** and revoke
links in **Members**. To leave, use **Settings → Leave project**. The final
member can leave once another human joins. To rejoin after leaving, ask for a
fresh invitation.

For project integration tests, migrate an isolated loopback database named
`probu_plan12_test`. Run `pnpm test:projects` with
`PROBU_PROJECT_TEST_DATABASE_URL` pointing to that database.

## Task integration tests

Migrate an isolated loopback PostgreSQL database named `probu_plan13_test`.
Point `PROBU_TASK_TEST_DATABASE_URL` at that database and run `pnpm test:tasks`.

For Chat, migrate a disposable loopback PostgreSQL database named
`probu_plan14_test` with the same command. Set
`PROBU_CHAT_TEST_DATABASE_URL` to that database and run `pnpm test:chat`.
For the PostgreSQL-backed attachment tests, migrate a disposable loopback
database and set `PROBU_FILES_TEST_DATABASE_URL` before running
`pnpm test:files`. The suite creates its own private temporary directories.
Without the test database URL, only the storage and validation cases run.
The Chat suite covers message persistence, retries, read state, search,
deletion redaction, conversation isolation and DM departure/rejoin.
The Tasks suite exercises real sessions, board provisioning, task ordering and
versions, membership cleanup, attributed comments and soft deletion.

## Agent and MCP integration tests

Migrate a disposable loopback PostgreSQL database named `probu_plan19_test`.
Set `PROBU_AGENT_TEST_DATABASE_URL` to its local connection URL and run
`pnpm test:agents`. The suite exercises the two MCP protocol eras, scoped
credentials and revocation, task claims, retries and content access.

## Collaborative Documents

Apply the checked-in migrations to a disposable PostgreSQL database to exercise
Documents locally. The API serves Hocuspocus at `/api/collab` on the same origin
as Better Auth and Socket.IO. Local Vite proxies the WebSocket upgrade. The
production build serves the same path through Express. Run one API process per
database and private storage directory.

Documents require no AI configuration. For images and files, use the private
`FILE_STORAGE_ROOT` described below. For the development-only design preview,
run `pnpm --filter @probu/web dev` and open
`/dev/workspace/projects/hackstellar/documents`. The fixture preview works
without the API or a database.

The editor shows Saved after the database acknowledges the snapshot matching
the editor’s current Yjs state. The default debounce targets a save after
two quiet seconds and attempts a save within ten seconds during continuous
editing. A database failure can extend this window. An open browser tab keeps an
in-memory replica that can resync on reconnect. To back up the workspace, let
the API shut down and flush pending stores before taking a paired database dump
and private storage copy.

By default, the encoded snapshot cap is 4 MiB and an incremental update cap is
1 MiB. Full reconnect sync can use the larger snapshot allowance. Split large
documents into separate files if an editor reaches the cap. See the optional
`COLLAB_*` settings in [the API environment sample](../apps/api/.env.example).

For integration checks, migrate disposable loopback databases named
`probu_plan16_test` and `probu_collab_test`. Run `pnpm test:documents` with
`PROBU_DOCUMENT_TEST_DATABASE_URL` and `pnpm test:collab` with
`PROBU_COLLAB_TEST_DATABASE_URL`. Collaboration tests start their own
HTTP listener and use temporary private file storage.

## Attachment storage and restore

Create the local directory with `install -d -m 700 ~/.local/share/probu-files`.
Set `FILE_STORAGE_ROOT` in `apps/api/.env` to its absolute path. Keep the
directory user-owned and outside the repository and web root. Use one
attachment-enabled API process for the associated database and directory.
If Funnel and local development use the same Neon database, use the same
directory and run those API processes at different times.

To make a paired backup, stop the API and its cleanup worker before taking a
`pg_dump --format=custom` with the direct database connection and archiving the
private storage directory. Protect both artifacts together. Restore the
database with `pg_restore --exit-on-error` into an empty isolated database,
extract the files into a separate private directory, and point an isolated API
instance at both. Verify you can sign in and retrieve known original bytes and
a preview before relying on the backup.

## Encrypted Project Vault

Vault uses application-level AES-256-GCM encryption. It is available only to current human project members. The server decrypts values during authorized reveal and export. This is not end-to-end encryption. A compromised server or authorized browser can disclose plaintext.

Provision an independent application key before enabling Vault. For a new local instance, these commands create the key outside the repository, with a private directory and a file opened exclusively at mode `0600`. A second run leaves the existing key in place.

```sh
vault_dir="${XDG_CONFIG_HOME:-$HOME/.config}/probu/vault-development"
install -d -m 700 "$vault_dir"
node --input-type=module - "$vault_dir/instance.key" <<'JS'
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
try { writeFileSync(process.argv[2], randomBytes(32), { flag: "wx", mode: 0o600 }); }
catch (error) { if (error.code !== "EEXIST") throw error; }
JS
```

Set `PROBU_VAULT_KEY_FILE` in the API environment to the absolute path. Supply the same file to all processes for the same instance and use a different key for independent instances. Apply the reviewed migrations before using Vault. Missing or mismatched keys leave the encrypted store unavailable. Restore the matching key from a separately protected backup. If all copies of it are lost, the stored values are unrecoverable. Keep the database/WAL backups protected, and perform restore drills on an isolated instance before relying on them. For disaster recovery, stop the original writer and account for nonce reservations in the discarded timeline before reopening the restored Vault for writes.

Plaintext download of one environment requires authentication in the last 15 minutes. Password confirmation applies to that download. Google and GitHub reauthentication use the linked account and can reuse the provider’s SSO session. Names-only download and individual reveal use an ordinary valid session. Downloaded plaintext can land in operating-system caches, backups or directories accessible to other programs. Keep it out of Git and use a dotenv parser when reading it. The Vault parser supports comments, quotes, empty values and quoted multiline values without running shell code. It rejects values that the supported dotenv syntax cannot round-trip losslessly.

Live deletion immediately removes the variable or environment and its encrypted history from the application. Retained database backups and WAL may still contain ciphertext. Vault data stays out of AI, MCP, general search and project archives.

## Authentication previews

In development, open [/dev/auth/sign-in](http://127.0.0.1:5173/dev/auth/sign-in).
The same prefix supports `sign-up`, `forgot-password`, `set-new-password` and
`onboarding`. Use fictional values only. Append `?state=busy` or `?state=error`
to form URLs, `?state=mismatch` to sign-in, `?state=sent` to forgot-password
or `?state=expired` to set-new-password. No account, email or project action runs.

## Design system

Open the [development gallery](http://127.0.0.1:5173/dev/design-system)
after starting Vite with `pnpm dev` or `pnpm --filter @probu/web dev`. It shows
the light theme, reusable components and interactive examples backed by local
fixtures. The production build excludes the gallery module and its fixtures.

Tokens live in [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css).
The shared UI source is under [`apps/web/src/components/ui/`](../apps/web/src/components/ui/).
The components and ink code adapt the MIT-licensed
[Looseleaf source at `4bdb647`](https://github.com/kevintngo/looseleaf/tree/4bdb647940e2fefb3cebb394f3bad25c766a27d2).
See the [Looseleaf notice](../apps/web/LOOSELEAF-LICENSE.txt) and the
[bundled font licenses](../apps/web/public/licenses/). The
[Canvas third-party notices](../apps/web/public/licenses/canvas-notices.txt)
cover the Canvas dependencies, font and icon artwork.

## Commands

| Command                          | Purpose                                                        |
| -------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                       | Start the web and API development servers                      |
| `pnpm lint`                      | Lint source and configuration                                  |
| `pnpm format`                    | Format source and root project files                           |
| `pnpm format:check`              | Check formatting                                               |
| `pnpm typecheck`                 | Check all three TypeScript workspaces                          |
| `pnpm build`                     | Build web, API and contracts                                   |
| `pnpm test:auth`                 | Run focused auth tests on isolated PostgreSQL                  |
| `pnpm test:projects`             | Run focused project authorization tests on isolated PostgreSQL |
| `pnpm test:tasks`                | Run focused task integration tests on isolated PostgreSQL      |
| `pnpm test:chat`                 | Run focused Chat integration tests on isolated PostgreSQL      |
| `pnpm test:documents`            | Check Documents metadata and search on isolated PostgreSQL     |
| `pnpm test:collab`               | Check collaborative editing and file access over WebSocket     |
| `pnpm test:files`                | Run focused file storage and attachment tests                  |
| `pnpm db:generate`               | Generate PostgreSQL migrations offline                         |
| `pnpm db:migrate`                | Apply reviewed migrations explicitly                           |
| `pnpm db:studio`                 | Start Drizzle Studio on loopback                               |
| `pnpm --filter @probu/api start` | Run the compiled API after building                            |

Build output lives in each workspace’s `dist/` directory.

## Repository

- [`apps/web`](../apps/web) contains the React app.
- [`apps/api`](../apps/api) contains the Express API.
- [`packages/contracts`](../packages/contracts) contains shared Zod schemas and types.

See the [product requirements](product/requirements.md),
[technology specification](architecture/tech-stack.md),
[database model](architecture/data-model.md),
[roadmap](product/roadmap.md), and [implementation plans](../prompts/README.md).

## Remote testing on Omarchy

The proposed tester URL for this laptop is
`https://omarchy.tailede38a.ts.net`. Friends open it in a browser and sign in
with Google. Project invitations still control project membership. Keep the
laptop awake, connected, and running Tailscale during the session.

### One-time account configuration

1. In the [Tailscale DNS console](https://login.tailscale.com/admin/dns), leave
   **MagicDNS** on. Under **HTTPS Certificates**, choose **Enable HTTPS** and
   acknowledge certificate transparency. The device and tailnet hostname can
   appear in the public certificate log even after Funnel is stopped.
2. In [Tailscale Access controls](https://login.tailscale.com/admin/acls), add a
   **Node attributes** rule for **Funnel**. In the JSON editor, append an entry
   to the existing `nodeAttrs` array with
   `"target": ["YOUR_TAILSCALE_SIGN_IN_EMAIL"]` and `"attr": ["funnel"]`.
   Create the array if it is absent. Replace the placeholder with the account
   that owns this laptop in **Machines**. Save while preserving the other
   rules. This grants that account's devices the ability to start Funnel.
   The public binding is created only by the start command.
3. In [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients),
   select the project and the existing **Web application** client that matches
   `GOOGLE_CLIENT_ID` in `apps/api/.env`. Under **Authorized redirect URIs**,
   add `https://omarchy.tailede38a.ts.net/api/auth/callback/google`, keep the
   existing localhost URI, and click **Save**. The app uses server-side OAuth.
4. In [Google Auth Platform → Audience](https://console.cloud.google.com/auth/audience),
   check that friends can use the app. For an **External** app in **Testing**,
   use **Test users → Add users** to enter the Google sign-in emails for your
   testers if required by the consent configuration. Leave the existing
   publishing status and scopes in place. If the existing project is
   **Internal** or **Personal** and friends are ineligible, or Google rejects
   the Funnel hostname, record the console error before changing the OAuth
   client or audience.

Set `PROBU_REMOTE_ORIGIN=https://omarchy.tailede38a.ts.net` in the ignored
root `.env.remote` file. Keep the existing Neon ProBu-dev URLs, Better Auth
secret and Google credentials in `apps/api/.env`. The remote process selects
Google only and uses the approved HTTPS origin. Mailpit and other local
authentication settings stay in the normal development environment.

### Start, stop, and verify

| Command              | Behavior                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm remote:start`  | Check Tailscale and Neon configuration. Build the app, start the dedicated Express listener on `127.0.0.1:43114`, wait for database readiness, then create the public Funnel. Run from a terminal with `sudo` access for the transient system units. |
| `pnpm remote:status` | Show the recorded URL and the current app and Funnel states.                                                                                                                                                                                         |
| `pnpm remote:stop`   | Stop the owned Funnel, verify its mapping is gone, then stop the owned Express instance.                                                                                                                                                             |

Express runs as the desktop user. The transient Funnel unit runs the Tailscale
CLI in foreground mode and is tied to the app unit. Both units are explicitly
started and disappear on shutdown. The commands check for a conflicting
Tailscale HTTPS port 443 binding before publishing. They leave the Tailscale
daemon, other bindings and local Vite/API processes alone.

Open the public URL from a phone on mobile data or a browser outside the
tailnet. Sign in with Google, issue a new invitation from the public project
workspace, and have a second account accept it. Refresh after saving a task.
Open Chat in both sessions and confirm delivery when a message is sent.
In browser DevTools under **Network → WS**, verify the Socket.IO connection
upgrades on `/api/realtime` to HTTP `101`. After stopping, verify that
`pnpm remote:status` reports stopped and the public URL no longer serves
ProBu. Keep the test activity in a dedicated ProBu project.

See [Tailscale Funnel requirements](https://tailscale.com/docs/features/tailscale-funnel),
[Google OAuth client configuration](https://support.google.com/cloud/answer/15549257),
and [Google audience settings](https://support.google.com/cloud/answer/15549945).

### Overview test

Create a disposable loopback database named `probu_overview_test`, apply the migrations, set `PROBU_OVERVIEW_TEST_DATABASE_URL` to it and run `pnpm test:overview`.

### Enable background Chat alerts

1. Open [ProBu](https://probu.dev) on each device you want to receive alerts on. On iPhone or iPad with iOS or iPadOS 16.4 or later, use Safari to add ProBu to your Home Screen, then open it from that icon. On Android, start with Chrome. On a laptop, start with a Chrome or Edge profile that supports Web Push.
2. In **Account Settings → Notifications**, turn on **Native notifications**, choose the messages you want under **Notify me about**, and select **Enable this device**. Allow notifications when prompted and confirm that the page says **This device is enrolled**. Check both browser and system notification permissions if a banner fails to appear.
3. To check delivery, enroll a phone and laptop with the same account. Lock the phone, close the ProBu tab on the laptop while leaving the browser running, and have a second account send a message covered by the recipient's settings. Check for one alert per device and open an alert to verify the Chat link. Repeat with the browser fully quit to learn what that platform supports.

For sender names and message text, turn on **Native previews for shared channels** or **Direct message previews on this device** under Notifications. Direct message previews start off on each device. Turning them on can expose the sender and message on that device’s lock screen. Human-only channels keep generic alerts. Messages with previews enabled replace the existing alert for the same conversation. Where the operating system and browser support Reply, you can type in the notification or open the quoted composer in Chat.

ProBu can retry for up to 24 hours from the message timestamp. A device can receive alerts after it reconnects if the push provider still has them and the message is still eligible. Unread messages remain in Chat. See [Plan 26](../prompts/26-background-chat-notification-reliability.md) for verified platform behavior and the remaining device checks.

### Local notification verification

The local Plan 25 Chat gesture check is `PROBU_CHROMIUM_PATH=/usr/bin/chromium pnpm test:chat:ux` when using a system Chromium. Omit the executable override when Playwright browsers are installed. Tests reuse a local Vite server on port 5173 if one exists.

Native delivery defaults off. The proposed runtime configuration uses `PROBU_PUSH_ENABLED=1`, `PROBU_VAPID_SUBJECT` (a monitored mailto contact), `PROBU_VAPID_PUBLIC_KEY`, `PROBU_VAPID_PRIVATE_KEY` and `PROBU_VAPID_KEY_ID`. Keep the private key in operator secret storage and use separate key pairs for each environment. Only the public key reaches the browser. Never place key pairs in Vite environment variables, source files or test snapshots.

Before enabling dispatch on a new hosted target, verify queue processing, revocation, browser behavior, migration compatibility and worker rollback. Record any deferred device checks. A restored instance starts with native delivery disabled until historical queue and subscription state have been reviewed.

For a signed-in review against fictional data, create and migrate the guarded loopback database `probu_plan25_test` (for example on port 55425), build the workspace, then run:

```sh
PROBU_NOTIFICATION_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55425/probu_plan25_test pnpm review:notifications
```

The review command never loads `.env`, rejects non-loopback databases, creates two fictional accounts and two projects, and prints their local sign-in details. It serves the built app at `http://localhost:43125`, with real authentication, PostgreSQL and Socket.IO. Its VAPID keys and authentication secret are ephemeral and never printed. Restarting requires enabling the device again. `/tmp/probu-plan25-review.json` contains the fictional fixture sessions for browser tests with file mode 0600; shutdown removes this file. Do not reuse these accounts or keys outside the disposable local database. The test harness is not a production startup command.

While it runs, execute `PROBU_CHROMIUM_PATH=/usr/bin/chromium pnpm test:notifications:browser`. The three viewport projects cover desktop, mobile touch, and dark/reduced-motion presentation. `pnpm test:notifications` uses `PROBU_NOTIFICATION_TEST_DATABASE_URL` for the guarded database tests and always runs transport and worker contract tests. A skipped database suite is not a verification pass.

Native Android verification needs a secure context. USB port forwarding from Android Chrome's desktop inspection tools to laptop `localhost:43125` can preserve the localhost origin without DNS or hosting changes. Alternatively the review command accepts `PROBU_NOTIFICATION_REVIEW_ORIGIN=https://<local-interface>:5173` (or port 43125), `PROBU_NOTIFICATION_REVIEW_TLS_KEY` and `PROBU_NOTIFICATION_REVIEW_TLS_CERT`, using a certificate trusted by the device and valid for that local interface. Do not bypass certificate validation or expose the database. A phone opening an ordinary LAN HTTP address cannot test native push. Port 5173 must be free before using it for HTTPS. No certificate trust or device setup is automated.

The initial desktop Chromium review returned `AbortError: Registration failed - permission denied` during PushManager enrollment, despite the test permission grant. See [Plan 26](../prompts/26-background-chat-notification-reliability.md) for the release candidate's device matrix, measured results and acceptance steps. Transport stubs and a registered worker do not establish real provider or OS delivery.

### Plan 25 deployment and rollback gate

For an approved rollout:

1. Back up and inspect the intended Neon database and migration history. Apply the additive migrations before starting the new API. Keep native dispatch disabled initially. Never edit or remove applied migrations.
2. Start the new Render API against the migrated schema, then deploy the frontend/worker on the existing Cloudflare Pages target. Check same-site credentialed worker requests, CORS/Origin enforcement, MIME, no-store headers and build asset paths. No DNS change or new service is needed. Enable native delivery only with separately generated production VAPID secrets then enroll each device explicitly.
3. Keep an API listener available for best-effort dispatch. A sleeping or stopped Render process cannot drain PostgreSQL. Startup recovers eligible jobs within the 24-hour delivery window. Network failures, rate limits and provider server errors have bounded retries. Provider 404/410 removes the expired installation. Provider authentication failures use bounded retries and emit a rate-limited diagnostic.
4. To roll back Stage B, disable native dispatch and restore the Stage A frontend while retaining the new compatible API and additive schema. Existing old-client read endpoints remain available. The old API's strict migration-history guard rejects a newer database at startup, even though its Chat services pass against the additive schema. Do not weaken that guard or pretend an unmodified old API is a safe restart target. A backend rollback needs an explicitly prepared compatible release.
5. The worker intercepts no fetch requests and caches no application or API responses. Keep its root URL served with JavaScript MIME and no-store headers during retirement. Existing pending workers can be unregistered by the operator; retiring a worker alone does not delete server subscriptions. Disable native delivery and remove installations as well. Already delivered OS notices cannot be reliably recalled remotely.

The room/thread read cursors preserve unseen replies for new clients. Older retained clients still use the conversation-wide endpoint and may clear them; retire or refresh old tabs before claiming complete thread consistency. Previously cleared history cannot be recovered. Device/session revocation immediately prevents future authorized display and click resolution; enabling a device after logout or VAPID rotation is an explicit user action. Installed-app badge support and closed-app freshness vary by platform; foreground reconciliation and successful native delivery refresh supported badges. Offline application content is intentionally not cached.
