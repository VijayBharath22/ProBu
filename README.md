# ProBu

ProBu (Project Buddy) is a project workspace for small developer teams and their
coding agents. This repository currently provides a local React placeholder and
an Express health endpoint.

## Get started

Use Node.js `26.15.0` and pnpm `12.29.0`, as pinned in
[`.node-version`](.node-version) and [`package.json`](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

- Open the web app at <http://127.0.0.1:5173>.
- Check the API with `curl -fsS http://127.0.0.1:3000/health`. It returns
  `{"status":"ok"}`.
- Restart `pnpm dev` after editing the shared contracts so their output is rebuilt.

The API works with the default port of `3000`. To override it, set `PORT` in the
shell or copy [`apps/api/.env.example`](apps/api/.env.example) to `apps/api/.env` and
edit it. Shell values take precedence. Both development servers listen on
loopback. Local env files are ignored by Git.

## Commands

| Command                          | Purpose                                   |
| -------------------------------- | ----------------------------------------- |
| `pnpm dev`                       | Start the web and API development servers |
| `pnpm lint`                      | Lint source and configuration             |
| `pnpm format`                    | Format source and root project files      |
| `pnpm format:check`              | Check formatting                          |
| `pnpm typecheck`                 | Check all three TypeScript workspaces     |
| `pnpm build`                     | Build web, API and contracts              |
| `pnpm --filter @probu/api start` | Run the compiled API after building       |

Build output lives in each workspace’s `dist/` directory.

## Repository

- [`apps/web`](apps/web) contains the React app.
- [`apps/api`](apps/api) contains the Express API.
- [`packages/contracts`](packages/contracts) contains shared Zod schemas and types.

See the [product requirements](docs/product/requirements.md),
[technology specification](docs/architecture/tech-stack.md),
[roadmap](docs/product/roadmap.md), and [implementation plans](prompts/README.md).
