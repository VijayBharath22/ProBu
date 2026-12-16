# 01 · Initialize the ProBu workspace

Status: done

**Request**

> We are starting development of ProBu from scratch.
>
> The repository currently contains our approved product requirements, technology specification, living roadmap, design references and agent instructions.
>
> Read AGENTS.md and the relevant documentation first. Understand the product, architectural decisions and development workflow.
>
> I want to initialize the minimal working application foundation using our approved stack:
>
> - Native pnpm workspaces.
> - React + Vite + TypeScript frontend in apps/web.
> - Express 5 + TypeScript backend in apps/api.
> - Shared contracts workspace in packages/contracts.
> - Strict TypeScript configuration.
> - ESLint and Prettier.
> - Basic development, lint, formatting, typecheck and build commands.
> - A minimal frontend placeholder and backend health endpoint.
> - Appropriate Git ignore rules, environment configuration and root README.
>
> Inspect my installed Node.js and pnpm versions and verify compatibility before choosing dependency versions.
>
> Keep the setup minimal, clean and maintainable. Do not introduce unnecessary abstractions, dependencies or empty directories.
>
> Do not implement the design system, application pages, authentication, database, MCP, AI, testing infrastructure, Docker or CI/CD yet.
>
> Preserve all existing documentation and design references.
>
> First explain the proposed repository structure, dependencies, commands and implementation approach. Create a concise initialization plan using our planning template and stop for my approval before implementing.
>
> Ask me only if there is a genuinely important unresolved decision.

## Goal and scope

A contributor can install dependencies at the repository root, start both apps locally and verify the workspace with the root scripts. This covers “Minimal working repository” under the roadmap’s visual foundation. The design system, application pages, auth, database, MCP, AI, testing infrastructure, Docker and CI/CD are outside this plan.

## Context and decisions

- Follow the requirements for an MCP-first workspace whose core works without an AI provider. The approved stack defines independent web and API apps and a shared Zod contracts package. Existing design boards inform later UI work. [Agent instructions](../AGENTS.md) · [Requirements](../docs/product/requirements.md) · [Technology specification](../docs/architecture/tech-stack.md) · [Roadmap](../docs/product/roadmap.md) · [Design references](../docs/design/)
- The local shell reports Node `26.13.1` (Lithium LTS) and pnpm `12.29.0`. Propose pinning Node `26.15.0` in `.node-version` and the root engine declaration because it includes the December security fixes. Keep pnpm `12.29.0` in `packageManager` and commit one root lockfile with the scaffold. pnpm 12 runs as a native executable and its npm installer supports Node 18 and up. [Installed Node LTS release](https://nodejs.org/en/blog/release/v26.13.1) · [Proposed Node security release](https://nodejs.org/en/blog/release/v26.15.0) · [pnpm installation](https://pnpm.io/installation) · [pnpm workspace protocol](https://pnpm.io/workspaces)
- Vite 8 and React plugin 6, Express 5, and ESLint 10 all support the proposed Node line. TypeScript 6.0 is inside the documented support ranges for typescript-eslint and Zod 4. Choose exact stable patches after checking the published engine and peer requirements, then verify the resolved tree on the pinned runtime. [Vite 8 release](https://vite.dev/blog/announcing-vite8.html) · [Express 5 installation](https://expressjs.com/en/5x/starter/installing/) · [ESLint 10 requirements](https://eslint.org/docs/latest/use/migrate-to-10.0.0) · [TypeScript 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html) · [typescript-eslint compatibility](https://typescript-eslint.io/users/dependency-versions/) · [Zod requirements](https://zod.dev/)
- Use a strict shared TypeScript base with `noUncheckedIndexedAccess` and `noImplicitReturns`. Use ESM throughout, bundler resolution for Vite and NodeNext for API and contracts. Use a root ESLint flat config and run Prettier separately. [Prettier CLI](https://prettier.io/docs/cli)

## Design

| Location | Initial contents |
|---|---|
| Root | Private package, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.node-version`, `tsconfig.base.json`, ESLint flat config, Prettier config and ignore, Git ignore, and README |
| `apps/web` | Package and TypeScript config, Vite config, HTML entry and one React entry with a static ProBu heading |
| `apps/api` | Package and TypeScript config, one Express entry, and a tracked `.env.example` documenting `PORT=3000` |
| `packages/contracts` | Private package and TypeScript config, with one public Zod schema and inferred type for the health response |

Vite serves the placeholder on loopback port `5173` and exits with an error if the port is occupied. Express binds to loopback and serves `GET /health` with HTTP 200 and `{"status":"ok"}`. Link the API to `@probu/contracts` through `workspace:*` and export compiled ESM and declarations. The web placeholder renders independently.

Use Node’s native optional env-file loading for the API in development and when running the compiled build. Validate `PORT` with Zod before listening. Use `3000` when the variable is absent and fail clearly for invalid input or a port collision. Ignore local env files while tracking the example. The frontend has no environment variables. [Node CLI env-file option](https://nodejs.org/docs/latest-v26.x/api/cli.html#--env-file-if-existsfile) · [tsx CLI and watch mode](https://github.com/privatenumber/tsx/blob/master/docs/index.md)

| Root command | Behavior |
|---|---|
| `pnpm dev` | Build contracts, then start Vite and `tsx watch` concurrently through pnpm. Restart the root command after editing the shared contract. |
| `pnpm lint` | Run ESLint on source and configuration. |
| `pnpm format` / `pnpm format:check` | Write or verify formatting without reformatting existing specifications, design references or planning history. |
| `pnpm typecheck` | Build contracts first so the check can resolve declarations from a clean checkout, then check all workspaces. |
| `pnpm build` | Build the three workspaces using pnpm dependency ordering. Vite emits the SPA and TypeScript emits Node JavaScript and contract declarations. |

## Dependencies and cost

- Web runtime uses React and React DOM 19. Web tooling uses Vite 8, `@vitejs/plugin-react` 6 and React 19 type declarations. [React versions](https://react.dev/versions)
- API runtime uses Express 5 and Zod 4 for startup configuration. The shared contracts workspace uses Zod 4 for the health response. API development uses `tsx` 4 and Node 26 and Express 5 type declarations.
- Root tooling uses TypeScript 6.0, ESLint 10 with `@eslint/js` and `typescript-eslint` 8, and Prettier 3. pnpm’s built-in commands handle workspace orchestration. [pnpm run](https://pnpm.io/cli/run)
- No paid dependencies or services. Installation fetches public tooling packages and the pinned Node binary if needed.

## Implementation steps

- [x] 1. Add root workspace, runtime, ignore and tool configuration. Add private manifests and local TypeScript configs for all three workspaces. Verify pnpm discovers them and writes one lockfile under the pinned toolchain.
- [x] 2. Add the health contract, Express entry and example env, and Vite placeholder. Start both apps and check the route and screen.
- [x] 3. Finalize the root scripts and README with prerequisites, setup, URLs, env behavior and build/run instructions. Run the acceptance checks and record outcomes in this plan and the index. Record repository foundation completion in the roadmap after verification.

## Acceptance and verification

- From a clean install, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm build` succeed. The build produces each workspace’s expected output and the repo has one lockfile.
- When `pnpm dev` runs, the ProBu placeholder renders at `http://127.0.0.1:5173`. Inspect it at 1440px and 390px, capture screenshots and check for console errors and horizontal overflow.
- When `curl -i http://127.0.0.1:3000/health` runs, it returns HTTP 200 and `{"status":"ok"}`. Verify the same result with the built API using `pnpm --filter @probu/api start`. Verify that an invalid port fails before listening and a valid override starts on the requested port.
- Verify Git ignores a local API env file and build outputs, includes the env example, and preserves existing specifications and design assets.

## Risks and open questions

The clean source copy and runtime checks passed on Node `26.15.0` with pnpm `12.29.0`. Verification used a checksum-verified Node distribution under `/tmp`, leaving the workstation’s default Node installation as it was.

## Result (close-out)

- Added the three private workspaces, root toolchain and commands, one lockfile, API env example, and contributor README. Pinned the resolved direct dependency versions in the workspace manifests.
- Ran `pnpm install --frozen-lockfile --offline` in a clean source copy using the populated package store. Ran `pnpm lint`, `pnpm format`, `pnpm format:check`, `pnpm typecheck`, and `pnpm build`. All passed. Verified the env example is visible to Git and local env files and build outputs are ignored.
- Ran `pnpm dev` and `pnpm --filter @probu/api start`. The health endpoint returned HTTP 200 with the expected body in both modes. Invalid port values and an occupied port exited with errors. The API loaded the local env file and honored a shell override.
- Captured and inspected Chromium screenshots at 1440px and 390px. The heading rendered with no horizontal overflow or console errors after adding a placeholder favicon declaration.
- No scope deviations or external spend. Select Node `26.15.0` before running the README commands.

## What we learned

pnpm 12 requires a build decision for esbuild, which tsx uses. The workspace allows the reviewed `esbuild@0.28.2` postinstall through a version-specific entry.
