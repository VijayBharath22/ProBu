# ProBu

ProBu (Project Buddy) is a project workspace for small developer teams and their
coding agents. The local development app includes a workspace shell with fixture
projects and a light design system gallery. The Express API provides a health
endpoint.

## Get started

Use Node.js 26 LTS and pnpm `12.29.0`, as specified in
[`.node-version`](.node-version) and [`package.json`](package.json).
Use the latest available Node 26 release for security fixes.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

- Open the workspace preview at <http://127.0.0.1:5173>. It starts at the
  HackStellar overview. Use the sidebar's project switcher to open Fieldnotes.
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
shell or copy [`apps/api/.env.example`](apps/api/.env.example) to `apps/api/.env` and
edit it. Shell values take precedence. Both development servers listen on
loopback. Local env files are ignored by Git.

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

Tokens live in [`apps/web/src/styles/tokens.css`](apps/web/src/styles/tokens.css).
The shared UI source is under [`apps/web/src/components/ui/`](apps/web/src/components/ui/).
The components and ink code adapt the MIT-licensed
[Looseleaf source at `4bdb647`](https://github.com/kevintngo/looseleaf/tree/4bdb647940e2fefb3cebb394f3bad25c766a27d2).
See the [Looseleaf notice](apps/web/LOOSELEAF-LICENSE.txt) and the
[bundled font licenses](apps/web/public/licenses/).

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
