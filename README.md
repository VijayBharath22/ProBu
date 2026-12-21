<div align="center">

# ProBu — Project Buddy

**An MCP-first project workspace where small developer teams and their coding agents work together.**
Tasks, chat, collaborative documents, architecture canvas and an encrypted secrets vault in one place, with privacy rules enforced on the server.

![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-4169E1?logo=postgresql&logoColor=white)
![Yjs](https://img.shields.io/badge/CRDT-Yjs-7C3AED)
![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-16836B)

![ProBu tour: overview, tasks, chat, documents, canvas and vault](docs/readme/tour.gif)

</div>

> **Screenshots** show the real React UI running against the development fixture layer (sample project "HackStellar"), captured at 1440 px. The Canvas image is the standalone canvas editor.

## Project status

| Area                                                      | Status                                              |
| --------------------------------------------------------- | --------------------------------------------------- |
| Authentication (email, Google, GitHub, explicit linking)  | Done                                                |
| Projects, invitations, membership, authorization          | Done                                                |
| Tasks with realtime updates                               | Done                                                |
| Chat, DMs, human-only channels, file attachments          | Done                                                |
| Collaborative documents (Yjs CRDT)                        | Done                                                |
| Persistent collaborative architecture canvas              | Done                                                |
| Encrypted project vault (AES-256-GCM)                     | Done                                                |
| MCP server for coding agents (Streamable HTTP)            | Done. Additional client and hosted checks pending. |
| Hybrid RAG: pgvector + full-text + Reciprocal Rank Fusion | Planned                                             |
| Portable `.probu` project archives                        | Planned                                             |
| Hosted app                                                | Live · [probu.dev](https://probu.dev) (Cloudflare Pages frontend) |

The detailed, evidence-based tracker is the [roadmap](docs/product/roadmap.md).

## Features

### Overview, tasks and chat

<table>
<tr>
<td width="50%"><img src="docs/readme/overview.webp" alt="Project overview"><br><sub><b>Overview</b> — progress, assigned work, project pulse and recent activity.</sub></td>
<td width="50%"><img src="docs/readme/tasks.webp" alt="Task board"><br><sub><b>Tasks</b> — board with ordering, version-checked updates and attributed comments.</sub></td>
</tr>
<tr>
<td><img src="docs/readme/chat.webp" alt="Chat"><br><sub><b>Chat</b> — channels, private DMs, human-only channels, link cards and attachments.</sub></td>
<td><img src="docs/readme/documents.webp" alt="Collaborative documents"><br><sub><b>Documents</b> — Tiptap editor with live Yjs collaboration, folders and search.</sub></td>
</tr>
<tr>
<td><img src="docs/readme/canvas.webp" alt="Architecture canvas"><br><sub><b>Canvas</b> — editable architecture diagrams (React Flow, ELK auto-layout, hand-drawn ink).</sub></td>
<td><img src="docs/readme/vault.webp" alt="Encrypted vault"><br><sub><b>Vault</b> — masked secrets, reveal on demand, version history, <code>.env</code> import/export.</sub></td>
</tr>
</table>

<details>
<summary>Mobile layout (390 px)</summary>
<br>
<img src="docs/readme/mobile-overview.webp" alt="Mobile overview" width="260">
</details>

### What each module does

- **Auth:** Better Auth sessions stored in PostgreSQL; email/password plus Google and GitHub; linking a second sign-in method is an explicit, recently-authenticated action.
- **Projects:** equal human members (no owner/admin tier), seven-day revocable invitation links, last-project resume.
- **Tasks:** boards, ordered columns, optimistic-concurrency versions, soft deletion, comments attributed to the real actor.
- **Chat:** channels, private DMs, human-only channels, read state, search, redacted deletion, attachment previews (images validated and transcoded to WebP with Sharp).
- **Documents:** Tiptap + Yjs over a self-hosted Hocuspocus server on the same Express listener; binary snapshots saved with compare-and-swap revisions; rebuildable text projection for search.
- **Canvas:** persistent, collaborative scenes with scene-wide revision checks and idempotent receipts.
- **Vault:** human-only project secrets, versioned, masked by default, never indexed, logged or shown to AI.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    Browser["React + Vite SPA<br/>TanStack Query"]
    Agents["Coding agents<br/>Codex · Claude Code"]
  end

  subgraph API["Express 5 API — modular layered monolith"]
    REST["REST routes"]
    MCP["MCP server<br/>(Streamable HTTP)"]
    RT["Socket.IO realtime"]
    COLLAB["Hocuspocus<br/>/api/collab (Yjs)"]
    SVC["Application services<br/>authorization · validation · activity"]
    REST --> SVC
    MCP --> SVC
    RT --> SVC
    COLLAB --> SVC
  end

  subgraph Data
    PG[("PostgreSQL<br/>43 tables · Drizzle migrations")]
    VEC[("pgvector<br/>derived indexes")]
    FS[["Private file storage"]]
  end

  Browser -->|cookie session| REST
  Browser <-->|WebSocket| RT
  Browser <-->|WebSocket| COLLAB
  Agents -->|scoped, revocable token| MCP
  SVC --> PG
  SVC --> FS
  SVC -.-> VEC
```

Solid edges show the current architecture. The pgvector index is planned.

**One rule matters most:** REST, MCP and (optional) built-in AI tools all call the **same application services**. Authorization and business rules live there, not in controllers or the UI.

### Request lifecycle for a change

```mermaid
sequenceDiagram
  participant C as Client (human or agent)
  participant S as Service layer
  participant DB as PostgreSQL
  participant R as Realtime
  C->>S: mutate (Zod-validated input)
  S->>S: authenticate + authorize project scope
  S->>DB: transaction: write + activity record (version check)
  DB-->>S: committed
  S->>R: publish to authorized room
  R-->>C: update (clients reconcile via refetch on reconnect)
```

Updates are broadcast **after** commit, subscriptions are authorized per room, and no network call runs inside a database transaction.

### Hybrid retrieval design (in progress)

```mermaid
flowchart LR
  Q[Question] --> E{Eligibility filter<br/>no vault · DMs · human-only}
  E --> K[PostgreSQL full-text]
  E --> V[pgvector similarity]
  K --> F[Reciprocal Rank Fusion]
  V --> F
  F --> CIT[Re-check citations<br/>against source + permissions]
  CIT --> A[Evidence or<br/>'not enough evidence']
```

Eligibility is enforced **before** extraction, indexing and retrieval. Keyword search works without any embedding provider, and derived chunks are removed when visibility changes.

## Privacy and security model

| Rule                | How it is enforced                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| Project isolation   | Every resource operation is authenticated and authorized server-side; non-members cannot infer existence. |
| Equal humans        | No owner/admin tier; creating something is attribution, not privilege.                                    |
| Private DMs         | Only the two human participants (and their attachments); denied to all AI.                                |
| Human-only channels | Content, metadata and attachments are excluded from every AI path.                                        |
| Vault               | AES-256-GCM envelope encryption, HKDF-derived keys, per-secret nonces; excluded from search and AI.       |
| Agent identity      | Separate, revocable, project-scoped credentials; no impersonation or cookie reuse.                        |
| Realtime            | WebSocket upgrades check session and `Origin`; live connections drop when access is revoked.              |
| Concurrency         | Version checks, idempotency receipts, atomic claims, transactions.                                        |

Full invariants are listed in [`AGENTS.md`](AGENTS.md) and the [requirements](docs/product/requirements.md).

## Tech stack

| Layer    | Technology                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Language | TypeScript, pnpm workspaces (`apps/web`, `apps/api`, `packages/contracts`)                               |
| Frontend | React, Vite, Tailwind v4, Radix UI, TanStack Query, React Router, Tiptap, React Flow, ELK, dnd-kit       |
| Backend  | Node.js, Express 5, Zod, Better Auth, express-rate-limit, Sharp                                          |
| Realtime | Socket.IO (events, chat, presence), Yjs + Hocuspocus (documents)                                         |
| Data     | PostgreSQL, Drizzle ORM and migrations, pgvector (planned)                                               |
| AI / MCP | Official MCP TypeScript SDK (Streamable HTTP), Vercel AI SDK with bring-your-own-key providers (planned) |
| Testing  | Vitest, isolated disposable PostgreSQL databases per suite                                               |

Design: the "Looseleaf" paper-notebook visual language with semantic design tokens and a development component gallery.

## Engineering highlights

- **46 tables and ten committed Drizzle migrations**, documented in the [data model](docs/architecture/data-model.md).
- Plan 19 verification passed **78 API tests and six web Canvas tests**. PostgreSQL-backed tests use disposable databases. The suites cover access, revocation, retries, concurrent writes and content preservation.
- Vault tests include ciphertext and tag tampering, forced nonce collision with rollback, and key-file failures.
- A 94-check HTTP functional run against a real Neon database was recorded in [plan 18](prompts/18-encrypted-project-vault.md).
- Every feature was planned, reviewed and closed out in a numbered plan under [`prompts/`](prompts/README.md).

## Quick start

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://127.0.0.1:5173>. The sample workspace preview (no database needed) is at <http://127.0.0.1:5173/dev/workspace>, and the component gallery is at `/dev/design-system`. Requires Node.js 26 and pnpm 12.29.0.

For database setup, authentication providers, the vault key, file storage, tests and remote testing, see the **[setup and operations guide](docs/setup.md)**.

## Connect an AI agent

Open **Members → AI Agents → Connect agent**. Choose Reader for eligible project
context and search or Contributor to also work with tasks, shared messages,
documents and canvases. Copy the one-time credential and follow the client
guide. Use HTTPS for network deployments.

- [Claude Code](docs/agents/connect-claude-code.md)
- [Codex](docs/agents/connect-codex.md)
- [Antigravity](docs/agents/connect-antigravity.md)
- [Cursor](docs/agents/connect-cursor.md)

## Commands

| Command                                                                                                                                  | Purpose                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `pnpm dev`                                                                                                                               | Start the web and API development servers                                |
| `pnpm lint` / `pnpm typecheck` / `pnpm build`                                                                                            | Lint, type-check and build all workspaces                                |
| `pnpm format` / `pnpm format:check`                                                                                                      | Format or check formatting                                               |
| `pnpm test:auth`, `test:projects`, `test:tasks`, `test:chat`, `test:files`, `test:documents`, `test:collab`, `test:canvas`, `test:vault` | Focused suites on isolated PostgreSQL (see [setup guide](docs/setup.md)) |
| `pnpm test:agents` | Test agent identity, task claims and MCP on disposable PostgreSQL |
| `pnpm db:generate` / `db:migrate` / `db:studio`                                                                                          | Generate, apply and inspect migrations                                   |

## Repository layout

```text
apps/web            React app (feature folders: auth, tasks, chat, documents, canvas, vault…)
apps/api            Express API (modules: auth, projects, tasks, chat, files, documents, collab, canvas, vault…)
packages/contracts  Shared Zod schemas and types
packages/document-schema  Shared document editor schema and Markdown support
docs/               Product requirements, architecture, data model, roadmap, design references
prompts/            Numbered implementation plans with verification results
```

## Documentation

[Requirements](docs/product/requirements.md) · [Technology specification](docs/architecture/tech-stack.md) · [Data model](docs/architecture/data-model.md) · [Roadmap](docs/product/roadmap.md) · [Implementation plans](prompts/README.md) · [Setup guide](docs/setup.md)
