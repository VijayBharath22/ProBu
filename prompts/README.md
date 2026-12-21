# ProBu — Implementation plans

This directory holds numbered plans for substantial features and architectural or security-sensitive changes. Small low-risk fixes can be implemented directly; no plan is required for every prompt.

For every substantial feature, use [TEMPLATE.md](TEMPLATE.md) to create `NN-feature-name.md` with a unique increasing number and add it to the index below. A roadmap phase may use several plans or share a plan with another phase. Do not create entries for hypothetical plans.

| # | Plan | Status | Roadmap phase |
|---|---|---|---|
| 01 | [Initialize the ProBu workspace](01-initialize-workspace.md) | done | Now · Visual foundation |
| 02 | [Initial ProBu design system](02-initial-design-system.md) | done | Now · Visual foundation |
| 03 | [Workspace shell and navigation](03-workspace-shell-and-navigation.md) | done | Now · Visual foundation |
| 04 | [Project overview dashboard](04-project-overview.md) | done | Now · Visual foundation |
| 05 | [Tasks and Task Details](05-tasks-and-task-details.md) | done | Now · Visual foundation |
| 06 | [Chat development preview](06-chat.md) | done | Now · Visual foundation |
| 07 | [Authentication and first-time onboarding interfaces](07-authentication-and-onboarding.md) | done | Now · Data foundation and authentication |
| 08 | [Chat interface and messaging refinement](08-chat-refinement.md) | done | Now · Visual foundation follow-up before the data foundation |
| 09 | [PostgreSQL database foundation](09-database-foundation.md) | done | Now · Establish real application functionality |
| 10 | [Real authentication and connected application navigation](10-real-authentication-and-navigation.md) | done | Now · Establish real application functionality |
| 11 | [Explicit account linking](11-explicit-account-linking.md) | done | Authentication follow-up |
| 12 | [Projects, membership and project authorization](12-projects-membership-and-authorization.md) | done | Next · First useful collaboration slice |
| 13 | [Persistent Tasks and project realtime](13-persistent-tasks-and-realtime.md) | done | Next · First useful collaboration slice |
| 14 | [Persistent Chat and conversation realtime](14-persistent-chat-and-realtime.md) | done | Later · Hackathon-ready core |
| 14.1 | [Remote testing with Tailscale Funnel](14.1-remote-testing-with-tailscale-funnel.md) | approved | Plan 14 acceptance follow-up |
| 15 | [File Storage and Attachments](15-file-storage-and-attachments.md) | done | Later · Hackathon-ready core |
| 16 | [Collaborative Documents](16-collaborative-documents.md) | done | Later · Hackathon-ready core |
| 17 | [Persistent Collaborative Canvas](17-persistent-collaborative-canvas.md) | done | Completed · Accepted Canvas and Neon post-migration verification |
| 18 | [Encrypted Project Vault](18-encrypted-project-vault.md) | done | Completed · Accepted human-only Vault; live OAuth and deployment checks pending |
| 19 | [MCP Server and External Agent Integration](19-mcp-server-and-agent-integration.md) | done | User accepted after manual Claude Code testing · remaining client and hosted checks on the roadmap |
| 20 | [Frontend refinement and portfolio readiness](20-frontend-refinement-and-portfolio-readiness.md) | approved | Now · Looseleaf visual refinement and portfolio readiness |
| 21 | [Notebook Overview](21-notebook-overview.md) | done | Now · Accepted and verified on the signed-in Overview |
| 22 | [Live project visual rollout](22-live-project-visual-rollout.md) | done | Now · Verified signed-in project visual refinements |
| 23 | [Live Chat threads](23-live-chat-threads.md) | done | Verified in isolation · Migration applied to Neon development |
| 24 | [Split Frontend and Backend Deployment, Custom Domain Integration and Authentication Reliability](24-split-deployment-and-authentication-reliability.md) | done | Stage 2 verified · Cloudflare Pages live at probu.dev |
| 25 | [Notifications, Chat UX & PWA Integration](25-notifications-chat-ux-and-pwa-integration.md) | done | Released to production · Physical phone checks deferred by the operator |
| 26 | [Background Chat notification reliability](26-background-chat-notification-reliability.md) | approved | Released and verified in isolation · Physical phone and signed-in production acceptance pending |
| 27 | [Chat unread counts, notification previews and replies](27-chat-notification-previews-and-replies.md) | approved | Released and verified · User device acceptance pending |

## Status and workflow

- `review`: plan written, awaiting user approval; no application implementation authorized.
- `approved`: user approved the scope; implementation may proceed.
- `done`: approved criteria met or remaining limitations explicitly accepted; actual verification recorded.
- `dropped`: cancelled or superseded; note why and link replacement if applicable.

1. On user approval, set the status to `approved` in the plan and index. Obtain approval before proceeding with significant changes to approved scope.
2. During implementation, tick steps as the work is completed and its relevant checks pass.
3. At close-out, record actual results, verification evidence, deviations, remaining limitations and lessons learned in the plan. Distinguish completed implementation from pending user acceptance. Update the plan status and index, and update the roadmap when a meaningful milestone or development priority changes.

Keep historical plans and their recorded results.

Current requirements live in [requirements.md](../docs/product/requirements.md), technology decisions in [tech-stack.md](../docs/architecture/tech-stack.md), sequencing in [roadmap.md](../docs/product/roadmap.md), and lasting agent instructions in [AGENTS.md](../AGENTS.md). Plans are historical records, not a replacement for these approved specifications. Update current docs with user agreement when decisions change.
