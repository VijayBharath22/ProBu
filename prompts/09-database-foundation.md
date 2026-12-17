# 09 · PostgreSQL database foundation

Status: done

**Request:**

> Establish the ProBu database foundation as Plan 09.
>
> Read AGENTS.md, docs/architecture/tech-stack.md, docs/product/requirements.md, docs/product/roadmap.md, completed implementation plans and existing backend source code.
>
> Part 1, including the visual foundation and Chat refinement, is complete. Remaining mobile and visual refinements are intentionally deferred.
>
> We are now beginning Part 2: real application functionality.
>
> - Use Neon PostgreSQL as our primary development database.
> - Existing Neon project: ProBu-dev.
> - Region: AWS Singapore.
> - Use standard PostgreSQL connections rather than unnecessary provider-specific SDKs.
> - Neon-managed authentication and additional services remain disabled.
> - Future production database hosting is not finalized.
> - Azure for Students has been activated with $100 in credits, but we are reserving those benefits for later deployment.
> - Maintain compatibility with ordinary PostgreSQL, including future Azure, Heroku and self-hosted deployments.
> - Docker PostgreSQL remains an optional local development and testing alternative.
> - PostgreSQL.
> - Drizzle ORM.
> - Drizzle Kit.
> - pg (node-postgres).
> - Zod v4.
>
> Verify compatible stable dependency versions using current official documentation.
> Set up:
>
> - Centralized backend environment validation.
> - Safe .env.example with documented variables.
> - PostgreSQL connection pooling.
> - Drizzle database client.
> - Organized database schema and migration directories.
> - Drizzle Kit configuration.
> - Pooled runtime connections and direct migration connections where appropriate.
> - Database connectivity checks.
> - Separate liveness and database readiness checks.
> - Appropriate connection timeouts and safe error handling.
> - Graceful shutdown of database connections.
> - pnpm commands for generating and applying migrations and opening Drizzle Studio.
> - Concise database setup documentation.
>
> Account for Neon scale-to-zero behavior and temporary connection failures.
>
> Use the local environment configuration without printing database credentials. If additional credentials or connection strings are necessary, tell me which environment variables I need to configure.
>
> Ensure database credentials cannot accidentally enter Git, frontend bundles, logs, API responses or implementation reports.
>
> Keep the implementation straightforward and suitable for a small application used by friends and college project teams.
> Do not implement:
>
> - Better Auth.
> - OAuth.
> - User or session tables.
> - Project or membership tables.
> - Tasks or chat persistence.
> - Socket.IO.
> - MCP.
> - AI or RAG.
> - Vector indexing.
> - Background jobs.
> - Object storage.
> - Additional infrastructure services.
>
> Do not create unnecessary demonstration tables just to verify database connectivity.
>
> Preserve all existing frontend previews and the current development workflow.
> Prepare a concise implementation plan using our existing template and stop for my approval.
>
> After approval and implementation, verify actual Neon connectivity, environment validation, readiness behavior, migration tooling, connection shutdown and credential exclusion.
>
> Do not modify or delete existing cloud data without explicit approval.
>
> Run the existing lint, formatting, typecheck and build checks.
>
> Update the implementation plan, plans index, relevant architecture documentation and living roadmap.
>
> Report using our established reporting format.
>
> Avoid unnecessary abstractions and additional testing infrastructure.

## Goal and scope

Part 2 starts with a PostgreSQL connection and migration workflow. Developers can check whether the API is alive, whether it can query PostgreSQL and whether migration tooling is ready for the first real schema. Part 1 and Chat refinement are complete. Remaining mobile and visual refinements are deferred. The exclusions in the request apply to every step.

## Context and decisions

- [Agent instructions](../AGENTS.md), [requirements](../docs/product/requirements.md), [stack](../docs/architecture/tech-stack.md), [roadmap](../docs/product/roadmap.md) and [Plans 01–08](README.md) govern the work. Plan 01 established API startup, the health contract and the Vite development proxy. Plans 02–08 established the preview surfaces. Plan 08 recorded the existing root formatting failures.
- The API currently has one Express entry point that validates `PORT` inline using Zod and serves `/health`. The workspace pins Node 26 and pnpm 12.29.0. The API env file has a `DATABASE_URL` entry. Planning checked key names only. Connection type and reachability remain to be verified.
- Proposed stable pins are `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11`, `pg@8.23.1` and `@types/pg@8.23.1`. Retain `zod@4.6.7`. Drizzle 0.45.4 declares `pg >=8`, and pg added Node 26 support in 8.21. Verify the exact install, types and CLI behavior under the existing pnpm policy after approval. [Drizzle releases](https://github.com/drizzle-team/drizzle-orm/releases) · [Drizzle peer requirements](https://raw.githubusercontent.com/drizzle-team/drizzle-orm/0.45.4/drizzle-orm/package.json) · [pg release history](https://github.com/brianc/node-postgres/blob/master/CHANGELOG.md) · [pg published version](https://www.npmjs.com/package/pg?activeTab=versions) · [pg types](https://www.npmjs.com/package/%40types/pg?activeTab=versions) · [Zod published version](https://www.npmjs.com/package/zod?activeTab=versions)

## Design

- **Configuration.** Add a server only Zod v4 environment module shared by API startup and the database tooling that needs credentials. Keep native Node env loading, shell precedence and `PORT=3000` as the default. `DATABASE_URL` is the runtime URL, pooled for Neon. Its absence permits the current preview workflow and yields database unavailability. A supplied malformed value fails startup with a fixed message naming the variable. Validate PostgreSQL URL scheme, host and database and reject invalid URL encoding and insecure cloud TLS options. `DATABASE_URL_DIRECT` is required by migrate and Studio only. For ordinary PostgreSQL without a provider pooler, both variables can use the same direct URL. Require certificate and hostname verification on Neon and document the provider compatible TLS settings and the local Docker exception. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [node-postgres TLS](https://node-postgres.com/features/ssl) · [Zod API](https://zod.dev/api)
- **Database client.** Use one lazy `pg.Pool` per API process and pass it to `drizzle-orm/node-postgres`. Start with five connections maximum, a five second connection/acquisition timeout, a three second readiness query timeout and 30 seconds idle eviction. Verify these proposed defaults during the smoke checks. Handle idle client errors with fixed diagnostic messages. [Drizzle PostgreSQL adapter](https://orm.drizzle.team/docs/get-started/postgresql-existing) · [Pool API](https://node-postgres.com/apis/pool) · [Client API](https://node-postgres.com/apis/client)
- **Health and recovery.** Preserve `GET /health` with HTTP 200 and `{"status":"ok"}`, including through the existing Vite proxy. Add API `GET /ready` with a read only `SELECT 1` through the runtime pool. Return 200 and `{"status":"ready"}` on success, or 503 and `{"status":"unavailable"}` when unconfigured, unreachable, timed out or shutting down. Send `Cache-Control: no-store` on readiness. Share a single in-flight probe to avoid a connection burst. Each later probe can recover after Neon wakes or a temporary failure clears. There is no startup database dependency, polling loop or automatic migration retry. Document that frequent external readiness probes can wake Neon or keep it active. [Neon scale to zero](https://neon.com/docs/introduction/scale-to-zero)
- **Shutdown.** On `SIGINT` or `SIGTERM`, mark the API unready, stop accepting HTTP work, drain requests, then await `pool.end()`. Guard repeated signals and use a bounded shutdown deadline with a sanitized failure message and nonzero exit on a forced exit.
- **Schema and tooling.** Put the schema entry under `apps/api/src/db/schema/` and track the migration directory under `apps/api/drizzle/`. Provide `pnpm db:generate`, `pnpm db:migrate` and `pnpm db:studio` from the root. Keep generation offline and credential free. Require the direct URL for migration and local Studio, and guard against a known Neon pooled endpoint being used as the direct target. Review generated SQL before applying it and run migrations explicitly, one operator at a time. If there are no migrations, exit with an informative message before connecting. Drizzle can write its own metadata even with no application rows. Exercise actual migration and Studio behavior on disposable local PostgreSQL. Studio binds only to loopback. [Kit configuration](https://orm.drizzle.team/docs/drizzle-config-file) · [Migrate](https://orm.drizzle.team/docs/drizzle-kit-migrate) · [Migration metadata implementation](https://github.com/drizzle-team/drizzle-orm/blob/0.45.4/drizzle-orm/src/pg-core/dialect.ts) · [Studio](https://orm.drizzle.team/docs/drizzle-kit-studio)
- **Credential boundaries.** Store live URLs only in the ignored API environment file or server environment. Use blank or commented placeholders in `.env.example`. Preserve the Vite config's existing port-only use of the API file. Keep URLs out of argv, client config, shared contracts, generated files and all diagnostics. Sanitize application and tooling failure output at the boundary, including malformed values, connection failures and idle pool errors. Emit fixed error summaries. Never print raw Zod issues or pg/Drizzle errors that may include connection details.

## Dependencies and cost

Add ORM and pg to API runtime dependencies and Kit and pg types to API development dependencies. Keep one root lockfile. Use the existing Neon ProBu-dev project in AWS Singapore for read only verification. Neon Auth and additional services stay disabled. Docker PostgreSQL is optional. Plan 09 entails no deployment or new paid resources. Azure for Students is active with $100 in credits reserved for later deployment. Production database hosting remains open.

## Implementation steps

- [x] 1. Record approval in the plan and index. Confirm exact dependency and CLI compatibility, capture the formatting baseline and update API and root manifests and the root lockfile.
- [x] 2. Add environment validation, update `apps/api/.env.example`, wire the pool and Drizzle client, and update `apps/api/src/index.ts` with readiness and graceful shutdown. Check unconfigured, malformed, unavailable and healthy paths.
- [x] 3. Add schema and migration directories, Kit configuration and root database commands. Check offline generation, empty migration handling, direct URL validation, isolated migration apply and Studio startup.
- [x] 4. Document setup in README and the architecture specification. Update the living roadmap to record Part 1 completion, deferred refinements, Plan 09 and the distinct follow-up authentication milestone. Record Neon development and Azure credit decisions.
- [x] 5. Run acceptance checks, clean up temporary processes and fixtures, record actual results and limitations, and update this checklist and the plans index.

## Acceptance and verification

- Start the API with no database URL, a malformed URL, a valid but unreachable URL and the saved Neon URL. Confirm preview startup without a URL, a sanitized startup failure for malformed values, and 200 liveness with 503 readiness during temporary failure. Verify successful Neon readiness with `SELECT 1` only. Try a first probe after natural Neon idleness if observable and verify recovery from a temporary outage on the same process using a disposable local target.
- Verify native env precedence and existing port validation, the development `/health` proxy, a compiled API run and smoke checks of existing frontend previews. Send both shutdown signals in separate runs and confirm clean exits and freed ports, including a run with an active database pool. Stop any temporary Studio and app processes.
- Run generation without credentials, confirm the empty baseline produces no application migration, and verify safe missing/invalid direct URL handling. In a temporary copy, use a harmless SQL-only migration against disposable PostgreSQL to verify apply, metadata and a repeat run. Confirm local Studio starts and connects there. Keep temporary SQL and its metadata out of Git.
- Use a synthetic credential marker and inspect captured logs, readiness responses and web build artifacts for leaks. Verify Git ignores local env files, only the safe example is tracked and the staged or working diff has no credentials. Report counts or pass/fail without printing matching content.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`, changed-file formatting and `git diff --check`. Compare any root formatting failures against the pre-change baseline.

## Risks and open questions

The saved `DATABASE_URL` must be the Neon pooled URL for the runtime check. Configure `DATABASE_URL_DIRECT` in `apps/api/.env` when you need to migrate or use Studio against Neon. Neither a direct connection nor a cloud write is needed for the planned Neon smoke check. Azure, Heroku and self-hosted production compatibility is a design constraint. Live testing of those hosts is outside this plan.

## Result (close-out)

Approved on 2026-12-17. Implemented the API environment, PostgreSQL pool and
Drizzle client, liveness and readiness routes, shutdown, migration and Studio
commands, empty schema and migration journal, and setup documentation. The API
uses adjustable pool defaults. Migration apply uses Drizzle’s node-postgres
migrator so the command can share direct URL validation and sanitized errors.
Drizzle Kit generates the SQL and runs Studio. The existing pnpm build approval
list gained the two pinned esbuild versions required by Drizzle Kit.

- **Pass** — frozen lockfile install, `pnpm lint`, `pnpm typecheck`, `pnpm build`, changed application file formatting and `git diff --check`.
- **Pass** — the saved Neon pooled connection reached readiness and ran `SELECT 1`. The driver reported encrypted, certificate-authorized TLS. No Neon writes were performed.
- **Pass** — configuration, absent database, malformed URLs, insecure TLS, unreachable database, bounded concurrent probes, query timeout, database restart and recovery. Disposable PostgreSQL 18.7 rejected an untrusted certificate and a trusted certificate with a mismatched hostname. It accepted the trusted matching certificate.
- **Pass** — compiled API readiness on Neon, absent configuration, malformed URL redaction and occupied port handling. SIGINT and SIGTERM with an active pool exited cleanly. Temporary ports were released. Existing development servers were left running.
- **Pass** — offline Kit generation, empty migration exit, direct URL validation, disposable SQL-only migration apply and replay, one migration metadata row, zero application tables and a read query through loopback Studio. Studio and PostgreSQL were stopped.
- **Pass** — existing Vite liveness proxy and Chromium checks for the gallery, Overview, Tasks, Chat and five auth/onboarding routes. The web production build passed separately. Credential checks found no live password, connection string or synthetic marker in Git changes or browser assets. Synthetic credentials were absent from captured errors and HTTP responses.
- **Fail** — root formatting reports the same 88 pre-existing files as the baseline.
- **Approved compiler adjustment** — `skipLibCheck` is set in the API configuration for published declaration errors in stable Drizzle. Strict API source and tooling checks passed. Web and contracts use their prior compiler settings. [Drizzle issue #5187](https://github.com/drizzle-team/drizzle-orm/issues/5187)
- **Limitations** — Neon suspension itself was not independently observed. Recovery was verified by restarting disposable PostgreSQL. Azure and other hosting targets were not exercised. No paid resources were provisioned. Implementation criteria are verified. User acceptance is pending.

The saved runtime URL works. Set `DATABASE_URL_DIRECT` in `apps/api/.env` only
when you want to migrate or open Studio against Neon. Obtain the direct connection
string from the same endpoint and database with pooling disabled.

## What we learned

The empty Kit journal provides a baseline before domain schema work. The migrator command exits before opening a connection when there are no migration entries. This avoids creating tool metadata in a database selected only for connectivity checks.
