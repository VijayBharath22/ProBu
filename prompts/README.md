# ProBu — Implementation plans

This directory holds numbered plans for substantial features and architectural or security-sensitive changes. Small low-risk fixes can be implemented directly; no plan is required for every prompt.

Use [TEMPLATE.md](TEMPLATE.md) to create `NN-feature-name.md` with a unique increasing number. A roadmap phase may use several plans or share a plan with another phase. Do not create entries for hypothetical plans.

| # | Plan | Status | Roadmap phase |
|---|---|---|---|
| 01 | [Initialize the ProBu workspace](01-initialize-workspace.md) | done | Now · Visual foundation |

## Status and workflow

- `review`: plan written, awaiting user approval; no application implementation authorized.
- `approved`: user approved the scope; implementation may proceed.
- `done`: approved criteria met or remaining limitations explicitly accepted; actual verification recorded.
- `dropped`: cancelled or superseded; note why and link replacement if applicable.

Add a row when creating a plan and update its status at approval and close-out. Remove the empty-state note when the first plan is indexed. Record verification honestly and keep historical plans rather than rewriting old results. For significant changes to approved scope, obtain approval before proceeding.

Current requirements live in [requirements.md](../docs/product/requirements.md), technology decisions in [tech-stack.md](../docs/architecture/tech-stack.md), sequencing in [roadmap.md](../docs/product/roadmap.md), and lasting agent instructions in [AGENTS.md](../AGENTS.md). Plans are historical records, not a replacement for these approved specifications. Update current docs with user agreement when decisions change.
